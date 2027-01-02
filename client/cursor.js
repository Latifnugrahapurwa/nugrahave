// CEP must receive the file synchronously during dragstart.
function cursorCall(body) {
  return evalHost(`nugrahaveCursor('${escapeJsString(JSON.stringify(body))}')`);
}
function cursorStart(e,preset,card) {
  if (cursorJob || applying || activeJob || dragSession || !e.dataTransfer ||
      !allPresets.includes(preset)) {
    e.preventDefault();
    return setStatus("Tunggu operasi sebelumnya selesai.");
  }
  try {
    if (!fs.existsSync(preset.assetPath)) throw Error("MOGRT tidak ditemukan.");
    const meta=mogrtInfo(preset.assetPath).drop;
    if (!meta) throw Error("Durasi atau audio MOGRT tidak terbaca.");
    const id=require("crypto").randomBytes(12).toString("hex");
    const file=movieFor(meta.duration,id);
    const dt=e.dataTransfer;
    dt.effectAllowed="copy";
    dt.setData("com.adobe.cep.dnd.file.0",file);
    if (dt.setDragImage) dt.setDragImage(document.getElementById("dragGhost"),0,0);
    cursorJob={phase:"drag",card,preset,request:{action:"finish",id,file,
      asset:preset.assetPath,sound:meta.audio,duration:meta.duration}};
    dragSession=preset;
    card.suppressAddUntil=Date.now()+1000;
    setStatus(meta.duration.toFixed(3)+" s · Lepas di Timeline · Bisa menimpa klip");
  } catch(err) {
    e.preventDefault();
    cursorJob=null;
    resetDrag();
    setStatus(err.message);
  }
}
async function settleCursor(job,finish) {
  if (!job || job!==cursorJob || job.phase!=="drag") return;
  job.phase="settling";
  try {
    if (!finish) return setStatus("Drag dibatalkan.");
    // Premiere can deliver dragend before the new track item is visible.
    for (let i=0;i<16;i++) {
      const res=await cursorCall(job.request);
      if (res && res.waiting) {
        if(i<15) await new Promise(resolve=>setTimeout(resolve,150));
        continue;
      }
      if (!res || !res.placed) throw Error(res && res.error || "Periksa hasil drop di Timeline.");
      changeUsage(job.preset,false);
      return setStatus("MOGRT · V"+res.video+" · "+Number(res.seconds).toFixed(3)+" detik");
    }
    setStatus("Drop dibatalkan atau penanda belum terbaca. Periksa Timeline.");
  } catch(e) { setStatus(e.message); }
  finally {
    cursorJob=null;
    resetDrag();
    if (job.redraw) drawGrid(true);
  }
}
document.addEventListener("dragend",()=>settleCursor(cursorJob,true));
document.addEventListener("drop",e=>{
  e.preventDefault();
  settleCursor(cursorJob,false);
});
