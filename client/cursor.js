// Windows overlay uses physical desktop pixels and the original sequence only.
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
      overlay=null;timelineMap=null;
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
        if(job && job.id===id && !job.saving)handlePointer(job,event,event==="screen"?args:args.map(Number),args[0]).catch(e=>endCursor(job,e.message));
      }
    });
  });
  return bridge.ready;
}
function sendOverlay(line){if(overlay && !overlay.proc.killed)overlay.proc.stdin.write(line+"\n");}
function endCursor(job,msg){
  if(cursorJob!==job)return;
  clearTimeout(job.timer);
  if(job.dragged)job.card.suppressAddUntil=Date.now()+500;
  sendOverlay(job.id+" stop");
  if(job.card)job.card.classList.remove("guarded","checking");
  timelineMap=null;cursorJob=null;
  if(job.redraw)drawGrid(true);
  if(msg)setStatus(msg);
}
function newGesture(card){
  const job=cursorJob={id:require("crypto").randomBytes(12).toString("hex"),phase:"drag",card};
  job.timer=setTimeout(()=>{if(!job.saving)endCursor(job,"Waktu habis. Coba lagi.");},100000);
  return job;
}
function estimate(map,data,x,y){
  const [p,q]=map.points;
  if(x<p.x || x>q.x)return null;
  const v=map.edges.findIndex((edge,i)=>i>0 && y>edge && y<map.edges[i-1])-1;
  if(v<0 || !data.video[v])return null;
  const scale=(q.frame-p.frame)/(q.x-p.x);
  let frame=Math.round(p.frame+(x-p.x)*scale),end=frame+data.frames;
  const free=t=>!t.blocked && t.spans.every(([s,e])=>e<=frame || s>=end);
  // Snap only from an already valid position. A collision stays a collision.
  const allowed=()=>free(data.video[v]) && (!data.sound || data.audio.some(free));
  if(allowed() && Number.isFinite(data.head)){
    const original=frame;
    const anchors=[data.head,0];
    for(const [start,stop] of data.video[v].spans)anchors.push(stop,start-data.frames);
    const near=anchors.filter(n=>n>=Math.max(0,p.frame) && n<=q.frame && Math.abs(n-original)<=scale*5)
      .sort((a,b)=>Math.abs(a-original)-Math.abs(b-original));
    for(const n of near){
      frame=n;end=n+data.frames;
      if(allowed())break;
      frame=original;end=frame+data.frames;
    }
  }
  const a=data.sound?data.audio.findIndex(free):0;
  const reason=data.video[v].blocked?"TERKUNCI":!free(data.video[v])?"BENTURAN VIDEO":a<0?"BENTURAN AUDIO":"";
  const px=f=>Math.round(p.x+(f-p.frame)/scale);
  const left=px(frame),top=map.edges[v+1];
  const sec=f=>(f*data.unit/254016000000).toFixed(3);
  return {frame,v,a,ok:!reason,paint:[left,top,Math.max(2,Math.min(Math.floor(q.x),px(end))-left),map.edges[v]-top,
    reason?0:1,"@serial",reason||"", "V"+(v+1),sec(data.frames)+"s"+(end>q.frame?">":"")].join(" ")};
}
function showPointer(job,x,y){
  const pos=estimate(timelineMap,job.info,x,y);
  if(pos && job.preview && pos.paint===job.preview.paint)return;
  job.serial=(job.serial||0)+1;
  job.preview=pos;
  if(pos){
    const seconds=f=>(f*job.info.unit/254016000000).toFixed(3);
    statusBarEl.textContent="V"+(pos.v+1)+" · "+seconds(pos.frame)+" – "+seconds(pos.frame+job.info.frames)+" s · "+seconds(job.info.frames)+" s"+(pos.ok?"":" · Drop dibatalkan");
  }else statusBarEl.textContent="Seret ke track video · Esc untuk batal";
  sendOverlay(job.id+" paint"+(pos?" "+pos.paint.replace("@serial",String(job.serial)):""));
}
async function handlePointer(job,event,args,reason){
  if(event==="cancel")return endCursor(job,reason==="view"?"Tampilan Timeline berubah. Drop dibatalkan.":"");
  if(event==="screen"){
    job.card.suppressAddUntil=Date.now()+800;job.dragged=true;
    const [w,h,x,y,dpi]=args.slice(0,5).map(Number);
    timelineMap=detectTimeline(Buffer.from(args[5],"base64"),w,h,x,y,job.info,dpi);
    if(!timelineMap)throw Error("Timeline tidak terbaca. Pastikan playhead, ruler waktu, dan V1 terlihat.");
    sendOverlay([job.id,"bounds",Math.max(x,timelineMap.headerX-12),timelineMap.top-Math.round(13*dpi/96),Math.ceil(timelineMap.points[1].x),timelineMap.edges[0]].join(" "));
    return;
  }
  if(job.phase!=="drag")return;
  if(event==="painted"){job.painted=args[0];return;}
  const [x,y]=args;
  if(event==="start" || event==="move"){

    if(event==="move")job.moved=true;
    job.last=[x,y];
    if(job.info && timelineMap)showPointer(job,x,y);
    return;
  }
  if(event!=="up")return;
  const pos=job.info && timelineMap && estimate(timelineMap,job.info,x,y),seen=job.preview;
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

  const job=newGesture(card);job.preset=preset;

  try{
    const meta=mogrtInfo(preset.assetPath).drop;
    if(!meta)throw Error("Metadata durasi atau audio tidak lengkap. Drag dibatalkan.");
    card.classList.add("checking");
    const [,res]=await Promise.all([overlayReady(),cursorCall({action:"arm",id:job.id,asset:preset.assetPath,...meta})]);
    if(cursorJob!==job)return;
    if(!res.ok || !res.count)throw Error(res.error||"Timeline tidak aktif.");
    sendOverlay("start "+job.id+" drag");
    job.info=res;card.classList.remove("checking");card.classList.add("guarded");

    setStatus("Ungu dapat dipasang · merah batal · Esc untuk keluar.");
  } catch(e){endCursor(job,e.message);}
}
document.addEventListener("mouseup",e=>{
  if(cursorJob && !cursorJob.saving && cursorJob.phase==="drag" &&
    e.clientX>=0 && e.clientY>=0 && e.clientX<window.innerWidth && e.clientY<window.innerHeight)endCursor(cursorJob,"");
},true);
document.addEventListener("keydown",e=>{if(e.key==="Escape" && cursorJob && !cursorJob.saving)endCursor(cursorJob,"Dibatalkan.");});
if(window.addEventListener)window.addEventListener("unload",()=>sendOverlay("exit"));
