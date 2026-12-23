// Seret-lepas bawaan Premiere menimpa klip di titik lepas, jadi harus diaktifkan sendiri
const dragToggleEl = document.getElementById("dragToggle");
try {
  dragToggleEl.checked = localStorage.getItem("dragEnabled") !== "0";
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

// AVI Motion JPEG sederhana: satu frame diulang sepanjang durasi preset
function buildAvi(jpeg, frames, fps, width, height) {
  const u32 = (...values) => {
    const b = Buffer.alloc(values.length * 4);
    values.forEach((v, i) => b.writeUInt32LE(v >>> 0, i * 4));
    return b;
  };
  const tag = (t) => Buffer.from(t, "ascii");
  const chunk = (id, data) => Buffer.concat([tag(id), u32(data.length), data, Buffer.alloc(data.length % 2)]);
  const list = (type, parts) => chunk("LIST", Buffer.concat([tag(type), ...parts]));
  const size = jpeg.length;
  const avih = u32(Math.round(1e6 / fps), size * fps, 0, 0x10, frames, 0, 1, size, width, height, 0, 0, 0, 0);
  const strh = Buffer.concat([tag("vidsMJPG"), u32(0, 0, 0, 1, fps, 0, frames, size, 0xffffffff, 0, 0),
    Buffer.from(new Uint16Array([width, height]).buffer)]);
  const strf = Buffer.concat([u32(40, width, height, 0x00180001), tag("MJPG"), u32(width * height * 3, 0, 0, 0, 0)]);
  const frame = chunk("00dc", jpeg);
  const index = [];
  for (let i = 0; i < frames; i++) index.push(tag("00dc"), u32(0x10, 4 + i * frame.length, size));
  const body = Buffer.concat([
    tag("AVI "),
    list("hdrl", [chunk("avih", avih), list("strl", [chunk("strh", strh), chunk("strf", strf)])]),
    list("movi", new Array(frames).fill(frame)),
    chunk("idx1", Buffer.concat(index))
  ]);
  return Buffer.concat([tag("RIFF"), u32(body.length), body]);
}

// Penanda video sepanjang durasi preset, disimpan di cache dan dipakai ulang
function createMarker(preset) {
  const marker = `__nugrahave_drop_${safeName(preset.id)}_${fileKey(preset.assetPath)}`;
  const file = path.join(dataDir, "cache", "markers", `${marker}.avi`);
  if (!fs.existsSync(file)) {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#1c5fa8";
    ctx.fillRect(0, 0, 320, 180);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 18px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(preset.name, 160, 96);
    const jpeg = Buffer.from(canvas.toDataURL("image/jpeg", 0.7).split(",")[1], "base64");
    const frames = Math.max(1, Math.round((mogrtInfo(preset.assetPath).duration || 5) * 25));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buildAvi(jpeg, frames, 25, 320, 180));
  }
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
