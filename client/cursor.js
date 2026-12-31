// Direct mode is armed explicitly: CEP cannot await evalScript in dragstart.
const cursorUI = {
  box: document.getElementById("cursorBox"), grip: document.getElementById("cursorGrip"),
  note: document.getElementById("cursorNote"), stop: document.getElementById("cursorStop")
};
let cursorJob = null;
function cursorCall(body) {
  return evalHost(`nugrahaveCursor('${escapeJsString(JSON.stringify(body))}')`);
}
function cursorView(note,ready=false) {
  cursorUI.box.hidden=false;
  cursorUI.note.textContent=note;
  cursorUI.grip.hidden=!ready;
  cursorUI.grip.draggable=ready;
  cursorUI.stop.disabled=!["ready","recover","drag"].includes(cursorJob.phase);
  cursorUI.stop.textContent=cursorJob.phase==="recover" ? "Pulihkan kunci" : "Batal";
}
function cursorEnd(job,message) {
  if (job!==cursorJob) return;
  clearTimeout(job.timer);
  cursorUI.grip.draggable=false;
  cursorUI.box.hidden=true;
  cursorJob=null;
  applying=false;
  setStatus(message);
}
function cursorRecovery(job,message) {
  if (cursorJob!==job) return;
  clearTimeout(job.timer);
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
async function armCursor(preset) {
  if (cursorJob || applying || dragSession || activeJob) return setStatus("Tunggu operasi lain selesai.");
  if (!fs.existsSync(preset.assetPath)) return setStatus("MOGRT tidak ditemukan.");
  if (!window.confirm("Drag Timeline · eksperimen\n\nGunakan salinan project. Mode ini mengunci sementara track video berisi di SEMUA sequence project dan audio berisi di sequence aktif. Kunci lama dipertahankan.\n\nSeret hanya ke track kosong yang ditampilkan, tanpa tombol modifier. Jangan ubah kunci, pindah sequence, atau tutup panel selama drag. NV_Cursor.png dapat tersisa di Project. Lanjutkan?")) return;
  const job=cursorJob={phase:"arming",preset,id:require("crypto").randomBytes(12).toString("hex")};
  applying=true;
  cursorView("Memeriksa track dan kunci…");
  try {
    job.file=cursorImage();
    const res=await cursorCall({action:"arm",id:job.id,file:job.file,asset:preset.assetPath});
    if (!res || res.recovery || res.raw!==undefined) return cursorRecovery(job,"Periksa kunci. "+(res && res.recovery || "Respons host tidak valid."));
    if (!res.ok) return cursorEnd(job,res.error);
    job.phase="ready";job.until=Date.now()+15000;
    cursorUI.grip.textContent="⠿  Seret "+preset.name+" → Timeline";
    cursorView(res.name+" · "+res.lanes+" · mulai dalam 15 detik. Jangan ubah kunci.",true);
    job.timer=setTimeout(()=>{if(cursorJob===job && job.phase==="ready") settleCursor(job,false);},15000);
  } catch(e) {
    if (!job.file) cursorEnd(job,e.message);
    else cursorRecovery(job,e.message);
  }
}
function cursorStart(e) {
  const job=cursorJob;
  if (!job || job.phase!=="ready" || Date.now()>=job.until ||
      e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || !e.dataTransfer) {
    e.preventDefault();
    if (job && job.phase==="ready") settleCursor(job,false);
    return;
  }
  try {
    e.dataTransfer.effectAllowed="copy";
    e.dataTransfer.setData("com.adobe.cep.dnd.file.0",job.file);
    job.phase="drag";
    clearTimeout(job.timer);
    cursorUI.note.textContent="Lepas di track tujuan kosong. Esc untuk batal.";
  } catch(e) {
    e.preventDefault();
    settleCursor(job,false);
  }
}
async function settleCursor(job,finish) {
  if (!job || job!==cursorJob || !["drag","ready","recover"].includes(job.phase)) return;
  clearTimeout(job.timer);job.phase="settling";
  cursorView(finish?"Membaca titik lepas…":"Memulihkan kunci…");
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
cursorUI.grip.addEventListener("dragstart",cursorStart);
cursorUI.grip.addEventListener("dragend",()=>{
  if (cursorJob && cursorJob.phase==="drag") settleCursor(cursorJob,true);
});
cursorUI.stop.addEventListener("click",()=>settleCursor(cursorJob,false));
document.addEventListener("keydown",e=>{
  if(e.key==="Escape" && cursorJob && cursorJob.phase==="ready") settleCursor(cursorJob,false);
});
setTimeout(recoverCursor,0);
