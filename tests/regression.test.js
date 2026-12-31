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
test("no drag, temporary project bin deletion or sequence preview entry points",()=>{
  assert.doesNotMatch(read("host/index.jsx"),/deleteBin|ReplaceMarker|RenderPreview|overwriteClip|addTracks/);
  assert.doesNotMatch(read("client/dragdrop.js"),/dataTransfer|buildAvi/);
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
  const add=()=>JSON.parse(h.api.nugrahaveApplyPreset('{"assetPath":"demo.mogrt"}')).ok;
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
    setInterval(){},setTimeout(){},process,Buffer,require,console,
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
