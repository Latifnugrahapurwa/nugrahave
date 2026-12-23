// Ambil satu file dari dalam MOGRT (zip); null jika tidak ada atau rusak
function readZipEntry(file, name) {
  try {
    const buf = fs.readFileSync(file);
    const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
    let pos = buf.readUInt32LE(end + 16);
    for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
      const nameLen = buf.readUInt16LE(pos + 28);
      if (buf.toString("utf8", pos + 46, pos + 46 + nameLen) === name) {
        const local = buf.readUInt32LE(pos + 42);
        const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
        const data = buf.slice(start, start + buf.readUInt32LE(pos + 20));
        return buf.readUInt16LE(pos + 10) === 8 ? require("zlib").inflateRawSync(data) : data;
      }
      pos += 46 + nameLen + buf.readUInt16LE(pos + 30) + buf.readUInt16LE(pos + 32);
    }
  } catch (_) {}
  return null;
}

const infoCache = new Map();

// Durasi, teks contoh, dan thumbnail bawaan MOGRT
function mogrtInfo(file) {
  if (infoCache.has(file)) return infoCache.get(file);
  const info = { duration: 0, texts: [], thumb: "" };
  const definition = readZipEntry(file, "definition.json");
  if (definition) {
    try {
      const parsed = JSON.parse(definition.toString("utf8").replace(/^\uFEFF/, ""), (k, v) => {
        if (k === "duration" && v && v.scale) info.duration = Math.max(info.duration, v.value / v.scale);
        if (k === "textEditValue" && typeof v === "string" && v.trim()) info.texts.push(v.trim());
        return v;
      });
      const source = Object.values(parsed.sourceInfoLocalized || {})[0];
      const d = source && source.duration;
      if (d && d.scale) info.duration = d.value / d.scale;
    } catch (_) {}
  }
  const png = readZipEntry(file, "thumb.png");
  if (png) info.thumb = `data:image/png;base64,${png.toString("base64")}`;
  infoCache.set(file, info);
  return info;
}

const PREVIEW_EXT = [".gif", ".webm", ".png", ".jpg"];
const fileUrl = (p) => require("url").pathToFileURL(p).href;

// File pratinjau buatan sendiri: nama sama dengan preset, di folder yang sama
function sidecars(assetPath) {
  const base = assetPath.slice(0, -path.extname(assetPath).length);
  return PREVIEW_EXT.map((ext) => base + ext).filter((p) => fs.existsSync(p));
}

// Thumbnail polos (hitam/transparan) tidak berguna sebagai pratinjau
function isBlank(img) {
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 90;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 160, 90);
  ctx.drawImage(img, 0, 0, 160, 90);
  const px = ctx.getImageData(0, 0, 160, 90).data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < px.length; i += 4) {
    const lum = (px[i] + px[i + 1] + px[i + 2]) / 3;
    min = Math.min(min, lum);
    max = Math.max(max, lum);
  }
  return max - min < 12;
}

function buildPreview(box, card, preset) {
  const isMogrt = preset.type === "mogrt";
  const info = isMogrt ? mogrtInfo(preset.assetPath) : { texts: [], thumb: "" };
  const own = sidecars(preset.assetPath);
  const rendered = renderedPath(preset);
  if (fs.existsSync(rendered)) {
    spritePreview(box, card, rendered, info.duration);
    return;
  }
  const still = own.find((p) => /\.(png|jpg)$/i.test(p));
  const motion = own.find((p) => /\.(gif|webm)$/i.test(p)) || (isMogrt ? "" : preset.assetPath);

  const showText = () => {
    box.insertAdjacentHTML("afterbegin",
      `<span class="preview-text">${esc(info.texts.slice(0, 3).join("\n") || preset.name)}</span>`);
  };

  const src = still ? `${fileUrl(still)}?t=${fs.statSync(still).mtimeMs}` : info.thumb;
  if (src) {
    const img = document.createElement("img");
    img.className = "preview-still";
    img.onload = () => {
      if (!still && isBlank(img)) {
        img.remove();
        showText();
      }
    };
    img.src = src;
    box.appendChild(img);
  } else {
    showText();
  }

  if (!motion) return;
  let player = null;
  card.addEventListener("mouseenter", () => {
    const isGif = /\.gif$/i.test(motion);
    player = document.createElement(isGif ? "img" : "video");
    player.className = "preview-motion";
    if (!isGif) {
      player.muted = true;
      player.loop = true;
      player.autoplay = true;
      player.onerror = () => player && player.remove();
    }
    player.src = fileUrl(motion);
    box.insertBefore(player, box.querySelector(".add-overlay"));
  });
  card.addEventListener("mouseleave", () => {
    if (player) player.remove();
    player = null;
  });
}

