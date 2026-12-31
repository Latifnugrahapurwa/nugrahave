const io = fs.promises;
let activeJob = "";
async function exclusiveJob(name, task) {
  if (activeJob) return setStatus(activeJob + " masih berjalan.");
  activeJob = name;
  try { await task(); }
  catch (e) { setStatus(name + " gagal. " + e.message); }
  finally { activeJob = ""; }
}

async function walkDirRecursive(dir, folder, list) {
  for (const entry of await io.readdir(dir, {withFileTypes:true})) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) await walkDirRecursive(file, folder + "/" + entry.name, list);
    else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ALLOWED_EXT.has(ext)) list.push({fullPath:file, fileName:entry.name, folderName:folder, ext});
    }
  }
}

async function equivalent(a, b) {
  try {
    if ((await io.stat(a)).size !== (await io.stat(b)).size) return false;
    const digest = async file => {
      const hash = require("crypto").createHash("sha256");
      for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
      return hash.digest("hex");
    };
    return (await digest(a)) === (await digest(b));
  } catch (e) { if (e.code === "ENOENT") return false; throw e; }
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// Semua path di manifest disimpan relatif terhadap dataDir, dengan pemisah "/"
const toRel = (full) => path.relative(dataDir, full).split(path.sep).join("/");
const toAbs = (rel) => (rel ? path.resolve(dataDir, rel) : "");

function sameFile(a, b) {
  try {
    const size = fs.statSync(a).size;
    if (size !== fs.statSync(b).size) return false;
    const x = Buffer.alloc(65536), y = Buffer.alloc(65536);
    let left, right;
    try {
      left = fs.openSync(a, "r");
      right = fs.openSync(b, "r");
      for (let i = 0; i < size; i += x.length) {
        const n = Math.min(x.length, size - i);
        if (fs.readSync(left,x,0,n,i) !== n || fs.readSync(right,y,0,n,i) !== n ||
            !x.slice(0,n).equals(y.slice(0,n))) return false;
      }
      return true;
    } finally {
      if (left !== undefined) fs.closeSync(left);
      if (right !== undefined) fs.closeSync(right);
    }
  } catch (_) {
    return false;
  }
}

// Salin tanpa menimpa file lain yang isinya berbeda
function copyUnique(src, destDir, fileName) {
  fs.mkdirSync(destDir, { recursive: true });
  const ext = path.extname(fileName);
  const base = path.basename(fileName, ext);
  let dest = path.join(destDir, fileName);
  for (let n = 2; fs.existsSync(dest); n++) {
    if (sameFile(src, dest)) return dest;
    dest = path.join(destDir, `${base} (${n})${ext}`);
  }
  fs.copyFileSync(src, dest);
  return dest;
}

function normalizedFolder(value){
  return String(value||"User").replace(/\\/g,"/").split("/").filter(s=>s && s!=="." && s!=="..").join("/")||"User";
}
function readUserData() {
  if (!fs.existsSync(userManifestPath)) return { presets: [], removed: [], labels: {} };
  // Manifest rusak: lempar error, jangan sampai tertimpa daftar kosong
  const data = JSON.parse(fs.readFileSync(userManifestPath, "utf8").replace(/^\uFEFF/,""));
  if(!Array.isArray(data.presets) || data.presets.some(p=>!p || typeof p!=="object"))
    throw Error("Format manifest tidak valid. File asli dipertahankan.");
  for(const p of data.presets) p.folder=normalizedFolder(p.folder || p.category);
  if(!Array.isArray(data.removed))data.removed=[];
  if(!data.labels || typeof data.labels!=="object" || Array.isArray(data.labels))data.labels={};
  return data;
}

// Pindahkan preset dari folder ekstensi (format lama, path absolut) ke dataDir
function migrateLegacy() {
  const legacy = readJsonSafe(path.join(legacyDir, "manifest.json"), { presets: [] }).presets || [];
  const data = readUserData();
  const known = new Set([...data.presets.map((p) => p.id), ...data.removed]);
  let changed = false;

  const locate = (stored) => {
    if (!stored) return "";
    const parts = String(stored).replace(/\\/g, "/").split("presets/user/");
    const local = parts.length > 1 ? path.join(legacyDir, parts.pop()) : "";
    if (local && fs.existsSync(local)) return local;
    return fs.existsSync(stored) ? stored : "";
  };

  legacy.forEach((p) => {
    if (known.has(p.id)) return;
    const src = locate(p.assetPath);
    if (!src || !ALLOWED_EXT.has(path.extname(src).toLowerCase())) return;
    const folder = String(p.folder || p.category || "User");
    const dest = copyUnique(src, path.join(userAssetsDir, safeName(folder)), path.basename(src));
    data.presets.push({ ...p, assetPath: toRel(dest), previewPath: p.previewPath ? toRel(dest) : "" });
    changed = true;
  });

  if (changed) writeJsonSafe(userManifestPath, data);
}

function safeName(name) {
  const clean = String(name).replace(/[<>:"/\\|?*]/g, "_");
  return /^\.*$/.test(clean) ? "_" : clean;
}

function loadPresets() {
  try {
    migrateLegacy();
    const builtIn = (readJsonSafe(builtInManifestPath, { presets: [] }).presets || []).map(p=>({
      ...p,assetPath:p.assetPath ? path.resolve(extRoot,p.assetPath) : ""
    }));
    const data = readUserData();
    labels = data.labels;
    previewLocation = data.previewLocation || "library";
    const user = data.presets.map((p) => ({
      ...p,
      assetPath: toAbs(p.assetPath),
      previewPath: toAbs(p.previewPath)
    }));
    allPresets = [...builtIn, ...user]
      .filter((p) => p.assetPath && ALLOWED_EXT.has(path.extname(p.assetPath).toLowerCase()))
      .map((p) => ({ ...p, name:String(p.name||path.basename(p.assetPath)),type:path.extname(p.assetPath).slice(1).toLowerCase(),folder: normalizedFolder(p.folder || p.category) }));
    if(selectedFolder!=="ALL" && !allPresets.some(p=>inside(p,selectedFolder)))selectedFolder="ALL";
    if(focusFolder && !allPresets.some(p=>inside(p,focusFolder)))focusFolder="";
  } catch (e) {
    setStatus(`Gagal memuat preset: ${e.message}`);
  }
  renderSidebarAndGrid();
}

function updateData(change) {
  if (activeJob) throw Error(activeJob + " masih berjalan.");
  const data = readUserData();
  change(data);
  writeJsonSafe(userManifestPath, data);
  loadPresets();
}

function closeMenu() {
  if (menuEl) menuEl.remove();
  menuEl = null;
}

function showInExplorer(dir) {
  fs.mkdirSync(dir, { recursive: true });
  execFile(process.platform === "darwin" ? "open" : "explorer", [dir]);
}

function cleanupOwned(gone, kept) {
  const keep = new Set(), pending = new Set();
  const lower = f => path.resolve(f).toLowerCase();
  const collect = (p, set) => {
    const asset = toAbs(p.assetPath);
    if (!asset) return;
    const base = asset.slice(0, -path.extname(asset).length);
    const sprites = [base + ".sprite.jpg", path.join(previewsDir, safeName(p.id) + ".sprite.jpg")];
    const add = f => set.add(set === keep ? lower(f) : f);
    // Video imports can still be referenced by Premiere projects.
    if (p.type === "mogrt" || set === keep) add(asset);
    PREVIEW_EXT.forEach(ext => add(base + ext));
    sprites.forEach(f => { add(f); add(f + ".key"); });
  };
  kept.forEach(p => collect(p, keep));
  gone.forEach(p => { collect(p, pending); infoCache.delete(toAbs(p.assetPath)); });
  const markers = path.join(dataDir, "cache", "markers");
  if (fs.existsSync(markers)) for (const name of fs.readdirSync(markers)) {
    if (gone.some(p => name.startsWith("__nugrahave_drop_" + safeName(p.id) + "_")) &&
        /_[0-9]+-[0-9]+[.]avi$/.test(name)) pending.add(path.join(markers,name));
  }
  let failed = 0;
  for (const file of pending) {
    if (keep.has(lower(file)) || !fs.existsSync(file)) continue;
    try {
      const real = fs.realpathSync(file);
      if (![userAssetsDir, previewsDir, markers].some(root => file.startsWith(root + path.sep) &&
          real.startsWith(path.resolve(root) + path.sep))) continue;
      fs.unlinkSync(file);
    } catch (_) { failed++; }
  }
  return failed;
}

function removeFolder(folder) {
  if (applying || dragSession) return setStatus("Tunggu pemasangan selesai.");
  if (activeJob) return setStatus(activeJob + " masih berjalan.");
  if (!window.confirm("Hapus " + folder + " dari library beserta salinan MOGRT dan preview? Salinan video tetap disimpan untuk project Premiere.")) return;
  const data = readUserData();
  const belongs = p => inside({folder:p.folder || p.category || "User"}, folder);
  const gone = data.presets.filter(belongs);
  data.presets = data.presets.filter(p => !belongs(p));
  gone.forEach(p => data.removed.push(p.id));
  Object.keys(data.labels).forEach(f => { if (inside({folder:f},folder)) delete data.labels[f]; });
  writeJsonSafe(userManifestPath, data);
  selectedFolder = "ALL";
  focusFolder = "";
  forgetPresets(gone);
  try {
    const failed = cleanupOwned(gone, data.presets);
    setStatus(failed ? failed + " file gagal dibersihkan." : "Folder dihapus dari library.");
  } finally { loadPresets(); }
}

function renderPreviews(folder, onlyMissing) {
  return renderInBackground(allPresets.filter(p => p.type === "mogrt" &&
    (folder === "ALL" || inside(p, folder)) && (!onlyMissing || previewState(p) !== "ok")));
}

function openMenu(folder, x, y) {
  closeMenu();
  menuEl = document.createElement("div");
  menuEl.className = "ctx-menu";
  menuEl.addEventListener("click", (e) => e.stopPropagation());
  const item = (text, action) => {
    const btn = document.createElement("button");
    btn.textContent = text;
    btn.addEventListener("click", () => {
      closeMenu();
      try { action(); } catch (e) { setStatus(`Error: ${e.message}`); }
    });
    menuEl.appendChild(btn);
  };
  const first = allPresets.find((p) => inside(p, folder));
  const setLocation = (value) => updateData((d) => { d.previewLocation = value; });
  const mark = (value) => (previewLocation === value ? "✓ " : "\u2003");

  item("Show in Explorer", () => showInExplorer(fs.existsSync(folderDir(folder)) ? folderDir(folder) : path.dirname(first.assetPath)));
  item("Reload", () => { infoCache.clear(); loadPresets(); setStatus("Dimuat ulang."); });
  item("Remove from User Library", () => removeFolder(folder));
  item("Previews Location ▸", () => {
    openMenu(folder, x, y);
    menuEl.innerHTML = "";
    item(`${mark("library")}Folder Nugrahave`, () => setLocation("library"));
    item(`${mark("beside")}Di samping file preset`, () => setLocation("beside"));
    item("Buka folder pratinjau", () => showInExplorer(previewLocation === "beside" ? path.dirname(first.assetPath) : previewsDir));
  });
  item("Render Missing Previews", () => renderPreviews(folder, true));
  item("Re-render All Previews", () => renderPreviews(folder, false));
  item(focusFolder ? "Unfocus Folder" : "Focus Folder", () => {
    focusFolder = focusFolder ? "" : folder;
    selectedFolder = folder;
    renderSidebarAndGrid();
  });

  const row = document.createElement("div");
  row.className = "label-row";
  LABELS.forEach((color) => {
    const dot = document.createElement("button");
    dot.className = "label-dot" + ((labels[folder] || "") === color ? " active" : "");
    dot.style.background = color || "transparent";
    dot.textContent = color ? "" : "⊘";
    dot.addEventListener("click", () => {
      closeMenu();
      updateData((d) => { d.labels[folder] = color; });
    });
    row.appendChild(dot);
  });
  menuEl.appendChild(row);
  item("Clear all labels", () => updateData((d) => { d.labels = {}; }));

  document.body.appendChild(menuEl);
  menuEl.style.left = `${Math.max(4, Math.min(x, window.innerWidth - menuEl.offsetWidth - 4))}px`;
  menuEl.style.top = `${Math.max(4, Math.min(y, window.innerHeight - menuEl.offsetHeight - 4))}px`;
}

document.addEventListener("click", closeMenu);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

const expanded = new Set();
const inside = (p, folder) => p.folder === folder || p.folder.startsWith(`${folder}/`);
const folderDir = (folder) => path.join(userAssetsDir, ...folder.split("/").map(safeName));
let cardById = new Map();

function addTreeRow(depth, chevron, icon, name, count, onClick) {
  const btn = document.createElement("button");
  btn.className = "nav-item";
  btn.style.paddingLeft = `${6 + Math.min(depth,4) * 11}px`;
  btn.title = name;
  const symbols = {
    all:'<path d="M2 2h5v5H2zM11 2h5v5h-5zM2 11h5v5H2zM11 11h5v5h-5z"/>',
    folder:'<path d="M2 4a1 1 0 011-1h4l2 2h6a1 1 0 011 1v8a1 1 0 01-1 1H3a1 1 0 01-1-1z"/>',
    file:'<rect x="2" y="3" width="14" height="12" rx="2"/><path d="m7 6 5 3-5 3z"/>'
  };
  btn.innerHTML = `<span class="chev">${chevron}</span><svg viewBox="0 0 18 18">${symbols[icon]}</svg><span class="nav-name">${esc(name)}</span><span class="nav-count">${count}</span>`;
  btn.addEventListener("click", onClick);
  folderNavEl.appendChild(btn);
  return btn;
}

let lastClick = { folder: "", time: 0 };

function renderTree(q, collection=allPresets) {
  const visible = collection.filter((p) => !q || p.name.toLowerCase().includes(q) || p.folder.toLowerCase().includes(q));
  const folders = new Set();
  visible.forEach((p) => {
    const parts = p.folder.split("/");
    parts.forEach((_, i) => folders.add(parts.slice(0, i + 1).join("/")));
  });

  const previousScroll=folderNavEl.scrollTop;
  folderNavEl.innerHTML = "";
  const all = addTreeRow(0, "", "all", "Semua preset", visible.length, () => {
    selectedFolder = "ALL";focusFolder="";
    renderSidebarAndGrid();
  });
  if (selectedFolder === "ALL") all.className += " active";

  const parentOf = (f) => f.split("/").slice(0, -1).join("/");
  const walk = (parent, depth) => {
    Array.from(folders).filter((f) => parentOf(f) === parent).sort().forEach((folder) => {
      if (focusFolder && !(folder === focusFolder || folder.startsWith(`${focusFolder}/`) || focusFolder.startsWith(`${folder}/`))) return;
      const open = Boolean(q) || expanded.has(folder);
      const row = addTreeRow(depth, open ? "▾" : "▸", "folder", folder.split("/").pop(),
        visible.filter((p) => inside(p, folder)).length, (e) => {
          // Klik 1x hanya memilih; segitiga atau klik 2x membuka/menutup
          const now = Date.now();
          const double = lastClick.folder === folder && now - lastClick.time < 400;
          const chevron = Boolean(e.target.closest(".chev"));
          lastClick = double || chevron ? { folder: "", time: 0 } : { folder, time: now };
          if (chevron || double) {
            if (expanded.has(folder)) expanded.delete(folder);
            else expanded.add(folder);
          }
          if (!chevron) {
            if(!double && selectedFolder!==folder)expanded.add(folder);
            selectedFolder=folder;
          }
          renderSidebarAndGrid();
        });
      if (selectedFolder === folder) row.className += " active";
      decorateFolder(row, folder);
      if (!open) return;
      walk(folder, depth + 1);
      visible.filter((p) => p.folder === folder).forEach((p) => {
        const file = addTreeRow(depth + 1, "", "file", p.name, "", () => {
          if (!inside(p, selectedFolder) && selectedFolder !== "ALL") {
            selectedFolder = p.folder;
            renderSidebarAndGrid();
          }
          revealCard(p.id);
          const card = cardById.get(p.id);
          if (!card) return;
          cardById.forEach((c) => c.classList.remove("selected"));
          card.classList.add("selected");
          card.scrollIntoView({ block: "nearest" });
        });
        file.addEventListener("dblclick", () => applyPreset(p));

      });
    });
  };
  walk("", 0);
  folderNavEl.scrollTop=previousScroll;
}

function decorateFolder(btn, id) {
  if (labels[id] && LABELS.includes(labels[id])) btn.style.boxShadow = `inset 4px 0 0 ${labels[id]}`;
  const more = document.createElement("span");
  more.className = "nav-more";
  more.textContent = "•••";
  more.title = "Opsi folder";
  const open = (e) => {
    e.preventDefault();
    e.stopPropagation();
    openMenu(id, e.clientX, e.clientY);
  };
  more.addEventListener("click", open);
  btn.addEventListener("contextmenu", open);
  btn.appendChild(more);
}
