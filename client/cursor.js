// Windows overlay uses physical desktop pixels and the original sequence only.
const mapBtn=document.getElementById("mapTimeline");
let timelineMap=null,overlay=null;
function cursorCall(body) {
  return evalHost(`nugrahaveCursor('${escapeJsString(JSON.stringify(body))}')`);
}
function overlayReady(){
  if(process.platform!=="win32") throw Error("Preview Timeline tersedia di Windows.");
  if(overlay)return overlay.ready;
  const file=path.join(extRoot,"client","TimelineOverlay.cs");
  const ps=path.join(process.env.SystemRoot||"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
  const proc=require("child_process").spawn(ps,["-NoProfile","-NonInteractive","-STA","-Command",
    "$ErrorActionPreference='Stop'; Add-Type -Path $env:NV_OVERLAY -ReferencedAssemblies System.dll,System.Drawing.dll,System.Windows.Forms.dll; [TimelineOverlay]::Run()"],
    {windowsHide:true,env:{...process.env,NV_OVERLAY:file}});
  const bridge=overlay={proc};
  bridge.ready=new Promise((resolve,reject)=>{
    let buffer="",error="";
    const timer=setTimeout(()=>proc.kill(),15000);
    function fail(){
      clearTimeout(timer);
      if(overlay!==bridge)return;
      overlay=null;markMap(null);
      const msg="Overlay berhenti. "+error.slice(0,120);
      reject(Error(msg));
      if(cursorJob && !cursorJob.saving)endCursor(cursorJob,msg);
    }
    proc.stdin.on("error",fail);proc.on("error",fail);proc.on("exit",fail);
    proc.stderr.on("data",data=>{if(error.length<256)error+=String(data);});
    proc.stdout.on("data",data=>{
      buffer+=String(data);
      const lines=buffer.split(/\r?\n/);buffer=lines.pop();
      for(const line of lines){
        if(line==="ready"){clearTimeout(timer);resolve();continue;}
        const [id,event,...args]=line.split(" "),job=cursorJob;
        if(job && job.id===id && !job.saving)handlePointer(job,event,args.map(Number),args[0]).catch(e=>endCursor(job,e.message));
      }
    });
  });
  return bridge.ready;
}
function sendOverlay(line){if(overlay && !overlay.proc.killed)overlay.proc.stdin.write(line+"\n");}
function markMap(map){
  timelineMap=map;
  mapBtn.textContent=map?"Terpetakan":"Kalibrasi";
  mapBtn.classList.toggle("mapped",!!map);
}
function endCursor(job,msg){
  if(cursorJob!==job)return;
  clearTimeout(job.timer);
  sendOverlay(job.id+" stop");
  if(job.card)job.card.classList.remove("guarded","checking");
  cursorJob=null;
  if(job.redraw)drawGrid(true);
  if(msg)setStatus(msg);
}
function newGesture(card){
  const job=cursorJob={id:require("crypto").randomBytes(12).toString("hex"),phase:card?"drag":"map",card,points:[]};
  job.timer=setTimeout(()=>{if(!job.saving)endCursor(job,"Waktu habis. Coba lagi.");},100000);
  return job;
}
mapBtn.addEventListener("click",async()=>{
  if(cursorJob || applying || activeJob)return;
  const job=newGesture(null);
  try{
    markMap(null);setStatus("Menyiapkan kalibrasi Timeline. Esc untuk batal.");
    await overlayReady();
    const ret=await cursorCall({action:"read"});
    if(cursorJob!==job)return;
    if(!ret.ok || !ret.count)throw Error(ret.error||"Tidak ada track video.");
    job.info=ret;
    sendOverlay("start "+job.id+" map "+ret.count);
  }catch(e){endCursor(job,e.message);}
});
function estimate(map,data,x,y){
  const [p,q]=map.points;
  if(x<p.x || x>q.x)return null;
  const v=map.edges.findIndex((edge,i)=>i>0 && y>edge && y<map.edges[i-1])-1;
  if(v<0 || !data.video[v])return null;
  const scale=(q.frame-p.frame)/(q.x-p.x);
  const frame=Math.round(p.frame+(x-p.x)*scale),end=frame+data.frames;
  const free=t=>!t.blocked && t.spans.every(([s,e])=>e<=frame || s>=end);
  const a=data.sound?data.audio.findIndex(free):0;
  const reason=data.video[v].blocked?"TERKUNCI":!free(data.video[v])?"BENTURAN VIDEO":a<0?"BENTURAN AUDIO":"";
  const px=f=>Math.round(p.x+(f-p.frame)/scale);
  const left=px(frame),top=map.edges[v+1];
  const sec=f=>(f*data.unit/254016000000).toFixed(3);
  return {frame,v,a,ok:!reason,paint:[left,top,Math.max(2,Math.min(q.x,px(end))-left),map.edges[v]-top,
    reason?0:1,"@serial",reason||"PAS", "V"+(v+1),sec(frame)+"s - "+sec(end)+"s","|",sec(data.frames)+"s",end>q.frame?">":""].join(" ")};
}
function showPointer(job,x,y){
  const pos=estimate(timelineMap,job.info,x,y);
  job.serial=(job.serial||0)+1;
  job.preview=pos;
  sendOverlay(job.id+" paint"+(pos?" "+pos.paint.replace("@serial",String(job.serial)):""));
}
async function handlePointer(job,event,args,reason){
  if(event==="cancel"){
    if(reason==="view")markMap(null);
    return endCursor(job,reason==="view"?"Tampilan berubah. Kalibrasi ulang.":reason==="ruler"?"Pilih dua titik ruler lebih jauh pada tinggi yang sama.":"Dibatalkan. Pastikan Premiere aktif.");
  }
  if(event==="ruler"){
    await new Promise(resolve=>setTimeout(resolve,180));
    if(cursorJob!==job)return;
    const r=await cursorCall({action:"read"});
    if(cursorJob!==job)return;
    if(!r.ok || r.key!==job.info.key || r.unit!==job.info.unit)throw Error("Sequence berubah.");
    job.points.push({x:args[0],frame:r.head});
    if(job.points.length===2 && r.head<=job.points[0].frame)throw Error("Waktu kedua harus lebih besar.");
    sendOverlay(job.id+(job.points.length===1?" next":" rows"));return;
  }
  if(event==="rows" && job.phase==="map"){
    if(job.points.length!==2 || args.length<2 || args.length>job.info.count+1)throw Error("Pemetaan gagal.");
    markMap({points:job.points,edges:args,key:job.info.key,unit:job.info.unit,count:job.info.count});
    return endCursor(job,"Terpetakan sampai V"+(args.length-1)+". Kalibrasi ulang setelah zoom, scroll, atau ubah tinggi track.");
  }
  if(job.phase!=="drag")return;
  if(event==="painted"){job.painted=args[0];return;}
  const [x,y]=args;
  if(event==="start" || event==="move"){

    if(event==="move")job.moved=true;
    job.last=[x,y];
    if(job.info)showPointer(job,x,y);
    return;
  }
  if(event!=="up")return;
  const pos=job.info && estimate(timelineMap,job.info,x,y),seen=job.preview;
  if(!job.moved && !job.preview)return endCursor(job,"");
  if(job.painted!==job.serial || !pos || !seen || !pos.ok || !seen.ok || pos.frame!==seen.frame || pos.v!==seen.v)
    return endCursor(job,pos && !pos.ok?"Benturan atau track terkunci. Drop dibatalkan.":"Drop dibatalkan.");
  job.saving=true;
  const res=await cursorCall({action:"drop",key:timelineMap.key,unit:timelineMap.unit,id:job.id,
    frame:pos.frame,v:pos.v,a:pos.a});
  if(!res.placed)throw Error(res.error||"Drop gagal.");
  changeUsage(job.preset,false);
  endCursor(job,"Terpasang di V"+res.video+" · frame "+res.frame);
}
async function pressCard(e,card,preset){
  if(e.button!==0 || e.detail>1 || e.target.closest("button") || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey)return;
  if(cursorJob || activeJob || applying || dragSession)return;
  if(!timelineMap || !overlay)return setStatus("Klik Kalibrasi untuk memetakan Timeline.");
  const job=newGesture(card);job.preset=preset;

  try{
    const meta=mogrtInfo(preset.assetPath).drop;
    if(!meta)throw Error("Metadata durasi atau audio tidak lengkap. Drag dibatalkan.");
    card.classList.add("checking");
    sendOverlay("start "+job.id+" drag");
    const res=await cursorCall({action:"arm",id:job.id,key:timelineMap.key,unit:timelineMap.unit,asset:preset.assetPath,...meta});
    if(cursorJob!==job)return;
    if(!res.ok || res.count!==timelineMap.count){markMap(null);throw Error(res.error||"Kalibrasi ulang Timeline.");}
    job.info=res;card.classList.remove("checking");card.classList.add("guarded");
    if(job.last)showPointer(job,...job.last);
    setStatus("Hijau dapat dipasang · merah batal · Esc untuk keluar.");
  } catch(e){endCursor(job,e.message);}
}
document.addEventListener("mouseup",e=>{
  if(cursorJob && !cursorJob.saving && cursorJob.phase==="drag" &&
    e.clientX>=0 && e.clientY>=0 && e.clientX<window.innerWidth && e.clientY<window.innerHeight)endCursor(cursorJob,"");
},true);
document.addEventListener("keydown",e=>{if(e.key==="Escape" && cursorJob && !cursorJob.saving)endCursor(cursorJob,"Dibatalkan.");});
if(window.addEventListener)window.addEventListener("unload",()=>sendOverlay("exit"));
