const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const host=fs.readFileSync(path.join(__dirname,"../host/index.jsx"),"utf8");
const list=(...a)=>Object.assign(a,{numItems:a.length,numTracks:a.length,numSequences:a.length});
const base=20004311234567899n;
const tick=n=>String(base+BigInt(n));
function clip(id,x,y){return {nodeId:id,start:{ticks:tick(x),seconds:73},end:{ticks:tick(y)}};}
function lane(id,...clips) {
  return {id,locked:false,clips:list(...clips),transitions:list(),isLocked(){return this.locked;},
    setLocked(v){this.locked=!!v;},isMuted(){return false;}};
}
function fixture() {
  const f={imports:[],duration:100,removed:0,deleted:0};
  const left=clip("left",-100,0),right=clip("right",100,200),song=clip("song",-100,200);
  const video=lane(1,left,right),manual=lane(2),music=lane(3,song),other=lane(4,left);
  manual.locked=true;
  const src={sequenceID:"main",name:"Work",projectItem:{nodeId:23},videoTracks:list(video,manual),audioTracks:list(music),
    getPlayerPosition(){throw Error("playhead forbidden");},
    importMGT(asset,start,v,a){
      assert.equal(p.activeSequence,src);assert.ok(!video.locked && other.locked && manual.locked);
      f.imports.push([asset,start,v,a]);
      const item=clip("real",0,f.duration);video.clips=list(left,item,right);return item;
    }};
  const alt={sequenceID:"alt",videoTracks:list(other)};
  const p={documentID:"P",activeSequence:src,sequences:list(src,alt),
    openSequence(id){this.activeSequence=this.sequences.find(x=>x.sequenceID===id);},
    deleteSequence(seq){assert.equal(seq,f.tmp);assert.equal(this.activeSequence,src);f.deleted++;this.sequences=list(src,alt);return true;}};
  function duplicate(t){const r=lane(t.id,...t.clips);r.transitions=list(...t.transitions);r.locked=t.locked;return r;}
  src.clone=()=>{
    f.tmp={sequenceID:"copy",projectItem:{nodeId:24},videoTracks:list(...src.videoTracks.map(duplicate)),
      audioTracks:list(...src.audioTracks.map(duplicate)),importMGT(asset,start,v,a){
        assert.equal(p.activeSequence,f.tmp);assert.ok(video.locked && other.locked);
        if(f.probe)f.probe(this,a);
        const item=clip("probe",0,f.duration);this.videoTracks[v].clips=list(item);return item;
      }};
    p.sequences=list(src,alt,f.tmp);return true;
  };
  const app={project:p,projects:{numProjects:1}},api={};
  function File(file){this.fsName=file;this.name=file.split("/").pop();this.exists=true;}
  vm.runInNewContext(host,{$:{global:api},app,File});
  const id="abc123abc123abc123abc123",file="/cache/NV_Cursor.png";
  const call=(action,extra={})=>JSON.parse(api.nugrahaveCursor(JSON.stringify({id,file,asset:"/x.mogrt",action,...extra})));
  function arm(){const r=call("arm");assert.ok(r.ok,r.error);assert.equal(p.activeSequence,f.tmp);assert.equal(r.lanes,"V1");}
  function drop(x=0,media=file) {
    const t=f.tmp.videoTracks[0];
    const marker={...clip("marker",x,x+150),projectItem:{getMediaPath:()=>media},
      remove(ripple,align){assert.equal(ripple,false);assert.equal(align,false);f.removed++;t.clips=list();}};
    // Model a destructive still overwrite on the clone, including the next clip.
    t.clips=list(marker);return marker;
  }
  function restored(){
    assert.equal(video.locked,false);assert.equal(music.locked,false);assert.equal(manual.locked,true);
    assert.equal(other.locked,false);assert.equal(video.clips[0],left);assert.equal(video.clips.at(-1),right);assert.equal(video.clips.length,2+f.imports.length);
    assert.equal(music.clips[0],song);assert.equal(call("status").owner,"");assert.equal(p.activeSequence,src);
  }
  return Object.assign(f,{app,p,src,video,manual,music,other,call,arm,drop,restored});
}
test("exact fit on a populated lane, full audio, precision beyond JS integers",()=>{
  const f=fixture();f.arm();assert.equal(f.call("finish").waiting,true);f.drop();
  const r=f.call("finish");assert.ok(r.placed,r.error);
  assert.deepEqual(f.imports,[["/x.mogrt",tick(0),0,0]]);assert.equal(f.deleted,1);
  f.restored();assert.equal(f.call("finish").ok,false);assert.equal(f.imports.length,1);
});
for (const issue of ["inside","one tick over","transition","audio overwrite","extra audio","invalid duration","probe failure","changed source","unlock","new track","wrong sequence","foreign path","duplicate marker","muted"]) {
  test("no original import on "+issue,()=>{
    const f=fixture();
    if(issue==="transition")f.video.transitions=list(clip("fade",90,110));
    f.arm();const marker=f.drop(issue==="inside"?-1:0,issue==="foreign path"?"/other/NV_Cursor.png":undefined);
    if(issue==="one tick over") f.duration=101;
    if(issue==="invalid duration") f.duration=0;
    if(issue==="audio overwrite") f.probe=(tmp)=>tmp.audioTracks[0].clips=list(clip("new",0,100));
    if(issue==="extra audio") f.probe=tmp=>tmp.audioTracks=list(...tmp.audioTracks,lane(11));
    if(issue==="probe failure")f.probe=()=>{throw Error("bad template")};
    if(issue==="changed source")f.video.clips[1].start.ticks=tick(80);
    if(issue==="unlock")f.other.locked=false;
    if(issue==="new track")f.tmp.videoTracks=list(...f.tmp.videoTracks,lane(55));
    if(issue==="wrong sequence")f.p.activeSequence=f.src;
    if(issue==="duplicate marker")f.tmp.videoTracks[0].clips=list(marker,marker);
    if(issue==="muted")f.tmp.videoTracks[0].isMuted=()=>true;
    const r=f.call("finish",{last:true});assert.equal(r.ok,false,r.error);assert.equal(f.imports.length,0);
    assert.equal(f.deleted,1);f.restored();
  });
}
test("audio can use an existing gap on A2",()=>{
  const f=fixture(),fx=lane(12,clip("lead",-50,0),clip("tail",100,150));
  f.src.audioTracks=list(f.music,fx);f.arm();f.drop();
  f.probe=(tmp,a)=>{assert.equal(a,1);tmp.audioTracks[a].clips=list(fx.clips[0],clip("sound",0,100),fx.clips[1]);};
  const r=f.call("finish");assert.ok(r.placed,r.error);assert.equal(f.imports[0][3],1);f.restored();
});
test("early cancel, timeout and session ownership",()=>{
  const f=fixture();f.arm();assert.equal(f.call("arm").ok,false);assert.equal(f.call("cancel",{id:"bad"}).ok,false);
  f.call("cancel");f.restored();f.arm();assert.equal(f.call("finish",{last:true}).ok,false);f.restored();
});
test("multi-project, clone failure and unavailable lock are closed failures",()=>{
  for(const change of [f=>f.app.projects.numProjects=2,f=>f.src.clone=()=>false,f=>f.other.setLocked=()=>{},f=>delete f.video.setLocked]){
    const f=fixture();change(f);assert.equal(f.call("arm").ok,false);f.restored();
  }
});
test("failed import restores locks",()=>{
  const f=fixture();f.arm();f.drop();f.src.importMGT=()=>{throw Error("invalid graphic")};
  assert.match(f.call("finish").error,/invalid graphic/);f.restored();
});
test("recovery never repeats an import and cannot delete a renamed copy",()=>{
  const f=fixture();f.arm();const name=f.tmp.name;f.tmp.name="Keep";
  assert.ok(f.call("cancel").recovery);assert.equal(f.deleted,0);
  f.tmp.name=name;f.call("cancel");f.restored();
  f.arm();f.drop();const unlock=f.other.setLocked;f.other.setLocked=()=>{};
  assert.ok(f.call("finish").recovery);f.other.setLocked=unlock;f.call("cancel");f.restored();assert.equal(f.imports.length,1);
});
