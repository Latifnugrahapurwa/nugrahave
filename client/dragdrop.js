// Seret-lepas bawaan Premiere menimpa klip di titik lepas, jadi harus diaktifkan sendiri
const dragToggleEl = document.getElementById("dragToggle");
try {
  dragToggleEl.checked = localStorage.getItem("dragEnabled") === "1";
} catch (_) {}
dragToggleEl.addEventListener("change", () => {
  try {
    localStorage.setItem("dragEnabled", dragToggleEl.checked ? "1" : "0");
  } catch (_) {}
  renderSidebarAndGrid();
  setStatus(dragToggleEl.checked
    ? "Seret aktif. Lepas hanya di area Timeline yang kosong."
    : "Seret nonaktif. Klik dua kali atau + Add untuk memasang di playhead.");
});

// Gambar penanda bernama unik; Premiere menjatuhkannya tepat di posisi kursor
function createMarker(preset) {
  const marker = `__nugrahave_drop_${Date.now()}`;
  const file = path.join(dataDir, "drop", `${marker}.png`);
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1c5fa8";
  ctx.fillRect(0, 0, 640, 360);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 32px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(preset.name, 320, 190);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(canvas.toDataURL("image/png").split(",")[1], "base64"));
  return { marker, file };
}

async function replaceMarker(preset, marker) {
  const payload = escapeJsString(JSON.stringify({
    marker,
    assetPath: preset.assetPath,
    duration: mogrtInfo(preset.assetPath).duration
  }));
  let res = null;
  // Premiere butuh sesaat untuk menaruh penanda di timeline
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 250));
    res = await evalHost(`nugrahaveReplaceMarker('${payload}')`);
    if (!res || !res.notFound) break;
  }
  if (res && res.notFound) {
    return setStatus("Penanda tidak ditemukan di Timeline. Jika ada klip __nugrahave_drop, tekan Ctrl+Z.");
  }
  setStatus(res && res.ok ? res.message : `Error: ${(res && res.error) || "Gagal memasang."}`);
}

function makeDraggable(el, preset) {
  const isMogrt = preset.type === "mogrt";
  let marker = "";
  el.draggable = dragToggleEl.checked;
  el.addEventListener("dragstart", (e) => {
    if (busy || !fs.existsSync(preset.assetPath)) {
      e.preventDefault();
      return;
    }
    closeMenu();
    let file = preset.assetPath;
    if (isMogrt) {
      try {
        ({ marker, file } = createMarker(preset));
      } catch (err) {
        e.preventDefault();
        setStatus(`Gagal menyiapkan seret: ${err.message}`);
        return;
      }
      csInterface.evalScript("nugrahaveSnapshot()", () => {});
    }
    // Label kecil di samping kursor, agar track tujuan tidak tertutup kartu
    const tag = document.createElement("div");
    tag.className = "drag-tag";
    tag.textContent = preset.name;
    document.body.appendChild(tag);
    e.dataTransfer.setDragImage(tag, -12, -4);
    setTimeout(() => tag.remove(), 0);
    e.dataTransfer.setData("com.adobe.cep.dnd.file.0", file);
    e.dataTransfer.effectAllowed = "copy";
    setStatus(`Lepas ${preset.name} di Timeline...`);
  });
  el.addEventListener("dragend", (e) => {
    if (isMogrt) replaceMarker(preset, marker);
    else if (e.dataTransfer.dropEffect === "none") setStatus("Seret dibatalkan.");
    else setStatus(`${preset.name} dijatuhkan ke Premiere.`);
  });
}

async function applyPreset(preset) {
  if (busy) return;
  setStatus(`Menerapkan ${preset.name}...`);
  const duration = preset.type === "mogrt" ? mogrtInfo(preset.assetPath).duration : 0;
  const payload = escapeJsString(JSON.stringify({ assetPath: preset.assetPath, duration }));
  const res = await evalHost(`nugrahaveApplyPreset('${payload}')`);
  setStatus(res && res.ok ? res.message : `Error: ${(res && res.error) || "Gagal memasang preset."}`);
}
