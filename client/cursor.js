let bridgeState=null;
function cursorCall(body) {
  return evalHost(`nugrahaveCursor('${escapeJsString(JSON.stringify(body))}')`);
}
function previewReady(){
  if(process.platform!=="win32") throw Error("Preview Timeline tersedia di Windows.");
  if(bridgeState)return bridgeState.ready;
  const file=path.join(extRoot,"client","NativePreview.cs");
  const ps=path.join(process.env.SystemRoot||"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
  const proc=require("child_process").spawn(ps,["-NoProfile","-NonInteractive","-STA","-Command",
    "$ErrorActionPreference='Stop'; Add-Type -Path $env:NV_NATIVE_PREVIEW -ReferencedAssemblies System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll; [NativePreview]::Run()"],
    {windowsHide:true,env:{...process.env,NV_NATIVE_PREVIEW:file}});
  const bridge=bridgeState={proc};
  bridge.ready=new Promise((resolve,reject)=>{
    let buffer="",error="";
    const timer=setTimeout(()=>proc.kill(),15000);
    function fail(){
      clearTimeout(timer);
      if(bridgeState!==bridge)return;
      bridgeState=null;
      const msg="Preview berhenti. "+error.slice(0,120);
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
function sendPreview(line){if(bridgeState && !bridgeState.proc.killed)bridgeState.proc.stdin.write(line+"\n");}
function endCursor(job,msg){
  if(cursorJob!==job)return;
  clearTimeout(job.timer);
  if(job.dragged)job.card.suppressAddUntil=Date.now()+500;
  sendPreview(job.id+" stop");
  if(job.card)job.card.classList.remove("guarded","checking");
  cursorJob=null;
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
  const a=data.sound?data.audio.findIndex(free):0;
  const reason=data.video[v].blocked?"TERKUNCI":!free(data.video[v])?"BENTURAN VIDEO":a<0?"BENTURAN AUDIO":"";

  return {frame,v,a,ok:!reason,reason};
}
async function handlePointer(job,event,args){
  if(event==="dragging"){job.dragged=true;return;}
  if(event==="error")return endCursor(job,"Preview native gagal dimulai.");
  if(event==="end")return endCursor(job,job.dragged?"Drop dibatalkan.":"Siap.");
  if(event!=="screen")return;
  job.saving=true;
  const [x,y,w,h,ox,oy,dpi]=args.slice(0,7).map(Number);
  const map=detectTimeline(Buffer.from(args[7],"base64"),w,h,ox,oy,job.info,dpi);
  if(!map)throw Error("Posisi tidak terbaca. Pastikan playhead, ruler dan seluruh track video terlihat.");
  const hit=estimate(map,job.info,x,y);
  if(!hit || !hit.ok)throw Error((hit?hit.reason:"Di luar track video")+" · Drop dibatalkan.");
  const res=await cursorCall({action:"drop",key:map.key,unit:map.unit,id:job.id,frame:hit.frame,v:hit.v,a:hit.a});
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
    if(!meta)throw Error("Metadata durasi atau audio tidak lengkap.");
    card.classList.add("checking");
    const [,res]=await Promise.all([previewReady(),cursorCall({action:"arm",id:job.id,asset:preset.assetPath,...meta})]);
    if(job!==cursorJob)return;
    if(!res.ok||!res.count)throw Error(res.error||"Aktifkan Timeline.");
    const file=movieFor(meta.duration);
    job.info=res;
    card.classList.remove("checking");card.classList.add("guarded");
    sendPreview(job.id+" start "+Buffer.from(file,"utf8").toString("base64"));
    setStatus(meta.duration.toFixed(3)+" s · Seret ke celah track video · Esc batal");
  }catch(e){endCursor(job,e.message);}
}
document.addEventListener("mouseup",e=>{
  if(cursorJob && !cursorJob.saving && !cursorJob.dragged && e.clientX>=0 && e.clientY>=0 &&
     e.clientX<window.innerWidth && e.clientY<window.innerHeight)endCursor(cursorJob,"");
},true);
document.addEventListener("keydown",e=>{if(e.key==="Escape" && cursorJob && !cursorJob.saving)endCursor(cursorJob,"Dibatalkan.");});
if(window.addEventListener)window.addEventListener("unload",()=>sendPreview("exit"));
