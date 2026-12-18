const {chromium}=require('playwright-core');
(async()=>{
const handler=(await import(require('url').pathToFileURL(__dirname+'/../index.js'))).createAppHandler();
const server=require('http').createServer((q,r)=>q.url==='/'?r.end('<body>'):handler(q,r,{principal:{kind:'owner'}})).listen(0,'127.0.0.1');
const b=await chromium.launch({channel:'msedge'}),p=await b.newPage();
p.on('pageerror',e=>console.log(e.stack?.slice(0,400))).on('console',m=>console.log(m.text().slice(0,140))).on('response',r=>{if(!r.ok())console.log(r.status(),r.url())});
await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort());await p.goto('http://127.0.0.1:'+server.address().port);
await p.evaluate(()=>{let f=document.createElement('iframe');f.width=900;f.height=600;onmessage=e=>{let m=JSON.parse(e.data);console.log(m.event);if(m.event==='configure')e.source.postMessage(JSON.stringify({action:'configure',config:{}}),location.origin);if(m.event==='init')e.source.postMessage(JSON.stringify({action:'load',xml:'<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" vertex="1" parent="1" value="MXU"><mxGeometry x="40" y="40" width="100" height="60" as="geometry"/></mxCell></root></mxGraphModel>'}),location.origin)};f.src='/x/drawio-canvas/app/?embed=1&proto=json&spin=1&dark=auto&saveAndExit=0&noSaveBtn=1&noExitBtn=1&libraries=1&configure=1&pwa=0&stealth=1&sync=manual';document.body.append(f)});
const assert=require('node:assert/strict');
await p.evaluate(()=>{window.__DRAWIO_CANVAS_TEST__={}; window.__ModuleLoader__={load:d=>d.factory(()=>({}))}});
await p.addScriptTag({path:__dirname+'/../client.js'});
const frame=p.frameLocator('iframe');
await frame.getByText('MXU',{exact:true}).first().click({timeout:25000});
const results=await p.evaluate(()=>{
 const w=document.querySelector('iframe').contentWindow,ui=w.__dshUi,g=ui.editor.graph,m=g.model,a=m.getCell('a');
 const h=window.__DRAWIO_CANVAS_TEST__,out=[];
 let changes=0;
 const tracker=h.trackSelection(w,ui,()=>changes++);
 const read=()=>{const d=h.describeSelection(ui,tracker.state.area,new Set(['a','b']),5,k=>k);
   if(!d)return null;
   return JSON.parse(d.entry.context.split('\n')[1]).selection};
 out.push(read().cells[0].id);
 const parent=g.getDefaultParent(), b=g.insertVertex(parent,'b','DMA',260,40,100,60);
 const edge=g.insertEdge(parent,'wire','bus',a,b);
 const group=g.insertVertex(parent,'tile','Tile',40,180,300,120,'group;');
 const child=g.insertVertex(group,'inner','Inner',10,10,60,40);
 g.setSelectionCells([a,b]);out.push(read().count,read().cells[0].connections[0].otherSelected);
 g.setSelectionCell(edge);out.push(read().cells[0].source.id,read().cells[0].target.id);
 g.setSelectionCell(group);out.push(read().cells[0].children[0].id);
 g.setSelectionCell(child);out.push(read().cells[0].parent.id);
 for(const zoom of [0.5,2]){
   g.view.scaleAndTranslate(zoom,80,30);
   g.selectRegion(new w.mxRectangle((20+g.view.translate.x)*zoom,(20+g.view.translate.y)*zoom,360*zoom,100*zoom),new w.MouseEvent('mouseup'));
   const s=read();out.push(s.area.x,s.area.y,s.area.width,s.cells.some(c=>c.id==='a'));
 }
 g.clearSelection();out.push(read()===null);
 m.setValue(b,'User edit');
 out.push(h.applyPatchLive(w,g,{update:[{id:'a',value:'Expanded'}]}).length,a.value,b.value);
 g.setSelectionCell(a);g.removeCells([a]);out.push(read()===null,changes>0);
 tracker.dispose();return out;
});
console.log(results);
assert.deepEqual(results,['a',2,true,'a','b','inner','tile',20,20,360,true,20,20,360,true,true,0,'Expanded','User edit',true,true]);
await b.close();server.close()
})().catch(e=>{console.log(e);process.exit(1)})