const LABELS = ["", "#c00d0d", "#e8c30a", "#14a32a", "#1db8ac", "#1c84f5", "#9a3fe8", "#e0408c"];
const previewsDir = path.join(dataDir, "previews");
let labels = {};
let previewLocation = "library";
let focusFolder = "";
let busy = false;
let menuEl = null;

// Kunci cache: berubah jika file sumber diganti
const fileKey = (file) => {
  const stat = fs.statSync(file);
  return `${stat.size}-${Math.round(stat.mtimeMs)}`;
};

// "ok", "stale" (preset berubah), atau "none"
function previewState(preset) {
  const output = renderedPath(preset);
  if (!fs.existsSync(output)) return "none";
  try {
    return fs.readFileSync(`${output}.key`, "utf8") === fileKey(preset.assetPath) ? "ok" : "stale";
  } catch (_) {
    return "ok";
  }
}

const renderedPath = (p) => previewLocation === "beside"
  ? p.assetPath.slice(0, -path.extname(p.assetPath).length) + ".sprite.jpg"
  : path.join(previewsDir, `${safeName(p.id)}.sprite.jpg`);
const COLS = 6;
const FRAMES = 24;

const loadImage = (file) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error("Frame tidak bisa dibaca."));
  img.src = `${fileUrl(file)}?t=${Date.now()}`;
});

// Gabungkan frame PNG menjadi satu gambar kecil, lalu hapus PNG-nya
async function buildSprite(files, output) {
  const canvas = document.createElement("canvas");
  canvas.width = 320 * COLS;
  canvas.height = 180 * (FRAMES / COLS);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < files.length; i++) {
    const img = await loadImage(files[i]);
    ctx.drawImage(img, (i % COLS) * 320, Math.floor(i / COLS) * 180, 320, 180);
  }
  const jpg = canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
  fs.writeFileSync(output, Buffer.from(jpg, "base64"));
}

function spritePreview(box, card, file, duration) {
  const view = document.createElement("div");
  view.className = "preview-sprite";
  view.style.backgroundImage = `url("${fileUrl(file)}?t=${fs.statSync(file).mtimeMs}")`;
  const bar = document.createElement("div");
  bar.className = "preview-progress";
  const show = (i) => {
    view.style.backgroundPosition = `${(i % COLS) * 100 / (COLS - 1)}% ${Math.floor(i / COLS) * 100 / (FRAMES / COLS - 1)}%`;
    bar.style.width = `${((i + 1) / FRAMES) * 100}%`;
  };
  let timer = null;
  let frame = FRAMES / 2;
  const stop = () => { clearInterval(timer); timer = null; };
  const play = () => {
    stop();
    timer = setInterval(() => {
      if (!view.isConnected) return stop();
      frame = (frame + 1) % FRAMES;
      show(frame);
    }, ((duration || 4) * 1000) / FRAMES);
  };
  card.addEventListener("mouseenter", () => { frame = 0; show(0); play(); });
  card.addEventListener("mouseleave", () => { stop(); frame = FRAMES / 2; show(frame); });
  // Geser kursor di bagian bawah pratinjau untuk scrub manual
  box.addEventListener("mousemove", (e) => {
    const r = box.getBoundingClientRect();
    if (e.clientY < r.bottom - 18) {
      if (!timer) play();
      return;
    }
    stop();
    frame = Math.max(0, Math.min(FRAMES - 1, Math.floor(((e.clientX - r.left) / r.width) * FRAMES)));
    show(frame);
  });
  show(frame);
  box.appendChild(view);
  box.appendChild(bar);
}
