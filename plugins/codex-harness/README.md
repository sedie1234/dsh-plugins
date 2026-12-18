# Codex harness

> **한국어 요약** — 모델 선택에 **Codex harness** 묶음을 추가하는 플러그인입니다. 고르면 대화를 진짜 Codex CLI가 자기 프롬프트·도구·샌드박스로 처리하고, 명령·파일 수정은 대화에 도구 호출로, 승인은 DSH 승인 창으로 보입니다. Codex가 DSH 도구(다이어그램·PDF·Graph·Append·SSH 읽기 등)를 부르면 일반 DSH 도구 호출로 실행되어 오른쪽 패널이 갱신됩니다.
>
> 사용: **Settings → Codex harness**에서 로그인 → 세션의 모델 선택에서 *Codex harness* 아래 모델 선택.
>
> 확장 지점: 모델 제공자(LLM 어댑터), 설정 화면(Settings 섹션), DSH 도구 호출 중계.

![모델 선택의 Codex harness 묶음](docs/images/codex-harness-1.png)
*모델 선택 — Claude (Subscription) 아래 Codex harness 묶음*

![Codex 명령 기록](docs/images/codex-harness-2.png)
*Codex가 실행한 명령(codex_command)의 입력·출력 (작업 폴더 경로는 가림)*

![Settings - Codex harness](docs/images/codex-harness-3.png)
*Settings → Codex harness — 로그인 상태, CLI 버전, 모델 목록 (계정은 가림)*

Runs a DeepSeek Harness (DSH) conversation on the genuine Codex harness. The plugin registers the model
provider `codex-harness`; a session that selects one of its models is driven by `codex app-server`
(the Codex CLI pinned in `cli/package.json`, currently 0.178.0), which keeps its own prompt, tools, sandbox
and context.

The model list comes from Codex and depends on the account and on the CLI version: Codex offers newer models
only to newer clients.

## Upgrade the Codex CLI

1. Disable the plugin (Plugins page, or `set_plugin include:codex-harness` off). This stops the running Codex
   process, which otherwise keeps its binary locked.
2. Change the exact `@openai/codex` version in `cli/package.json` and run `pnpm install` inside `cli/`.
3. Enable the plugin again. Settings > Codex harness shows the new version and the model picker the new list.

The CLI lives in `cli/`, a pnpm root of its own, and is not a dependency of the plugin package. DSH tracks the
dependencies of a plugin by directory and asks for a restart when one of them is replaced; a CLI that DSH does
not track can be replaced while DSH runs. Do not move `@openai/codex` back into the plugin's `dependencies`.
After an upgrade, regenerate the protocol types (`codex app-server generate-ts --out <dir> --experimental`),
compare the ones `index.js` uses, and run the tests below.

## Use

1. Sign in under **Settings > Codex harness** (ChatGPT, device code or API key). The sign-in is the one the
   Codex CLI on this computer uses (`~/.codex`).
2. In a session, open the model picker and choose a model under **Codex harness**.

## What DSH shows

- Codex's answer and reasoning summary stream into the conversation.
- Commands and file changes appear as tool cards (`codex_command`, `codex_file_change`). These two tools only
  mirror what Codex does; a call that does not match a running Codex action fails.
- Codex's approval requests and questions use DSH's approval prompt and question card.
- DSH tools whose names match the `tools` setting are offered to Codex. When Codex calls one, the call runs as
  an ordinary DSH tool call of the session, so panels that follow the session log (Diagram, PDF, Graph) update.

## Settings (`cordis.patch.yml` row `codex-harness`)

| Field | Default | Meaning |
|---|---|---|
| `tools` | `diagram_*`, `pdf_*`, `present`, `ask_user_question`, `append_*`, `ssh_*`, `review_*`, `graph_*`, `image_generate` | Name patterns of the DSH tools Codex may call (`*` matches any characters). |
| `display` | `cards` | `cards` shows commands and file changes as tool cards; `text` writes them into the reply. |
| `historyChars` | `20000` | Most characters of earlier conversation given to Codex when it joins a session with history. |
| `serviceTier` | `default` | `priority` asks for Codex's fast tier on models that offer it; it uses the quota faster. |

The session's permission mode maps to the Codex sandbox (`read-only`, `workspace-write`, `danger-full-access`)
and its approval mode to the Codex approval policy (`on-request`, or `never` when prompts are off). The Codex
working directory is the session's working directory.

## Other plugins

Each turn the plugin reads `globalThis[Symbol.for('dsh.append-sources')]?.contextFor(sessionId)`, which returns
`{ revision, text }` or `null`, and gives `text` to Codex whenever `revision` changed.

## State

`<DSH home>/plugins/codex-harness/`: `threads.json` (DSH session to Codex thread), `models.json` (last model
list, used only while Codex cannot be asked and only if the same CLI version saved it), `diagnostics.json`
(what the last start found), `scratch/` (working directory of one-shot calls).

## Limits

- Codex slash commands are not available; choose the model and reasoning effort in the DSH model picker.
- Rewinding or forking a DSH session does not rewind the Codex thread.
- A session switched to another model and back gives Codex a size-capped transcript of what it missed.
- DSH tools added after a Codex thread started are reached through the generic `dsh_call_tool`.
- DSH does not compact a Codex session (Codex compacts its own thread), and the token meter shows the sum of
  the Codex requests of each step.

## Test

`node test/real-turn.mjs [scenario ...]` drives the engine with a fake DSH host through real Codex turns
(needs a signed-in Codex and uses its quota). Scenarios: `offline handoff approval interrupt text guard patch
sandbox refused switch delivery oneshot tier resume`. Codex answers 429 after about ten requests in quick
succession, so run a few scenarios at a time. `node test/models.mjs [--hidden]` prints the model catalog.
