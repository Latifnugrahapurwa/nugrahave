function renderSidebarAndGrid() {
  const q = (searchInputEl.value || "").toLowerCase().trim();
  const collection = collectionItems(allPresets);
  renderTree(q, collection);

  const renderAllBtn = document.getElementById("renderAllBtn");
  renderAllBtn.hidden = !allPresets.some(p => p.type === "mogrt") || !findAerender();
  renderAllBtn.textContent = "Render AE";
  renderAllBtn.title = "Render hasil filter yang belum ada atau sudah berubah";
  renderAllBtn.onclick = () => renderInBackground(gridItems.filter(p=>p.type==="mogrt" && previewState(p)!=="ok"));

  const filtered = collection.filter((p) => {
    const okFolder = selectedFolder === "ALL" || inside(p, selectedFolder);
    const okQ = !q || p.name.toLowerCase().includes(q) || p.folder.toLowerCase().includes(q);
    return okFolder && okQ;
  });

  activeFolderTitleEl.textContent = selectedFolder === "ALL" ? "Semua preset" : selectedFolder.split("/").pop();
  activeFolderTitleEl.title = selectedFolder==="ALL" ? "Semua preset" : selectedFolder;


  gridItems = filtered;
  activeFolderCountEl.textContent = String(gridItems.length);
  presetListEl.scrollTop = 0;
  drawGrid(true);
}

let gridItems = [], lastWindow = "";
function metrics() {
  const available = Math.max(1, presetListEl.clientWidth - 20);
  const cols = Math.max(1, Math.floor((available + 10) / (Number(sizeEl.value) + 10)));
  const width = (available + 10) / cols - 10;
  return { cols, step: Math.ceil(width * 9 / 16) + 42 };
}

function drawGrid(force = false) {
  if (cursorJob && ["arming","ready","drag"].includes(cursorJob.phase)) { cursorJob.redraw=true; return; }
  if (!presetListEl.clientWidth) { lastWindow = ""; return; }
  const {cols, step} = metrics();
  const rows = Math.ceil(gridItems.length / cols);
  const start = Math.min(Math.max(0, rows - 1), Math.max(0, Math.floor(presetListEl.scrollTop / step) - 2));
  const end = Math.min(rows, Math.ceil((presetListEl.scrollTop + presetListEl.clientHeight) / step) + 2);
  const key = [start,end,cols,step].join("-");
  if (!force && key === lastWindow) return;
  lastWindow = key;
  const style = presetListEl.style;
  style.gridTemplateColumns = "repeat(" + cols + ", minmax(0, 1fr))";

  const spacer = count => {
    if (!count) return;
    const gap = document.createElement("div");
    gap.style.gridColumn = "1 / -1";
    gap.style.height = count * step - 10 + "px";
    presetListEl.appendChild(gap);
  };
  style.gridAutoRows = "max-content";
  presetListEl.innerHTML = "";
  if (!rows) presetListEl.textContent = allPresets.length?"Tidak ada preset yang cocok.":"Gunakan + Folder untuk menambahkan preset.";
  spacer(start);
  cardById.clear();
  gridItems.slice(start * cols, end * cols).forEach(preset => {
    const card = document.createElement("div");
    card.className = "card";
    card.style.height = step - 10 + "px";
    card.title = preset.name + " · Seret video ke area kosong (dapat menimpa klip) · Klik dua kali untuk impor ke bin";

    const applyNow = () => applyPreset(preset);
    cardById.set(preset.id, card);
    attachDrag(card,preset);


    card.addEventListener("dblclick", e=>{
      if(!e.target.closest("button") && Date.now()>(card.suppressAddUntil||0)) applyNow();
    });

    const previewBox = document.createElement("div");
    previewBox.className = "preview-box";
    if (fs.existsSync(preset.assetPath)) {
      try { buildPreview(previewBox, card, preset); }
      catch (e) { previewBox.textContent = "Preview gagal"; recordEvent(preset.name+" · "+e.message); }
    } else {
      previewBox.textContent = "File hilang";
      card.draggable = false;
    }
    if (preset.type === "mogrt") {
      card.title = preset.name+" · Seret langsung ke Timeline · Klik kanan untuk render AE";
      card.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        renderInBackground([preset]);
      });
    }
    const state = preset.type === "mogrt" ? previewState(preset) : "ok";
    if (state === "stale") {
      const badge = document.createElement("span");
      badge.className = "preview-badge";
      badge.textContent = "Refresh";
      badge.title="Render ulang preview";
      previewBox.appendChild(badge);
    }

    const overlay = document.createElement("div");
    overlay.className = "add-overlay";
    const addBtn = document.createElement("button");
    addBtn.disabled = !fs.existsSync(preset.assetPath);
    addBtn.textContent = preset.type === "mogrt" ? "+" : "+ Bin";
    addBtn.title = preset.type === "mogrt" ? "Pasang di playhead" : "Impor ke bin";
    addBtn.draggable=false;
    addBtn.addEventListener("mousedown", e=>e.stopPropagation());
    addBtn.addEventListener("dragstart", e=>{e.preventDefault();e.stopPropagation();});
    addBtn.addEventListener("dblclick", e => e.stopPropagation());
    addBtn.addEventListener("click", (e) => {
      if (e.detail > 1) return;
      e.stopPropagation();
      applyNow();
    });
    overlay.appendChild(addBtn);
    previewBox.appendChild(overlay);

    const footer = document.createElement("div");
    footer.className = "card-footer";
    footer.innerHTML = `<span class="card-title">${esc(preset.name)}</span>`;

    card.appendChild(previewBox);
    const star = document.createElement("button");
    star.className = usageOf(preset).star ? "star marked" : "star";
    star.title = usageOf(preset).star ? "Hapus dari favorit" : "Tambahkan ke favorit";
    star.textContent = usageOf(preset).star ? "★" : "☆";
    star.addEventListener("dblclick", e => e.stopPropagation());
    star.addEventListener("click", e => {
      e.stopPropagation();
      changeUsage(preset,true);
      drawGrid(true);
    });
    footer.appendChild(star);
    card.appendChild(footer);
    presetListEl.appendChild(card);
  });
  spacer(rows-end);
}

