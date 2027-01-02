let cursorJob = null;
let applying = false;
async function applyPreset(preset) {
  if(cursorJob)return setStatus("Tunggu drag selesai.");
  if (applying) return setStatus("Pemasangan masih berlangsung.");
  applying = true;
  try {
    if (!fs.existsSync(preset.assetPath)) throw Error("File tidak tersedia. Impor ulang preset.");
    const mogrt = preset.type === "mogrt";
    const command = mogrt ? "nugrahaveApplyPreset" : "nugrahaveImportMedia";
    const body = mogrt ? {assetPath:preset.assetPath} : {path:preset.assetPath};
    if (mogrt) {
      const meta=mogrtInfo(preset.assetPath).drop;
      if(meta){body.duration=meta.duration;body.audio=meta.audio;}
      const plan = await evalHost(`nugrahaveApplyPreset('${escapeJsString(JSON.stringify({...body,preview:true}))}')`);
      if (!plan || !plan.ok) throw Error(plan && plan.error || "Track tidak tersedia.");
      body.token = plan.token;
    }
    const res = await evalHost(`${command}('${escapeJsString(JSON.stringify(body))}')`);
    if (!res || !res.ok) throw Error((res && res.error) || "Operasi gagal.");
    changeUsage(preset,false);
    setStatus(mogrt ? res.message : "Video diimpor ke bin Nugrahave Media.");
  } catch (e) {
    setStatus(e.message);
  } finally {
    applying = false;
  }
}


let dragSession=null;
function resetDrag() { dragSession = null; }

// Only video files use this path. MOGRT uses a duration marker.
function startDrag(e, preset) {
  if (!/^(mp4|mov)$/.test(preset.type) || cursorJob || applying ||
      !fs.existsSync(preset.assetPath) || !e.dataTransfer) return e.preventDefault();
  try {
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("com.adobe.cep.dnd.file.0", preset.assetPath);
    dragSession=preset;
    setStatus("Lepas video di area kosong Timeline.");
  } catch (err) { resetDrag(); e.preventDefault(); setStatus(err.message); }
}
function attachDrag(card,preset) {
  if(preset.type==="mogrt"){
    card.draggable=true;
    card.addEventListener("dragstart",e=>{
      if(e.target.closest("button"))return e.preventDefault();
      cursorStart(e,preset,card);
    });
    card.addEventListener("dragend",()=>{
      if(cursorJob && cursorJob.card===card && cursorJob.phase==="drag")return settleCursor(cursorJob,true);
    });
    return;
  }
  card.draggable=true;
  card.addEventListener("dragstart",e=>{
    if(e.target.closest("button")) return e.preventDefault();
    startDrag(e,preset);
  });
  card.addEventListener("dragend",()=>{
    if(dragSession) setStatus("Periksa hasil seret video di Premiere.");
    resetDrag();
  });
}
document.addEventListener("dragend",resetDrag);
