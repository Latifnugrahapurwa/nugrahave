// CEP dragstart must set the file synchronously. Start host validation on
// primary press and never export native media while the reply is pending.
const cursorUI = {
  box: document.getElementById("cursorBox"),
  note: document.getElementById("cursorNote"), stop: document.getElementById("cursorStop")
};
function cursorCall(body) {
  return evalHost(`nugrahaveCursor('${escapeJsString(JSON.stringify(body))}')`);
}
function cursorView(note) {
  if (cursorJob.phase==="recover") {
    cursorUI.box.hidden=false;
    cursorUI.note.textContent=note;
    cursorUI.stop.textContent="Pulihkan kunci";
    cursorUI.stop.disabled=false;
  } else {
    cursorUI.box.hidden=true;
    setStatus(note);
  }
}
function releaseCard(job) {
  clearTimeout(job.timer);
  if (job.card) job.card.classList.remove("checking","guarded");
  if (job.resolve) job.resolve();
}
function cursorEnd(job,message) {
  if (job!==cursorJob) return;
  releaseCard(job);
  cursorUI.box.hidden=true;
  cursorJob=null;
  applying=false;
  resetDrag();
  if (job.quiet) setStatus(job.hint || "Siap");
  else if (message) setStatus(message);
  if (job.redraw) drawGrid(true);
}
function cursorRecovery(job,message) {
  if (cursorJob!==job) return;
  releaseCard(job);
  job.phase="recover";
  cursorView(message);
  setStatus(message);
}
function cursorImage() {
  const dest=path.join(dataDir,"cursor","NV_Cursor.png");
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    const canvas=document.createElement("canvas");
    canvas.width=320; canvas.height=180;
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#102638";ctx.fillRect(0,0,320,180);
    ctx.textAlign="center";ctx.fillStyle="#9ce5ff";ctx.font="bold 23px sans-serif";
    ctx.fillText("Nugrahave",160,85);
    ctx.font="14px sans-serif";ctx.fillText("TEMP · MOGRT",160,113);
    fs.writeFileSync(dest,Buffer.from(canvas.toDataURL("image/png").split(",")[1],"base64"),{flag:"wx"});
  }
  return dest;
}

function modifier(e) { return e.ctrlKey || e.shiftKey || e.metaKey || e.altKey; }
function pressCard(e,card,preset) {
  if (e.button!==0 || e.detail>1 || modifier(e) || e.target.closest("button")) return;
  return armCursor(preset,card,e.isTrusted);
}
async function armCursor(preset,card,waitForHold) {
  if (activeJob) return setStatus("Tunggu render selesai sebelum menyeret MOGRT.");
  if (cursorJob || applying || dragSession) return;
  if (!fs.existsSync(preset.assetPath)) return setStatus("MOGRT tidak ditemukan.");
  const job=cursorJob={phase:"arming",preset,card,until:Date.now()+5000,id:require("crypto").randomBytes(12).toString("hex")};
  job.done=new Promise(resolve=>{job.resolve=resolve;});
  applying=true;
  if (card) card.classList.add("checking");
  cursorView("Menyiapkan tab NV Drop…");
  try {
    // A quick click or double-click must not open a temporary sequence.
    if (card && waitForHold) {
      await new Promise(resolve=>setTimeout(resolve,120));
      if (job.cancelled) return cursorEnd(job,"");
    }
    job.file=cursorImage();
    job.opening=true;
    const res=await cursorCall({action:"arm",id:job.id,file:job.file,asset:preset.assetPath});
    job.opening=false;
    if (!res || res.recovery || res.raw!==undefined) return cursorRecovery(job,"Periksa kunci. "+(res && res.recovery || "Respons host tidak valid."));
    if (!res.ok) return cursorEnd(job,res.error);
    if (!res.lanes) return settleInvalidArm(job);
    job.phase="ready";
    if (job.cancelled || Date.now()>=job.until || (card && card.isConnected===false)) return settleCursor(job,false);
    job.lanes=res.lanes;
    if (card) {card.classList.remove("checking");card.classList.add("guarded");}
    cursorView("NV Drop · Seret ke celah di "+res.lanes);
    job.timer=setTimeout(()=>cancelPress(job),job.until-Date.now());
  } catch(e) {
    if (!job.file) cursorEnd(job,e.message);
    else cursorRecovery(job,e.message);
  }
}
function settleInvalidArm(job) {
  job.phase="ready";
  return settleCursor(job,false);
}
function cancelPress(job=cursorJob) {
  if (!job || job!==cursorJob || !["arming","ready"].includes(job.phase)) return;
  job.quiet=true;
  job.cancelled=true;
  if (job.phase==="ready") return settleCursor(job,false);
}
function cursorStart(e,preset,card) {
  const job=cursorJob;
  if (!job || job.cancelled || job.phase!=="ready" || Date.now()>=job.until ||
      job.preset!==preset || job.card!==card || (card && card.isConnected===false) ||
      !allPresets.includes(preset) || modifier(e) || !e.dataTransfer || !fs.existsSync(job.file)) {
    e.preventDefault();
    if (job && job.phase==="arming") job.hint="Tahan sebentar sampai bingkai biru, lalu seret ke Timeline.";
    cancelPress(job);
    return;
  }
  try {
    e.dataTransfer.effectAllowed="copy";
    e.dataTransfer.setData("com.adobe.cep.dnd.file.0",job.file);
    job.phase="drag";
    clearTimeout(job.timer);
    dragSession=preset;
    setStatus("Lepas di celah tab NV Drop. Esc untuk batal.");
  } catch(err) {
    e.preventDefault();
    cancelPress(job);
    setStatus(err.message);
  }
}
async function settleCursor(job,finish) {
  if (!job || job!==cursorJob || !["drag","ready","recover"].includes(job.phase)) return;
  clearTimeout(job.timer);job.phase="settling";
  cursorView(finish?"Memeriksa durasi dan benturan…":"Memulihkan kunci…");
  try {
    let res;
    for (let i=0;i<16;i++) {
      res=await cursorCall({action:finish?"finish":"cancel",id:job.id,last:i===15});
      if (!res || !res.waiting) break;
      await new Promise(resolve=>setTimeout(resolve,150));
    }
    if (!res || res.raw!==undefined || res.waiting) throw Error("Respons tidak lengkap.");
    if (res.placed && job.preset) changeUsage(job.preset,false);
    const message=res.placed ? "MOGRT · V"+res.video+" · "+Number(res.seconds).toFixed(3)+" detik" :
      res.error || "Drag dibatalkan.";
    if (res.recovery) return cursorRecovery(job,message+" Periksa kunci "+res.recovery);
    cursorEnd(job,message);
  } catch(e) { cursorRecovery(job,e.message+" Periksa kunci."); }
}
async function recoverCursor() {
  try {
    const state=await cursorCall({action:"status"});
    if (cursorJob || !state || !state.owner) return;
    applying=true;
    cursorJob={id:state.owner};
    cursorRecovery(cursorJob,"Sesi lama terdeteksi. Pulihkan kunci setelah drag berhenti.");
  } catch (_) {}
}

cursorUI.stop.addEventListener("click",()=>settleCursor(cursorJob,false));
document.addEventListener("mouseup",()=>cancelPress(),true);
document.addEventListener("visibilitychange",()=>{if(document.hidden)cancelPress();});
if (window.addEventListener) window.addEventListener("blur",()=>{
  // openSequence can briefly move keyboard focus away from the CEP panel.
  if (cursorJob && !cursorJob.opening) cancelPress();
});
document.addEventListener("keydown",e=>{if(e.key==="Escape")cancelPress();});
setTimeout(recoverCursor,0);