function revealCard(id) {
  const i = gridItems.findIndex(item => item.id === id);
  if (i < 0) return;
  const {cols,step} = metrics();
  presetListEl.scrollTop = Math.floor(i / cols) * step;
  drawGrid();
}

presetListEl.addEventListener("scroll", () => drawGrid());


async function importFolder() {
  const picked = await pickFolderNativeExplorer();
  if (!picked || !picked.ok) return setStatus(picked && picked.cancelled ? "Impor dibatalkan." : (picked && picked.error || "Gagal memilih folder."));
  const files = [];
  await walkDirRecursive(picked.path, picked.name || path.basename(picked.path), files);
  if(!files.length)return setStatus("Tidak ada MOGRT, MP4 atau MOV di folder ini.");
  const data = readUserData(), created = [];
  let added = 0;
  try {
    for (const [i,item] of files.entries()) {
      if (cancelImport) throw Error("Dibatalkan.");
      const type = item.ext.slice(1);
      const name = path.parse(item.fileName).name;
      setStatus("Impor " + (i+1) + "/" + files.length + " · " + name);
      let duplicate = false;
      for (const p of data.presets) {
        if (p.name === name && p.folder === item.folderName && p.type === type &&
            await equivalent(item.fullPath, toAbs(p.assetPath))) { duplicate = true; break; }
      }
      if (duplicate) continue;
      const dir = folderDir(item.folderName);
      await io.mkdir(dir, {recursive:true});
      let base = path.join(dir,name);
      for (let n = 2; [item.ext, ...PREVIEW_EXT, ".sprite.jpg"].some(ext => fs.existsSync(base+ext)); n++)
        base = path.join(dir, name + " (" + n + ")");
      const copy = async (src,dest) => {
        await io.copyFile(src,dest,fs.constants.COPYFILE_EXCL);
        created.push(dest);
      };
      const dest = base + item.ext;
      await copy(item.fullPath,dest);
      for (const src of sidecars(item.fullPath)) await copy(src, base + path.extname(src));
      const rel = toRel(dest);
      data.presets.push({id:"user-" + require("crypto").randomBytes(12).toString("hex"), name,
        folder:item.folderName, category:item.folderName, type, assetPath:rel,
        previewPath:type === "mogrt" ? "" : rel, source:"user"});
      added++;
    }
    if (cancelImport) throw Error("Dibatalkan.");
    writeJsonSafe(userManifestPath,data);
  } catch (e) {
    for (const file of created) try { await io.unlink(file); } catch (_) {}
    throw e;
  }
  selectedFolder = files[0].folderName.split("/")[0];
  focusFolder = "";
  toggleFolders(false);
  searchInputEl.value = ""; el("collection").value="all";
  loadPresets();
  setStatus(added + " diimpor, " + (files.length-added) + " duplikat.");
}

let cancelImport = false;
importBtnEl.addEventListener("click", () => {
  if (activeJob === "Impor") { cancelImport = true; return; }
  exclusiveJob("Impor", async () => {
    cancelImport = false;
    importBtnEl.textContent = "Batal";
    try { await importFolder(); }
    finally { importBtnEl.textContent = "+ Folder"; }
  });
});
