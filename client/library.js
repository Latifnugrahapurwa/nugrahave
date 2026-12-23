function walkDirRecursive(dir, rootFolderName, outList) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_) {
    return;
  }
  for (const ent of entries) {
    const fullPath = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkDirRecursive(fullPath, `${rootFolderName}/${ent.name}`, outList);
    } else {
      const ext = path.extname(ent.name).toLowerCase();
      if (ALLOWED_EXT.has(ext)) {
        outList.push({ fullPath, fileName: ent.name, folderName: rootFolderName, ext });
      }
    }
  }
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// Semua path di manifest disimpan relatif terhadap dataDir, dengan pemisah "/"
const toRel = (full) => path.relative(dataDir, full).split(path.sep).join("/");
const toAbs = (rel) => (rel ? path.resolve(dataDir, rel) : "");

function sameFile(a, b) {
  try {
    return fs.statSync(a).size === fs.statSync(b).size && fs.readFileSync(a).equals(fs.readFileSync(b));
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

function readUserData() {
  if (!fs.existsSync(userManifestPath)) return { presets: [], removed: [], labels: {} };
  // Manifest rusak: lempar error, jangan sampai tertimpa daftar kosong
  const data = JSON.parse(fs.readFileSync(userManifestPath, "utf8"));
  data.presets = data.presets || [];
  data.removed = data.removed || [];
  data.labels = data.labels || {};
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
    const builtIn = readJsonSafe(builtInManifestPath, { presets: [] }).presets || [];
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
      .map((p) => ({ ...p, folder: p.folder || p.category || "User" }));
  } catch (e) {
    setStatus(`Gagal memuat preset: ${e.message}`);
  }
  renderSidebarAndGrid();
}

function updateData(change) {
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

function removeFolder(folder) {
  if (!window.confirm(`Hapus folder "${folder}" dari library? Salinan file di Nugrahave ikut dihapus, file sumber asli tidak.`)) return;
  updateData((data) => {
    const gone = data.presets.filter((p) => inside({ folder: p.folder || p.category || "User" }, folder));
    data.presets = data.presets.filter((p) => !gone.includes(p));
    const kept = new Set(data.presets.map((p) => toAbs(p.assetPath)));
    gone.forEach((p) => {
      data.removed.push(p.id);
      const file = toAbs(p.assetPath);
      if (!kept.has(file) && file.startsWith(userAssetsDir + path.sep)) {
        try { fs.unlinkSync(file); } catch (_) {}
      }
    });
    delete data.labels[folder];
  });
  selectedFolder = "ALL";
  focusFolder = "";
  renderSidebarAndGrid();
  setStatus(`Folder "${folder}" dihapus.`);
}

async function renderPreviews(folder, onlyMissing) {
  if (busy) return;
  const list = allPresets.filter((p) => (folder === "ALL" || inside(p, folder)) && p.type === "mogrt" &&
    (!onlyMissing || previewState(p) !== "ok"));
  if (!list.length) {
    setStatus("Tidak ada pratinjau yang perlu dirender.");
    return;
  }
  if (!window.confirm(`Render ${list.length} pratinjau? Tiap preset dipasang sementara di sequence aktif lalu dihapus lagi. Disarankan memakai project kosong, dan jangan sentuh timeline selama proses.`)) return;
  busy = true;
  let done = 0;
  let error = "";
  for (const preset of list) {
    setStatus(`Render ${done + 1}/${list.length}: ${preset.name}...`);
    const output = renderedPath(preset);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    const frames = Array.from({ length: FRAMES }, (_, i) =>
      path.join(dataDir, "tmp", `frame_${String(i).padStart(2, "0")}.png`));
    fs.mkdirSync(path.join(dataDir, "tmp"), { recursive: true });
    const payload = escapeJsString(JSON.stringify({
      assetPath: preset.assetPath,
      duration: mogrtInfo(preset.assetPath).duration,
      frames
    }));
    const res = await evalHost(`nugrahaveRenderPreview('${payload}')`);
    try {
      if (!res || !res.ok) throw new Error((res && res.error) || "Gagal merender.");
      await buildSprite(frames, output);
      fs.writeFileSync(`${output}.key`, fileKey(preset.assetPath));
    } catch (e) {
      error = e.message;
      break;
    } finally {
      frames.forEach((f) => { try { fs.unlinkSync(f); } catch (_) {} });
    }
    done++;
  }
  busy = false;
  renderSidebarAndGrid();
  setStatus(error ? `Render berhenti (${done}/${list.length}): ${error}` : `${done} pratinjau dirender.`);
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
  btn.style.paddingLeft = `${6 + depth * 14}px`;
  btn.title = name;
  btn.innerHTML = `<span class="nav-name"><span class="chev">${chevron}</span>${icon} ${esc(name)}</span><span class="nav-count">${count}</span>`;
  btn.addEventListener("click", onClick);
  folderNavEl.appendChild(btn);
  return btn;
}

let lastClick = { folder: "", time: 0 };

function renderTree(q) {
  const visible = allPresets.filter((p) => !q || p.name.toLowerCase().includes(q) || p.folder.toLowerCase().includes(q));
  const folders = new Set();
  visible.forEach((p) => {
    const parts = p.folder.split("/");
    parts.forEach((_, i) => folders.add(parts.slice(0, i + 1).join("/")));
  });

  folderNavEl.innerHTML = "";
  const all = addTreeRow(0, "", "🗂", "All Presets", allPresets.length, () => {
    selectedFolder = "ALL";
    renderSidebarAndGrid();
  });
  if (selectedFolder === "ALL") all.className += " active";

  const parentOf = (f) => f.split("/").slice(0, -1).join("/");
  const walk = (parent, depth) => {
    Array.from(folders).filter((f) => parentOf(f) === parent).sort().forEach((folder) => {
      if (focusFolder && !(folder === focusFolder || folder.startsWith(`${focusFolder}/`) || focusFolder.startsWith(`${folder}/`))) return;
      const open = Boolean(q) || expanded.has(folder);
      const row = addTreeRow(depth, open ? "▾" : "▸", "📁", folder.split("/").pop(),
        visible.filter((p) => inside(p, folder)).length, (e) => {
          // Klik 1x hanya memilih; segitiga atau klik 2x membuka/menutup
          const now = Date.now();
          const double = lastClick.folder === folder && now - lastClick.time < 400;
          const chevron = e.target.className === "chev";
          lastClick = double || chevron ? { folder: "", time: 0 } : { folder, time: now };
          if (chevron || double) {
            if (expanded.has(folder)) expanded.delete(folder);
            else expanded.add(folder);
          }
          if (!chevron) selectedFolder = folder;
          renderSidebarAndGrid();
        });
      if (selectedFolder === folder) row.className += " active";
      decorateFolder(row, folder);
      if (!open) return;
      walk(folder, depth + 1);
      visible.filter((p) => p.folder === folder).forEach((p) => {
        const file = addTreeRow(depth + 1, "", "📄", p.name, "", () => {
          if (!inside(p, selectedFolder) && selectedFolder !== "ALL") {
            selectedFolder = p.folder;
            renderSidebarAndGrid();
          }
          const card = cardById.get(p.id);
          if (!card) return;
          cardById.forEach((c) => c.classList.remove("selected"));
          card.classList.add("selected");
          card.scrollIntoView({ block: "nearest" });
        });
        file.addEventListener("dblclick", () => applyPreset(p));
        makeDraggable(file, p);
      });
    });
  };
  walk("", 0);
}

function decorateFolder(btn, id) {
  if (labels[id] && LABELS.includes(labels[id])) btn.style.boxShadow = `inset 4px 0 0 ${labels[id]}`;
  const more = document.createElement("span");
  more.className = "nav-more";
  more.textContent = "⋯";
  const open = (e) => {
    e.preventDefault();
    e.stopPropagation();
    openMenu(id, e.clientX, e.clientY);
  };
  more.addEventListener("click", open);
  btn.addEventListener("contextmenu", open);
  btn.appendChild(more);
}
