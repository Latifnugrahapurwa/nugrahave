let cursorJob = null;
let applying = false;
async function applyPreset(preset) {
  if (cursorJob && cursorJob.done && cursorJob.phase!=="drag") {
    const previous=cursorJob;
    cancelPress(previous);
    await previous.done;
  }
  if (applying) return;
  applying = true;
  try {
    if (!fs.existsSync(preset.assetPath)) throw Error("File tidak tersedia. Impor ulang preset.");
    const mogrt = preset.type === "mogrt";
    const command = mogrt ? "nugrahaveApplyPreset" : "nugrahaveImportMedia";
    const body = mogrt ? {assetPath:preset.assetPath} : {path:preset.assetPath};
    if (mogrt) {
      const plan = await evalHost(`nugrahaveApplyPreset('${escapeJsString(JSON.stringify({...body,preview:true}))}')`);
      if (!plan || !plan.ok) throw Error(plan && plan.error || "Track tidak tersedia.");
      if (studio.confirm && !window.confirm(preset.name + " · " + plan.time.toFixed(2) + " detik · V" + plan.video + " / A" + plan.audio + " · Pasang?")) return;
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

// Only the protected cursor path may publish a native MOGRT locator.

const nativeToggle = document.getElementById("nativeVideo");
let dragSession = null;
nativeToggle.checked = false;
nativeToggle.addEventListener("change", () => {
  if (nativeToggle.checked && !window.confirm("Seret MP4/MOV langsung ke Premiere untuk sesi ini? Premiere dapat menimpa video dan audio di titik lepas. Gunakan area kosong pada sequence uji.")) nativeToggle.checked = false;
  drawGrid(true);
});
function resetDrag() { dragSession = null; }

// Only video files use this path. A MOGRT requires verified locks and the CEP locator.
function startDrag(e, preset) {
  if (!/^(mp4|mov)$/.test(preset.type) || !nativeToggle.checked || applying ||
      !fs.existsSync(preset.assetPath) || !e.dataTransfer) return e.preventDefault();
  try {
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("com.adobe.cep.dnd.file.0", preset.assetPath);
    dragSession=preset;
    setStatus("Lepas video di area kosong Timeline.");
  } catch (err) { resetDrag(); e.preventDefault(); setStatus(err.message); }
}
function attachDrag(card,preset) {
  card.draggable = preset.type === "mogrt" || nativeToggle.checked;
  if (preset.type==="mogrt") {
    card.addEventListener("mousedown",e=>pressCard(e,card,preset));
    card.addEventListener("mouseenter",()=>{
      if (!cursorJob && !activeJob) try { cursorImage(); } catch (_) {}
    },{once:true});
  }
  card.addEventListener("dragstart",e=>{
    if (e.target.closest && e.target.closest("button")) return e.preventDefault();
    if (preset.type==="mogrt") {
      return cursorStart(e,preset,card);
    }
    startDrag(e,preset);
  });
  card.addEventListener("dragend",()=>{
    if (cursorJob && cursorJob.card===card && cursorJob.phase==="drag") settleCursor(cursorJob,true);
    if (dragSession && dragSession.type !== "mogrt") setStatus("Periksa hasil seret video di Premiere.");
    resetDrag();
  });
}
// Dropping back inside Browse always cancels; it must never call Add.
function cancelPanelDrop(e) {
  e.preventDefault();
  resetDrag();
  if (cursorJob && cursorJob.phase==="drag") return settleCursor(cursorJob,false);
}
document.addEventListener("dragend",resetDrag);
document.addEventListener("drop",cancelPanelDrop);
