const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");
const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const list = (...items) => Object.assign(items,{numItems:items.length,numTracks:items.length});
const track = (...clips) => ({isLocked:()=>false,clips:list(...clips)});
function setup(audio = false) {
  let value = 10;
  const prop = {displayName:"Scale", getValue:()=>value, setValue:v=>{value=v;}};
  const clip = {name:"Example",nodeId:"c1",mediaType:audio?"Audio":"Video",
    components:list({displayName:"Motion",properties:list(prop)})};
  const seq = {sequenceID:"s1", getSelection:()=>[clip],getPlayerPosition:()=>({seconds:1,ticks:"123"}),
    videoTracks:list(audio?track():track(clip)),audioTracks:list(audio?track(clip):track())};
  const project = {documentID:"p1",activeSequence:seq}, api = {};
  vm.runInNewContext(read("host/index.jsx"),{app:{project},$:{global:api},File:function(){this.exists=true;}});
  const target = JSON.parse(api.nugrahaveGetSelectedEffects()).target;
  assert.ok(target);
  return {seq,project,clip,prop,api,
    set:(value,opts={})=>JSON.parse(api.nugrahaveSetEffectProperty(JSON.stringify({
      componentIndex:0,propertyIndex:0,kind:"number",value,target,...opts}))).ok,
    history:(direction="undo")=>JSON.parse(api.nugrahaveHistory(direction)).ok};
}
test("no temporary project bin deletion or sequence preview entry points",()=>{
  assert.doesNotMatch(read("host/index.jsx"),/deleteBin|ReplaceMarker|RenderPreview|overwriteClip|addTracks/);
  assert.doesNotMatch(read("client/dragdrop.js"),/buildAvi|createMarker|replaceMarker/);
});
test("reject changed selection and changed component",()=>{
  const h=setup();
  h.clip.nodeId="other"; assert.equal(h.set(44),false);
  h.clip.nodeId="c1"; h.prop.displayName="Other"; assert.equal(h.set(44),false);
  assert.equal(h.prop.getValue(),10);
});
for(const audio of [true,false]) test((audio?"audio":"video")+" undo and redo",()=>{
  const h=setup(audio);
  assert.ok(h.set(20)); assert.ok(h.history()); assert.equal(h.prop.getValue(),10);
  assert.ok(h.history("redo")); assert.equal(h.prop.getValue(),20);
});
test("failed and unchanged edits preserve redo",()=>{
  const h=setup(); h.set(20); h.history();
  assert.equal(h.set("font",{kind:"mogrt_text",field:"font"}),false);
  h.set(10); assert.ok(h.history("redo")); assert.equal(h.prop.getValue(),20);
});
test("history isolated by project and sequence",()=>{
  const h=setup(); h.set(20);
  h.seq.sequenceID="other"; assert.equal(h.history(),false);
  h.seq.sequenceID="s1"; h.project.documentID="p2"; assert.equal(h.history(),false);
  h.project.documentID="p1"; assert.ok(h.history());
});
test("external property changes are preserved",()=>{
  const h=setup(); h.set(20); h.prop.setValue(30);
  assert.equal(h.history(),false); assert.equal(h.prop.getValue(),30);
});
test("occupied or locked tracks prevent import",()=>{
  const h=setup(); let calls=0;
  h.seq.importMGT=()=>{ calls++; return {}; };
  const add=()=>{
    const assetPath="demo.mogrt";
    const {token}=JSON.parse(h.api.nugrahaveApplyPreset(JSON.stringify({assetPath,preview:true})));
    return JSON.parse(h.api.nugrahaveApplyPreset(JSON.stringify({assetPath,token}))).ok;
  };
  h.clip.end={seconds:2}; assert.equal(add(),false);
  h.clip.end.seconds=1; h.seq.audioTracks[0].isLocked=()=>true;
  assert.equal(add(),false); assert.equal(calls,0);
  h.seq.audioTracks=list(track()); assert.ok(add()); assert.equal(calls,1);
});

