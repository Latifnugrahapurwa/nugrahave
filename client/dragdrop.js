let applying = false;
async function applyPreset(preset, forceConfirm = false) {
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
      if ((forceConfirm || studio.confirm) && !window.confirm(preset.name + " · " + plan.time.toFixed(2) + " detik · V" + plan.video + " / A" + plan.audio + " · Pasang?")) return;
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
const dropZone = document.getElementById("timelineDrop");
const nativeToggle = document.getElementById("nativeVideo");
let dragSession = null;
nativeToggle.checked = false;
nativeToggle.addEventListener("change", () => {
  if (nativeToggle.checked && !window.confirm("Seret MP4/MOV langsung ke Premiere untuk sesi ini? Premiere dapat menimpa video dan audio di titik lepas. Gunakan area kosong pada sequence uji.")) nativeToggle.checked = false;
  drawGrid(true);
});
function resetDrag() {
  dragSession = null;
  dropZone.classList.remove("ready");
  dropZone.textContent = "Seret MOGRT ke sini · Playhead";
}
function startDrag(e, preset) {
  resetDrag();
  const graphic = preset.type === "mogrt";
  const video = /^(mp4|mov)$/.test(preset.type) && nativeToggle.checked;
  if ((!graphic && !video) || applying || !fs.existsSync(preset.assetPath) || !e.dataTransfer) {
    e.preventDefault();
    return;
  }
  try {
    e.dataTransfer.effectAllowed = "copy";
    if (graphic) {
      e.dataTransfer.setData("application/x-nugrahave-id", String(preset.id));
      dropZone.classList.add("ready");
      dropZone.textContent = "Lepas di sini · " + preset.name;
    } else {
      e.dataTransfer.setData("com.adobe.cep.dnd.file.0", preset.assetPath);
      setStatus("Seret video · pilih area kosong di Timeline.");
    }
    dragSession = preset;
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
      // Keep internal Playhead drops available when no native lane is available.
      if (!cursorJob && !applying && !activeJob && !modifier(e)) return startDrag(e,preset);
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
dropZone.addEventListener("dragover",e=>{
  if (!dragSession || dragSession.type !== "mogrt") return;
  e.preventDefault();
  e.dataTransfer.dropEffect="copy";
});
async function dropGraphic(e) {
  e.preventDefault();
  const preset=dragSession;
  resetDrag();
  const job=cursorJob;
  if (job && job.phase==="drag" && job.preset===preset) {
    await settleCursor(job,false);
    if (!cursorJob && allPresets.includes(preset)) return applyPreset(preset,true);
    return;
  }
  if (!preset || preset.type!=="mogrt" || !allPresets.includes(preset) ||
      !e.dataTransfer || e.dataTransfer.getData("application/x-nugrahave-id")!==String(preset.id)) return;
  return applyPreset(preset,true);
}
dropZone.addEventListener("drop",dropGraphic);
document.addEventListener("dragend",resetDrag);
document.addEventListener("drop",e=>{
  e.preventDefault();
  if (cursorJob && cursorJob.phase==="drag") settleCursor(cursorJob,false);
  resetDrag();
});
