const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const host=fs.readFileSync(path.join(__dirname,"../host/index.jsx"),"utf8");
const list=(...a)=>Object.assign(a,{numItems:a.length,numTracks:a.length});
const unit=8467200000;
const time=f=>({ticks:String(BigInt(f)*BigInt(unit))});
const span=(x,y)=>({start:time(x),end:time(y)});
function lane(id,...items){return {id,clips:list(...items),transitions:list(),isLocked:()=>false,isMuted:()=>false};}
function fixture(frame=100){
  const v=lane(1,span(frame-20,frame),span(frame+30,frame+100)),a=lane(2,span(0,frame+100)),calls=[];
  const seq={sequenceID:"main",timebase:String(unit),getPlayerPosition:()=>time(1),videoTracks:list(v),audioTracks:list(a),
    importMGT(...args){calls.push(args);return span(frame,frame+30);}};
  const app={project:{activeSequence:seq,documentID:"p"}},api={};
  const f={size:10};
  function File(){Object.assign(this,{exists:true,length:f.size,modified:new Date(100)});}
  vm.runInNewContext(host,{app,$:{global:api},File});
  const call=req=>JSON.parse(api.nugrahaveCursor(JSON.stringify(req)));
  const key=call({action:"read"}).key;
  const arm=opts=>call({action:"arm",duration:1,audio:false,id:"job",asset:"/x.mogrt",unit,key,...opts});
  const drop=opts=>call({action:"drop",frame,v:0,a:0,id:"job",unit,key,...opts});
  return Object.assign(f,{seq,v,a,calls,arm,drop});
}
test("no sequence switching, locator or lock writes",()=>{
  assert.doesNotMatch(host,/\.clone\(|openSequence|deleteSequence|NV_Cursor|setLocked\(/);
});
for(const frame of [100,30000001])test("exact fit with full audio at frame "+frame,()=>{
  const f=fixture(frame);assert.equal(f.arm().frames,30);
  assert.equal(f.drop().placed,true);assert.deepEqual(f.calls,[["/x.mogrt",time(frame).ticks,0,0]]);
  assert.equal(f.drop().ok,false);assert.equal(f.calls.length,1);
});
for(const reason of ["left","right","transition","partial frame","audio","locked","muted","new clip","scope","timebase","file","replay","invalid track","stale","longer"]){
  test("reject "+reason+" before import",()=>{
    const f=fixture();const opts={};
    if(reason==="left")opts.frame=99;
    if(reason==="right")opts.frame=101;
    if(reason==="transition")f.v.transitions=list(span(129,135));
    if(reason==="partial frame")f.v.clips[1].start.ticks=String(BigInt(time(130).ticks)-1n);
    if(reason==="locked")f.v.isLocked=()=>true;
    if(reason==="muted")f.v.isMuted=()=>true;
    if(reason==="invalid track")opts.v=1;
    if(reason==="replay")opts.id="old";
    if(reason==="stale")opts.key="wrong";
    assert.ok(f.arm({audio:reason==="audio",duration:reason==="longer"?1.01:1}).ok);
    if(reason==="scope")f.seq.sequenceID="other";
    if(reason==="timebase")f.seq.timebase=1;
    if(reason==="file")f.size++;
    if(reason==="new clip")f.v.clips=list(span(101,102));
    assert.equal(f.drop(opts).ok,false);assert.equal(f.calls.length,0);
  });
}
test("audio uses a gap rather than a blank track",()=>{
  const f=fixture();f.seq.audioTracks=list(f.a,lane(3,span(0,100),span(130,140)));
  assert.ok(f.arm({audio:true}).ok);assert.ok(f.drop({a:1}).placed);assert.equal(f.calls[0][3],1);
});
test("invalid source duration or audio fails closed",()=>{
  const f=fixture();for(const opts of [{duration:0},{duration:null},{audio:null}])assert.equal(f.arm(opts).ok,false);
});
