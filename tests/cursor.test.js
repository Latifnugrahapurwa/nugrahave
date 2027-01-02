const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const host=fs.readFileSync(path.join(__dirname,"../host/index.jsx"),"utf8");
const list=(...a)=>Object.assign(a,{numItems:a.length,numTracks:a.length,numSequences:a.length});
function lane(id,locked=false,...clips) {
  return {id,locked,clips:list(...clips),transitions:list(),isLocked(){return this.locked;},
    setLocked(v){this.locked=!!v;},isMuted(){return false;}};
}
function fixture() {
  const id="abc123abc123abc123abc123",file="/cache/NV_Duration_4567_"+id+".mov";
  const old={nodeId:10,start:{seconds:0},end:{seconds:70}},later={nodeId:11,start:{seconds:90},end:{seconds:100}};
  const target=lane(2,false,old,later), imports=[], ticks="20004311234567899";
  target.transitions=list(old);
  const seq={videoTracks:list(lane(1,true,old),target,lane(3)),audioTracks:list(lane(4,false,old,later)),
    getPlayerPosition(){throw Error("drag must not use playhead");},
    importMGT(asset,time,v,a){
      imports.push([asset,time,v,a]);
      const created={nodeId:20,start:{ticks:time,seconds:73}};
      target.clips=list(...target.clips,created);return created;
    }};
  const api={};
  function File(f){this.fsName=f;this.name=f.split("/").pop();this.exists=true;}
  vm.runInNewContext(host,{$:{global:api},app:{project:{activeSequence:seq}},File});
  const call=(extra={})=>JSON.parse(api.nugrahaveCursor(JSON.stringify({id,file,sound:false,duration:4.567,asset:"/x.mogrt",action:"finish",...extra})));
  function drop(media=file){
    const clip={nodeId:30,start:{ticks,seconds:73},projectItem:{getMediaPath:()=>media},
      remove(ripple,align){assert.equal(ripple,false);assert.equal(align,false);target.clips=list(...target.clips.filter(c=>c!==clip));}};
    target.clips=list(old,clip,...target.clips.slice(1));return clip;
  }
  return {call,drop,imports,target,seq,old,later,ticks,file};
}
test("exact native ticks on populated V2 with transitions and empty V3, no lock writes",()=>{
  assert.doesNotMatch(host,/\.setLocked\s*\(|\.addTracks\s*\(/);
  const f=fixture();assert.ok(f.call().waiting);
  f.drop();const r=f.call();assert.ok(r.placed,r.error);
  assert.deepEqual(f.imports,[["/x.mogrt",f.ticks,1,0]]);
  assert.equal(f.target.clips[0],f.old);assert.equal(f.target.clips[1],f.later);
  assert.ok(f.call().waiting);assert.equal(f.imports.length,1);
});
test("native overwrite accepted without applying Add rules",()=>{
  const f=fixture();f.old.end.seconds=74;f.drop();assert.ok(f.call().placed);
});
test("stale gestures, same basename and ambiguous markers cannot remove media",()=>{
  const f=fixture();f.drop(f.file.replace("cache","other"));f.drop(f.file.replace("abc","aaa"));
  assert.ok(f.call().waiting);f.drop();f.drop();assert.ok(f.call().error);
  assert.equal(f.target.clips.length,6);assert.equal(f.imports.length,0);
});
test("manual lock and failed marker removal prevent import",()=>{
  const f=fixture();f.drop().remove=()=>{};f.target.locked=true;
  assert.ok(f.call().error);assert.equal(f.target.locked,true);
  f.target.locked=false;assert.ok(f.call().error);assert.equal(f.imports.length,0);
});
test("silent drag with no audio tracks",()=>{
  const f=fixture();f.seq.audioTracks=list();f.drop();assert.ok(f.call().placed);
});
test("failed import is reported and not repeated",()=>{
  const f=fixture();f.drop();f.seq.importMGT=()=>null;
  assert.ok(f.call().error);assert.ok(f.call().waiting);
});
