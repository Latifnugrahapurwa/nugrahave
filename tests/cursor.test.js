const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const host=fs.readFileSync(path.join(__dirname,"../host/index.jsx"),"utf8");
const list=(...a)=>Object.assign(a,{numItems:a.length,numTracks:a.length,numSequences:a.length});
function lane(id,locked=false,...clips) {
  return {id,locked,clips:list(...clips),transitions:list(),isLocked(){return this.locked;},
    setLocked(v){this.locked=!!v;},isMuted(){return false;}};
}
function fixture() {
  const old={nodeId:10,start:{ticks:"0"},end:{ticks:"999999999999999999"}};
  const video=lane(1,false,old),empty=lane(2),audio=lane(3),music=lane(4,false,old),manual=lane(5,true,old);
  const other={name:"alt",sequenceID:"S2",videoTracks:list(lane(6,false,old))};
  const imports=[];
  const seq={name:"main",sequenceID:"S1",videoTracks:list(video,empty,manual),audioTracks:list(music,audio),
    getPlayerPosition(){throw Error("must never use playhead");},
    importMGT(asset,ticks,v,a) {
      assert.equal(video.locked,true); assert.equal(music.locked,true); assert.equal(manual.locked,true);
      assert.equal(other.videoTracks[0].locked,true); assert.equal(empty.clips.numItems,0);
      imports.push([asset,ticks,v,a]);
      const created={nodeId:20,start:{ticks,seconds:73}};
      empty.clips=list(created); return created;
    }};
  const project={documentID:"p",sequences:list(seq,other),activeSequence:seq};
  const app={project,projects:{numProjects:1}};
  const api={};
  function File(f){this.fsName=f;this.name=f.split("/").pop();this.exists=true;}
  vm.runInNewContext(host,{$:{global:api},app,File});
  const id="abc123abc123abc123abc123",file="/cache/NV_Cursor.png";
  const call=(action,extra={})=>JSON.parse(api.nugrahaveCursor(JSON.stringify({id,file,asset:"/x.mogrt",action,...extra})));
  function drop(media=file){
    const clip={nodeId:30,start:{ticks:"20004311234567899"},projectItem:{getMediaPath:()=>media},
      remove(ripple,align){assert.equal(ripple,false);assert.equal(align,false);empty.clips=list();}};
    empty.clips=list(clip);return clip;
  }
  function restored(){
    assert.equal(video.locked,false); assert.equal(music.locked,false); assert.equal(manual.locked,true);
    assert.equal(other.videoTracks[0].locked,false);assert.equal(video.clips[0],old);
    assert.equal(music.clips[0],old); assert.equal(call("status").owner,"");
  }
  return {call,drop,restored,app,project,seq,empty,video,manual,music,audio,other,imports};
}
test("cursor uses exact native drop ticks (beyond JS integer precision) with locks held",()=>{
  const f=fixture(),r=f.call("arm");assert.ok(r.ok,r.error);assert.equal(r.lanes,"V2");
  assert.equal(f.call("finish").waiting,true);
  f.drop();assert.ok(f.call("finish").placed);
  assert.deepEqual(f.imports,[["/x.mogrt","20004311234567899",1,1]]);
  f.restored(); assert.equal(f.call("finish").ok,false);assert.equal(f.imports.length,1);
});
test("early cancel, late cancel and session ownership",()=>{
  const f=fixture();assert.ok(f.call("arm").ok);
  assert.equal(f.call("arm").ok,false);assert.equal(f.call("cancel",{id:"bad"}).ok,false);
  assert.ok(f.video.locked);f.call("cancel");f.restored();
  f.call("arm");assert.equal(f.call("finish",{last:true}).ok,false);f.restored();
});
test("reject multi-project or occupied audio",()=>{
  for(const change of [f=>f.app.projects.numProjects=2,f=>f.audio.clips=list({})]){
    const f=fixture();change(f);assert.equal(f.call("arm").ok,false);f.restored();
  }
});
test("muted and transition tracks cannot be used even when a new lane is allowed",()=>{
  for(const change of [f=>f.empty.transitions=list({}),f=>f.empty.isMuted=()=>true]){
    const f=fixture();change(f);assert.match(f.call("arm").lanes,/di atas V3/);
    const marker=f.drop();assert.equal(f.call("finish",{last:true}).ok,false);
    assert.equal(f.empty.clips[0],marker);assert.equal(f.imports.length,0);f.restored();
  }
});
test("eight occupied tracks stay protected while Premiere appends V9",()=>{
  const f=fixture(),tracks=[f.video,...Array.from({length:7},(_,i)=>lane(10+i,false,{nodeId:100+i}))];
  f.seq.videoTracks=list(...tracks);
  assert.match(f.call("arm").lanes,/di atas V8/);assert.ok(tracks.every(t=>t.locked));
  f.seq.videoTracks=list(...tracks,f.empty);f.drop();
  assert.ok(f.call("finish").placed);
  assert.deepEqual(f.imports,[["/x.mogrt","20004311234567899",8,1]]);
  assert.ok(tracks.every(t=>!t.locked));f.restored();
});
test("reject ambiguous new tracks, foreign items or a changed track order",()=>{
  for(const shape of ["middle","multiple","foreign","duplicate"]){
    const f=fixture();f.seq.videoTracks=list(f.video,f.manual);
    assert.ok(f.call("arm").ok);
    f.seq.videoTracks=shape==="middle"?list(f.video,f.empty,f.manual):list(f.video,f.manual,f.empty);
    if(shape==="multiple")f.seq.videoTracks=list(f.video,f.manual,f.empty,lane(9));
    if(shape==="duplicate")f.empty.id=f.video.id;
    const marker=f.drop();
    if(shape==="foreign")f.empty.clips=list(marker,{});
    assert.equal(f.call("finish",{last:true}).ok,false);assert.equal(f.imports.length,0);
    assert.equal(f.empty.clips[0],marker);f.restored();
  }
});
test("failure halfway through locking releases only locks owned by this session",()=>{
  const f=fixture();f.music.setLocked=()=>{};assert.equal(f.call("arm").ok,false);f.restored();
  const g=fixture();delete g.video.setLocked;assert.equal(g.call("arm").ok,false);g.restored();
});
test("changing sequence, unlocking a protected lane or editing the target blocks replacement",()=>{
  for(const change of [f=>f.project.activeSequence=f.other,f=>f.video.locked=false,
      f=>f.audio.clips=list({}),f=>f.empty.transitions=list({}),f=>f.empty.clips=list(f.empty.clips[0],{})]){
    const f=fixture();f.call("arm");const clip=f.drop();change(f);
    assert.equal(f.call("finish",{last:true}).ok,false);
    assert.equal(f.empty.clips[0],clip);assert.equal(f.imports.length,0);f.restored();
  }
});
test("never removes a clip that merely shares the filename",()=>{
  const f=fixture();f.call("arm");const original=f.drop("/unrelated/NV_Cursor.png");
  f.call("finish",{last:true});assert.equal(f.empty.clips[0],original);assert.equal(f.imports.length,0);f.restored();
});
test("failed import restores all prior locks",()=>{
  const f=fixture();f.call("arm");f.drop();f.seq.importMGT=()=>{throw Error("invalid graphic")};
  assert.match(f.call("finish").error,/invalid graphic/);f.restored();
});
test("retry after unlock failure never imports twice",()=>{
  const f=fixture();f.call("arm");f.drop();const unlock=f.video.setLocked;
  f.video.setLocked=()=>{};assert.ok(f.call("finish").recovery);
  assert.ok(f.call("status").owner);f.video.setLocked=unlock;
  f.call("cancel");f.restored();assert.equal(f.imports.length,1);
});