function panel(t) {
  const dir=fs.mkdtempSync(path.join(require("os").tmpdir(),"nugrahave-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const elements={};
  const elem=()=>({style:{setProperty(){}},value:"",clientWidth:420,clientHeight:600,
    scrollTop:0,classList:{add(){},remove(){},contains(){return false;},toggle(){}},
    addEventListener(){},insertBefore(){},appendChild(){},insertAdjacentHTML(){},parentNode:{insertBefore(){}}});
  const context=vm.createContext({
    setInterval(){},setTimeout(){},clearTimeout(){},process,Buffer,require,console,
    window:{confirm:()=>true},document:{getElementById:id=>elements[id] ||= elem(),
      querySelectorAll:()=>[],createElement:elem,addEventListener(){}},
    ResizeObserver:class{observe(){}},SystemPath:{},
    CSInterface:class{getSystemPath(){return dir;} addEventListener(){}}
  });
  const run=code=>vm.runInContext(code,context);
  for(const [,file] of read("client/index.html").matchAll(/src="[.]\/(.*?[.]js)"/g)) {
    if(file!=="CSInterface.js") run(read("client/"+file));
  }
  run("fs.mkdirSync(dataDir,{recursive:true})");
  return {dir,run,context};
}
test("panel boots and renders a bounded window of 1000 cards",t=>{
  const {run}=panel(t);
  run('sizeEl.value=190; allPresets=Array.from({length:1000},(_,i)=>({id:i,name:"Demo "+i,folder:"X",type:"mogrt",assetPath:"missing.mogrt"}));renderSidebarAndGrid()');
  assert.ok(run("cardById.size > 0 && cardById.size < 30"));
  run("revealCard(999)"); assert.ok(run("cardById.has(999)"));
  run('searchInputEl.value="Demo 555";renderSidebarAndGrid()'); assert.equal(run("cardById.size"),1);
});
test("render errors release lock and overlapping jobs are blocked",async t=>{
  const {run}=panel(t);
  await run('exclusiveJob("a",async()=>{await exclusiveJob("b",async()=>{window.ran=true});throw Error("EACCES")})');
  assert.equal(run("activeJob"),""); assert.ok(!run("window.ran"));
});
test("missing key, stale sprite and replaced metadata",t=>{
  const {run}=panel(t);
  run('const preset={id:"p",assetPath:path.join(dataDir,"test.mogrt")}; fs.writeFileSync(preset.assetPath,"a"); fs.mkdirSync(previewsDir); const sprite=renderedPath(preset); fs.writeFileSync(sprite,"a")');
  assert.equal(run("previewState(preset)"),"stale");
  run('fs.writeFileSync(sprite+".key",fileKey(preset.assetPath)); const info=mogrtInfo(preset.assetPath)');
  assert.equal(run("previewState(preset)"),"ok");
  run('fs.writeFileSync(preset.assetPath,"abc")');
  assert.ok(run("info!==mogrtInfo(preset.assetPath)")); assert.equal(run("previewState(preset)"),"stale");
});
test("failed manifest commit preserves assets; success cleans previews and marker",t=>{
  const {run}=panel(t);
  run(`const a={id:"a",folder:"X",type:"mogrt",assetPath:"assets/a.mogrt"};
    fs.mkdirSync(userAssetsDir);const assets=[toAbs(a.assetPath),toAbs("assets/a.gif"),toAbs("previews/a.sprite.jpg"),
      toAbs("previews/a.sprite.jpg.key"),toAbs("cache/markers/__nugrahave_drop_a_123-456.avi")];
    assets.forEach(f=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,"a")});
    writeJsonSafe(userManifestPath,{presets:[a]});const save=writeJsonSafe;writeJsonSafe=()=>{throw Error("disk full")}`);
  assert.throws(()=>run('removeFolder("X")'),/disk full/);
  assert.ok(run("assets.every(f=>fs.existsSync(f))"));
  run('writeJsonSafe=save; removeFolder("X")');
  assert.ok(run("assets.every(f=>!fs.existsSync(f))"));
});
test("async import skips duplicates and preserves original files",async t=>{
  const {run}=panel(t);
  run(`const src=path.join(dataDir,"Pack");fs.mkdirSync(src);fs.writeFileSync(path.join(src,"a.mov"),"video");
    pickFolderNativeExplorer=async()=>({ok:true,path:src})`);
  await run("importFolder()"); await run("importFolder()");
  assert.equal(run("allPresets.length"),1);
  run('const copied=allPresets[0].assetPath;removeFolder("Pack")');
  assert.ok(run('fs.existsSync(copied) && fs.existsSync(path.join(src,"a.mov"))'));
});
test("grouped parameter edits round-trip together",()=>{
  const h=setup();
  let value=2;
  h.clip.components[0].properties=list(h.prop,{displayName:"Blend",getValue:()=>value,setValue:n=>{value=n;}});
  const target=JSON.parse(h.api.nugrahaveGetSelectedEffects()).target;
  assert.ok(h.set(40,{target,group:"blend"}));
  assert.ok(h.set(7,{target,group:"blend",propertyIndex:1}));
  assert.ok(h.history()); assert.equal(value,2); assert.equal(h.prop.getValue(),10);
  assert.ok(h.history("redo")); assert.equal(value,7); assert.equal(h.prop.getValue(),40);
});
test("MOGRT text preserves style and supports undo",()=>{
  const h=setup(), text=JSON.stringify({textEditValue:"A", fontSizeEditValue:[24]});
  h.prop.setValue(text);
  assert.ok(h.set("B",{kind:"mogrt_text",field:"text"}));
  assert.deepEqual(JSON.parse(h.prop.getValue()),{textEditValue:"B",fontSizeEditValue:[24]});
  assert.ok(h.history()); assert.equal(h.prop.getValue(),text);
});
test("metadata and thumbnails in optional legacy fixtures",t=>{
  const root=path.join(__dirname,"..","presets","user","assets");
  if(!fs.existsSync(root)) return t.skip("No legacy samples");
  const {context}=panel(t);
  function check(folder) {
    for(const entry of fs.readdirSync(folder,{withFileTypes:true})) {
      const f=path.join(folder,entry.name);
      if(entry.isDirectory()) check(f);
      else if(/\.mogrt$/i.test(f)) {
        const info=context.mogrtInfo(f);
        assert.ok(info.duration>0 && info.thumb.startsWith("data:image/png"),entry.name);
      }
    }
  }
  check(root);
});

function styleSetup() {
  const h=setup();
  let second=23;
  const prop={displayName:"Scale",getValue:()=>second,setValue:v=>{second=v;}};
  const other={name:"Other",mediaType:"Video",nodeId:"other",
    components:list({displayName:"Motion",properties:list(prop)})};
  h.seq.videoTracks=list(track(h.clip,other));
  h.seq.getSelection=()=>[h.clip,other];
  function style(action,fields,token) {
    return JSON.parse(h.api.nugrahaveStyle(JSON.stringify({action,fields,token})));
  }
  const fields=style("capture").fields;
  fields[0].value=66;
  return {...h,other,second:prop,fields,style,preview:()=>style("preview",fields),
    apply:token=>style("apply",fields,token)};
}
test("batch style changes two clips and one Undo restores both",()=>{
  const h=styleSetup(), plan=h.preview();
  assert.equal(plan.matched,2);
  assert.equal(h.apply(plan.token).count,2);
  assert.equal(h.prop.getValue(),66); assert.equal(h.second.getValue(),66);
  assert.ok(h.history()); assert.equal(h.prop.getValue(),10); assert.equal(h.second.getValue(),23);
  assert.ok(h.history("redo")); assert.equal(h.second.getValue(),66);
});
test("skip animated or mismatched fields and refuse stale plan",()=>{
  const h=styleSetup(), plan=h.preview();
  h.second.isTimeVarying=()=>true;
  assert.equal(h.preview().matched,1);
  assert.equal(h.apply(plan.token).ok,false);
  assert.equal(h.prop.getValue(),10);
  h.second.isTimeVarying=()=>false; h.second.displayName="Opacity";
  assert.equal(h.preview().skipped,1);
});
test("second setter failure rolls back first",()=>{
  const h=styleSetup();
  h.second.setValue=()=>{};
  assert.equal(h.apply(h.preview().token).ok,false);
  assert.equal(h.prop.getValue(),10); assert.equal(h.history(),false);
});
test("font size preset retains target text",()=>{
  const h=styleSetup();
  const raw=(txt,size)=>JSON.stringify({textEditValue:txt,fontSizeEditValue:[size]});
  h.prop.displayName=h.second.displayName="Source Text";
  h.prop.setValue(raw("Intro",32)); h.second.setValue(raw("Other",19));
  const fields=h.style("capture").fields;
  const plan=h.style("preview",fields);
  assert.equal(plan.count,1);
  assert.ok(h.style("apply",fields,plan.token).ok);
  assert.deepEqual(JSON.parse(h.second.getValue()),JSON.parse(raw("Other",32)));
});
test("reject changed playhead after placement preview",()=>{
  const h=setup(); h.clip.end={seconds:0};
  let calls=0; h.seq.importMGT=()=>{calls++;return {};};
  const plan=JSON.parse(h.api.nugrahaveApplyPreset('{"preview":true,"assetPath":"x.mogrt"}'));
  h.seq.getPlayerPosition=()=>({seconds:2,ticks:"456"});
  assert.equal(JSON.parse(h.api.nugrahaveApplyPreset(JSON.stringify({assetPath:"x.mogrt",token:plan.token}))).ok,false);
  assert.equal(calls,0);
});
test("persistent stars and usage sorting",t=>{
  const {run}=panel(t);
  run('const a={id:"one"},b={id:"two"}; changeUsage(a,true);changeUsage(b,false);changeUsage(b,false);changeUsage(a,false)');
  assert.ok(run('readJsonSafe(studioFile,{}).usage["id:one"].star'));
  assert.equal(run('el("collection").value="frequent";collectionItems([a,b])[0].id'),"two");
  assert.equal(run('el("collection").value="star";collectionItems([a,b]).length'),1);
});
test("render queue deduplicates, pauses and retries failed items",async t=>{
  const {run}=panel(t);
  run(`findAerender=()=>"mock";const calls=[]; allPresets=[{id:1},{id:2}];
    renderOne=async p=>{calls.push(p.id);if(calls.length===1){queue.paused=true;throw Error("fail")}}`);
  await run("renderInBackground([...allPresets,...allPresets])");
  assert.equal(run("queue.pending.length"),1);
  assert.equal(run("queue.failed.length"),1);
  await run("queue.paused=false;renderInBackground(queue.failed.map(f=>f.p))");
  assert.equal(run("calls.join()"),"1,2,1"); assert.equal(run("queue.done"),2);
  assert.equal(run("queue.failed.length"),0);
});
test("cache removes oldest pairs only",async t=>{
  const {run}=panel(t);
  run(`fs.mkdirSync(previewsDir);for(const x of ["old.sprite.jpg","old.sprite.jpg.key","new.sprite.jpg","new.sprite.jpg.key","keep.png"]){
    const f=path.join(previewsDir,x); fs.writeFileSync(f,"a"); if(x.startsWith("old"))fs.utimesSync(f,10,10)}`);
  await run("trimCache(2)");
  assert.equal(run('fs.readdirSync(previewsDir).sort().join()'),"keep.png,new.sprite.jpg,new.sprite.jpg.key");
  await run("trimCache(0)");
  assert.equal(run('fs.readdirSync(previewsDir).join()'),"keep.png");
});
test("folder pack round-trip preserves file and sidecar",async t=>{
  const {run}=panel(t);
  run(`const source=path.join(dataDir,"Demo.mogrt");fs.writeFileSync(source,"template");fs.writeFileSync(path.join(dataDir,"Demo.png"),"thumb")`);
  const exported=await run('exportPack([{name:"Demo",folder:"Brand/Titles",assetPath:source}],dataDir)');
  assert.equal(JSON.parse(fs.readFileSync(path.join(exported,"pack.json"))).items.length,1);
  await run('pickFolderNativeExplorer=async()=>({ok:true,path:'+JSON.stringify(exported)+'});importFolder()');
  assert.equal(run('fs.readFileSync(allPresets[0].assetPath,"utf8")'),"template");
  assert.equal(run('fs.readFileSync(sidecars(allPresets[0].assetPath)[0],"utf8")'),"thumb");
});
test("tools navigation opens all four pages",t=>{
  const {run}=panel(t);
  for (const page of ["queue","library","styles","diag"]) assert.equal(run('openTool("'+page+'");toolPage'),page);
});
test("cancel after current leaves next jobs runnable",async t=>{
  const {run}=panel(t);
  run('findAerender=()=>"mock"; allPresets=[{id:1},{id:2}]; renderOne=async()=>cancelRemaining()');
  await run("renderInBackground(allPresets)");
  assert.equal(run("queue.done"),1); assert.equal(run("queue.cancelled"),1);
  await run("renderInBackground([allPresets[1]])");
  assert.equal(run("queue.done"),2); assert.equal(run("activeJob"),"");
});

test("locked tracks and keyframes block both direct edits and history",()=>{
  const h=setup();
  assert.ok(h.set(22));
  h.seq.videoTracks[0].isLocked=()=>true;
  assert.equal(h.set(77),false);assert.equal(h.history(),false);
  h.seq.videoTracks[0].isLocked=()=>false;
  h.prop.isTimeVarying=()=>true;
  assert.equal(h.history(),false);assert.equal(h.set(30),false);
  assert.equal(h.prop.getValue(),22);
  h.prop.isTimeVarying=()=>false;
  assert.ok(h.history());assert.equal(h.prop.getValue(),10);
});
test("batch rechecks locks, supports old styles, never applies video styles to audio",()=>{
  const h=styleSetup();
  const plan=h.preview();
  h.seq.videoTracks=list(track(h.clip),track(h.other));
  h.seq.videoTracks[1].isLocked=()=>true;
  assert.equal(h.apply(plan.token).ok,false);
  assert.equal(h.preview().matched,1);
  h.seq.videoTracks[1].isLocked=()=>false;
  h.other.mediaType="Audio";
  assert.equal(h.preview().matched,1);
  h.other.mediaType="Video";
  delete h.fields[0].media;
  assert.equal(h.preview().matched,2);
});
test("transitions on tracks and muted tracks reject placement",()=>{
  const h=setup();h.clip.end={seconds:1};
  const plan=()=>JSON.parse(h.api.nugrahaveApplyPreset('{"assetPath":"demo.mogrt","preview":true}'));
  h.seq.audioTracks[0].transitions=list({end:{seconds:2}});
  assert.equal(plan().ok,false);
  h.seq.audioTracks[0].transitions=list();
  h.seq.videoTracks[0].isMuted=()=>true; assert.equal(plan().ok,false);
  h.seq.videoTracks[0].isMuted=()=>false; assert.ok(plan().ok);
});
function dragFixture(t) {
  const {run}=panel(t);
  run(`const payloads={},dragEvent={preventDefault(){this.cancelled=true},dataTransfer:{
    setData(k,v){payloads[k]=v},getData(k){return payloads[k]}}};
    const graphic={id:"g",type:"mogrt",name:"Title",assetPath:path.join(dataDir,"sample.mogrt")};
    const video={id:"v",type:"mp4",name:"Footage",assetPath:path.join(dataDir,"sample.mp4")};
    allPresets=[graphic,video]; allPresets.forEach(p=>fs.writeFileSync(p.assetPath,"data"));
    const scripts=[];evalHost=async script=>{scripts.push(script);return {ok:true,time:1,video:1,audio:1,token:"T",message:"ok"}}`);
  return run;
}
test("native video drag works without activation and only exports requested media",t=>{
  const run=dragFixture(t);
  run("startDrag(dragEvent,video)");
  assert.equal(run('payloads["com.adobe.cep.dnd.file.0"]'),run("video.assetPath"));
  run("resetDrag()");assert.equal(run("scripts.length"),0);
});
test("MOGRT never uses unguarded video drag or an internal drop zone",t=>{
  const run=dragFixture(t);
  run("startDrag(dragEvent,graphic)");
  assert.ok(run("dragEvent.cancelled && Object.keys(payloads).length===0"));
  assert.doesNotMatch(read("client/index.html"),/timelineDrop|Seret MOGRT ke sini/);
  assert.doesNotMatch(read("client/dragdrop.js"),/dropGraphic|application\/x-nugrahave-id/);
});
test("folder removal cleans paused queue, failures and usage",t=>{
  const {run}=panel(t);
  run('const p={id:"gone"},q={id:"keep"};queue.paused=true;queue.pending=[p,q];queue.failed=[{p}];changeUsage(p,true);forgetPresets([p])');
  assert.equal(run("queue.pending[0].id"),"keep");
  assert.equal(run("queue.failed.length"),0);assert.equal(run("usageOf(p).star"),false);
});
test("failed preference write rolls back style removal",t=>{
  const {run}=panel(t);
  assert.equal(run('studio.styles=[{name:"Old"}];writeJsonSafe=()=>{throw Error("disk full")};styleChange(()=>studio.styles.pop())'),false);
  assert.equal(run("studio.styles[0].name"),"Old");
});
test("filtered tree and grid agree, narrow panel and grid remain bounded",t=>{
  const {run}=panel(t);
  run(`let seen;renderTree=(query,items)=>{seen=items};
    allPresets=Array.from({length:48},(_,i)=>({name:"Demo "+i,id:i,type:"mogrt",assetPath:"missing",folder:"Folder"}));
    changeUsage(allPresets[20],true);el("collection").value="star";renderSidebarAndGrid()`);
  assert.equal(run("seen.length"),1);assert.equal(run("gridItems[0].id"),20);
  run('el("collection").value="all";sizeEl.value=190;renderSidebarAndGrid()');
  for(const width of [110,176,250,420,900]) {
    run("presetListEl.clientWidth="+width+";drawGrid(true);revealCard(47)");
    assert.ok(run("cardById.has(47) && metrics().cols>0"));
  }
});

test("missing and inconsistent metadata do not enable drag",t=>{
  const run=dragFixture(t);
  run(`let src={duration:{scale:30,value:121},hasaudio:false};
       let defs={en_US:src};readZipEntry=(file,key)=>key==="definition.json"?
       Buffer.from(JSON.stringify({sourceInfoLocalized:defs})):null`);
  assert.equal(run("mogrtInfo(graphic.assetPath).drop.audio"),false);
  assert.equal(run("infoCache.clear();defs.id={...src,hasaudio:true};mogrtInfo(graphic.assetPath).drop"),undefined);
  assert.equal(run("infoCache.clear();defs={en:{duration:src.duration}};mogrtInfo(graphic.assetPath).drop"),undefined);
});
test("MOGRT Add validates and imports without confirmation",async t=>{
  const run=dragFixture(t);
  await run('window.confirm=()=>{throw Error("dialog")};applyPreset(graphic)');
  assert.equal(run("scripts.length"),2);
});
function nativeFixture(t){
  const run=dragFixture(t);
  run(`const calls=[],handlers={},card={isConnected:true,closest:()=>null,classList:{add(){},remove(){}},addEventListener:(k,v)=>handlers[k]=v};
    dragEvent.target=card;const press={button:0,detail:1,target:card};
    mogrtInfo=()=>({drop:{duration:4.567,audio:false}});
    window.confirm=()=>{throw Error("dialog")};
    cursorCall=async req=>{calls.push(req.action);return {ok:true,lanes:"V3",placed:req.action==="finish",seconds:5,video:3}};
    attachDrag(card,graphic)`);
  return run;
}
test("one native file drag from card and one replacement without a dialog",async t=>{
  const run=nativeFixture(t);
  assert.equal(run("typeof handlers.mousedown"),"undefined");
  run("handlers.dragstart(dragEvent)");
  assert.ok(run("card.draggable && cursorJob.phase==='drag'"));
  assert.match(run('payloads["com.adobe.cep.dnd.file.0"]'),/NV_Duration_4567_[a-f0-9]{24}\.mov$/);
  await run("handlers.dragend()");
  assert.equal(run("calls.join()"),"finish");
  assert.equal(run("usageOf(graphic).count"),1);
});
test("immediate drag uses transparent canvas and a unique duration file per gesture",async t=>{
  const run=nativeFixture(t);
  run(`let ghost;dragEvent.dataTransfer.setDragImage=(el,x,y)=>ghost=[el,x,y];
    handlers.dragstart(dragEvent);const firstFile=cursorJob.request.file`);
  assert.ok(run('ghost[0]===document.getElementById("dragGhost") && !ghost[1] && !ghost[2]'));
  await run("settleCursor(cursorJob,false)");
  run("handlers.dragstart(dragEvent)");
  assert.ok(run("firstFile!==cursorJob.request.file && calls.length===0"));
});
test("video duration is encoded in the MOV; no overlay or screen capture",t=>{
  const run=nativeFixture(t);
  assert.equal(run('const b=nativeMovie(4.567);b.readUInt32BE(b.indexOf("mvhd")+20)'),4567);
  assert.throws(()=>run("nativeMovie(0)"));
  assert.doesNotMatch(read("client/cursor.js")+read("client/timeline.js")+read("client/TimelineOverlay.cs"),/CopyFromScreen|detectTimeline|powershell|GetAsyncKeyState/i);
});
test("folder picker + real recursive copies, accents, duplicates and reload",async t=>{
  const {run,dir}=panel(t);
  const base=path.join(dir,"Judul é"),sub=path.join(base,"Detail");
  fs.mkdirSync(sub,{recursive:true});
  fs.writeFileSync(path.join(sub,"Scene.MOGRT"),"test");
  fs.writeFileSync(path.join(sub,"Scene.png"),"pic");
  fs.writeFileSync(path.join(base,"Footage.mp4"),"test");
  run('evalHost=async()=>({ok:true,path:'+JSON.stringify(base)+'});sizeEl.value=148;');
  await run("importFolder()");
  assert.equal(run("selectedFolder"),"Judul é");
  assert.equal(run("gridItems.length"),2);
  assert.equal(run("allPresets.find(p=>p.type==='mogrt').folder"),"Judul é/Detail");
  assert.ok(run("fs.existsSync(sidecars(allPresets.find(p=>p.type==='mogrt').assetPath)[0])"));
  await run("importFolder()");assert.equal(run("readUserData().presets.length"),2);
  run("loadPresets()");assert.equal(run("gridItems.length"),2);
});
test("cancelled picker and empty folder leave manifest unchanged",async t=>{
  const {run}=panel(t);
  await run("evalHost=async()=>({cancelled:true});importFolder()");
  await run("evalHost=async()=>({ok:true,path:dataDir});importFolder()");
  assert.equal(run("fs.existsSync(userManifestPath)"),false);
});
test("folder normalization and old manifest BOM",t=>{
  const {run}=panel(t);
  run('fs.writeFileSync(userManifestPath,"\\uFEFF"+JSON.stringify({presets:[{folder:"Brand\\\\Group//"}]}))');
  assert.equal(run("readUserData().presets[0].folder"),"Brand/Group");
});
test("playhead Add accepts exact gap and occupied audio for silent template",()=>{
  const h=setup();let args;
  h.seq.videoTracks=list(track({end:{seconds:1}},{start:{seconds:4},end:{seconds:6}}),track({start:{seconds:0},end:{seconds:20}}));
  h.seq.audioTracks=list(track({start:{seconds:0},end:{seconds:20}}));
  h.seq.timebase="8467200000";h.seq.importMGT=(...x)=>{args=x;return {}};
  const call=(q)=>JSON.parse(h.api.nugrahaveApplyPreset(JSON.stringify({assetPath:"x.mogrt",duration:3,audio:false,...q})));
  assert.equal(call({preview:true,duration:3.01}).ok,false);
  assert.equal(call({preview:true,audio:true}).ok,false);
  const plan=call({preview:true});assert.ok(plan.ok,plan.error);
  assert.ok(call({token:plan.token}).ok);assert.deepEqual(args,["x.mogrt","123",0,0]);
  h.seq.videoTracks[0].transitions=list({start:{seconds:3.9},end:{seconds:4.1}});
  assert.equal(call({token:plan.token}).ok,false);
});
test("Add works independently of drag",async t=>{
  const run=nativeFixture(t);
  assert.equal(run("typeof handlers.mousedown"),"undefined");
  await run("applyPreset(graphic)");
  assert.equal(run("calls.join()"),"");
  assert.equal(run("scripts.length"),2);
  assert.match(run("scripts[0]"),/4.567/);
});
test("property color channels are rounded to valid hexadecimal",t=>{
  assert.equal(panel(t).run("rgbToHex(10.6,0,255.1)"),"#0b00ff");
});
test("Add checks V1 up, skips a short V3 gap, picks exact V4 gap before empty V5",()=>{
  const h=setup(),calls=[];
  const clip=(a,b)=>({start:{seconds:a},end:{seconds:b}});
  h.seq.videoTracks=list(track(clip(0,7)),track(clip(.5,2)),track(clip(3.99,9)),track(clip(0,1),clip(4,7)),track());
  h.seq.timebase="8467200000";h.seq.importMGT=(...args)=>{calls.push(args);return {}};
  const call=q=>JSON.parse(h.api.nugrahaveApplyPreset(JSON.stringify({assetPath:"x.mogrt",duration:3,audio:false,...q})));
  const plan=call({preview:true});assert.equal(plan.video,4);
  assert.ok(call({token:plan.token}).ok);assert.deepEqual(calls,[["x.mogrt","123",3,0]]);
  h.seq.videoTracks[3].clips=list(clip(3,5));
  assert.equal(call({token:plan.token}).ok,false);
  assert.equal(call({preview:true}).video,5);
  h.seq.videoTracks[0].clips=list(clip(4,5));
  assert.equal(call({preview:true}).video,1);
  assert.equal(calls.length,1);
});
