// A local SSH server for tests: SFTP over a real folder, and (optionally) exec through Git's POSIX shell.
// Remote paths are MSYS-style (`/c/Users/...`) so that SFTP and the shell agree on every path.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import ssh2 from 'ssh2';

const { Server, utils } = ssh2;
const { STATUS_CODE } = utils.sftp;

export const SH = ['C:\\Program Files\\Git\\bin\\sh.exe', 'C:\\Program Files\\Git\\usr\\bin\\sh.exe', '/bin/sh'].find((p) => fs.existsSync(p));
const WIN = process.platform === 'win32';

export const toRemote = (local) => (WIN ? '/' + local[0].toLowerCase() + local.slice(2).replace(/\\/g, '/') : local);
const toLocal = (remote, home) => {
  if (remote === '.' || remote === '') return home;
  if (!WIN) return remote;
  const m = /^\/([a-zA-Z])(\/.*)?$/.exec(remote);
  if (!m) return path.join(home, remote);
  return m[1].toUpperCase() + ':' + (m[2] || '/').replace(/\//g, '\\');
};

function attrsOf(st) {
  const type = st.isDirectory() ? 0o040000 : st.isSymbolicLink() ? 0o120000 : 0o100000;
  return { mode: type | 0o644, uid: 0, gid: 0, size: st.size, atime: Math.floor(st.atimeMs / 1000), mtime: Math.floor(st.mtimeMs / 1000) };
}

/** @returns {Promise<{ port, fingerprint, close, connections }>} */
export function startServer({ home, password = 'secret', exec = true } = {}) {
  const hostKey = utils.generateKeyPairSync('ed25519');
  const state = { connections: 0 };
  const server = new Server({ hostKeys: [hostKey.private] }, (client) => {
    state.connections += 1;
    client.on('authentication', (auth) => {
      if (auth.method === 'password' && auth.username === 'tester' && auth.password === password) auth.accept();
      else auth.reject(['password']);
    });
    client.on('error', () => {});
    client.on('ready', () => {
      client.on('session', (acceptSession) => {
        const session = acceptSession();
        session.on('exec', (accept, reject, info) => {
          if (!exec || !SH) return reject();
          const stream = accept();
          const child = spawn(SH, ['-c', info.command], { windowsHide: true });
          child.stdout.on('data', (d) => stream.write(d));
          child.stderr.on('data', (d) => stream.stderr.write(d));
          child.on('error', () => {
            stream.exit(127);
            stream.end();
          });
          child.on('close', (code) => {
            stream.exit(code ?? 1);
            stream.end();
          });
          stream.on('close', () => child.kill());
        });
        session.on('sftp', (acceptSftp) => {
          const sftp = acceptSftp();
          const handles = new Map();
          let next = 0;
          const fail = (id, error) => sftp.status(id, error && error.code === 'ENOENT' ? STATUS_CODE.NO_SUCH_FILE : error && error.code === 'EACCES' ? STATUS_CODE.PERMISSION_DENIED : STATUS_CODE.FAILURE);
          const open = (value) => {
            const handle = Buffer.alloc(4);
            handle.writeUInt32BE(next++, 0);
            handles.set(handle.readUInt32BE(0), value);
            return handle;
          };
          sftp.on('REALPATH', (id, p) => {
            try {
              const real = fs.realpathSync.native(toLocal(p, home));
              sftp.name(id, [{ filename: toRemote(real), longname: toRemote(real), attrs: {} }]);
            } catch (error) {
              fail(id, error);
            }
          });
          const stat = (follow) => (id, p) => {
            try {
              sftp.attrs(id, attrsOf(follow ? fs.statSync(toLocal(p, home)) : fs.lstatSync(toLocal(p, home))));
            } catch (error) {
              fail(id, error);
            }
          };
          sftp.on('STAT', stat(true));
          sftp.on('LSTAT', stat(false));
          sftp.on('OPENDIR', (id, p) => {
            try {
              const dir = toLocal(p, home);
              sftp.handle(id, open({ dir, names: fs.readdirSync(dir), sent: false }));
            } catch (error) {
              fail(id, error);
            }
          });
          sftp.on('READDIR', (id, handle) => {
            const h = handles.get(handle.readUInt32BE(0));
            if (!h || h.sent) return sftp.status(id, STATUS_CODE.EOF);
            h.sent = true;
            const list = [];
            for (const name of h.names) {
              try {
                list.push({ filename: name, longname: name, attrs: attrsOf(fs.lstatSync(path.join(h.dir, name))) });
              } catch {
                /* vanished */
              }
            }
            if (list.length === 0) return sftp.status(id, STATUS_CODE.EOF);
            sftp.name(id, list);
          });
          sftp.on('OPEN', (id, filename) => {
            try {
              sftp.handle(id, open({ fd: fs.openSync(toLocal(filename, home), 'r') }));
            } catch (error) {
              fail(id, error);
            }
          });
          sftp.on('READ', (id, handle, offset, length) => {
            const h = handles.get(handle.readUInt32BE(0));
            if (!h || h.fd === undefined) return sftp.status(id, STATUS_CODE.FAILURE);
            const buffer = Buffer.alloc(length);
            const n = fs.readSync(h.fd, buffer, 0, length, offset);
            if (n === 0) return sftp.status(id, STATUS_CODE.EOF);
            sftp.data(id, buffer.subarray(0, n));
          });
          sftp.on('FSTAT', (id, handle) => {
            const h = handles.get(handle.readUInt32BE(0));
            if (!h || h.fd === undefined) return sftp.status(id, STATUS_CODE.FAILURE);
            sftp.attrs(id, attrsOf(fs.fstatSync(h.fd)));
          });
          sftp.on('CLOSE', (id, handle) => {
            const key = handle.readUInt32BE(0);
            const h = handles.get(key);
            if (h && h.fd !== undefined) fs.closeSync(h.fd);
            handles.delete(key);
            sftp.status(id, STATUS_CODE.OK);
          });
        });
      });
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        port: server.address().port,
        state,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}
