function renderSidebarAndGrid() {
  const q = (searchInputEl.value || "").toLowerCase().trim();
  renderTree(q);

  const pending = allPresets.filter((p) => p.type === "mogrt" && previewState(p) !== "ok").length;
  const renderAllBtn = document.getElementById("renderAllBtn");
  renderAllBtn.hidden = !pending;
  renderAllBtn.textContent = `Render ${pending}`;
  renderAllBtn.title = "Render semua pratinjau yang belum ada";
  renderAllBtn.onclick = () => {
    if (!findAerender()) return renderPreviews("ALL", true);
    renderInBackground(allPresets.filter((p) => p.type === "mogrt" && previewState(p) !== "ok"));
  };

  const filtered = allPresets.filter((p) => {
    const okFolder = selectedFolder === "ALL" || inside(p, selectedFolder);
    const okQ = !q || p.name.toLowerCase().includes(q) || p.folder.toLowerCase().includes(q);
    return okFolder && okQ;
  });

  activeFolderTitleEl.textContent = selectedFolder === "ALL" ? "All Presets" : selectedFolder;
  activeFolderCountEl.textContent = `${filtered.length} items`;

  presetListEl.innerHTML = "";
  cardById = new Map();
  if (!filtered.length) {
    presetListEl.innerHTML = `<div class="muted">Tidak ada preset di folder ini. Klik <b>+ Import Folder</b> untuk menambahkan pack.</div>`;
    return;
  }

  filtered.forEach((preset) => {
    const card = document.createElement("div");
    card.className = "card";
    card.title = `${preset.name} (Klik dua kali untuk memasang di playhead)`;

    const applyNow = () => applyPreset(preset);
    cardById.set(preset.id, card);
    makeDraggable(card, preset);

    card.addEventListener("dblclick", applyNow);

    const previewBox = document.createElement("div");
    previewBox.className = "preview-box";
    buildPreview(previewBox, card, preset);
    if (preset.type === "mogrt") {
      card.title = "Klik kanan: render pratinjau di latar belakang (After Effects)";
      card.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        renderInBackground([preset]);
      });
    }
    const state = preset.type === "mogrt" ? previewState(preset) : "ok";
    if (state !== "ok") {
      const badge = document.createElement("span");
      badge.className = "preview-badge";
      badge.textContent = state === "stale" ? "Perlu dirender ulang" : "Belum dirender";
      previewBox.appendChild(badge);
    }

    const overlay = document.createElement("div");
    overlay.className = "add-overlay";
    const addBtn = document.createElement("button");
    addBtn.textContent = "+ Add";
    addBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      applyNow();
    });
    overlay.appendChild(addBtn);
    previewBox.appendChild(overlay);

    const footer = document.createElement("div");
    footer.className = "card-footer";
    footer.innerHTML = `<span class="card-title">${esc(preset.name)}</span>`;

    card.appendChild(previewBox);
    card.appendChild(footer);
    presetListEl.appendChild(card);
  });
}

importBtnEl.addEventListener("click", async () => {
  setStatus("Membuka File Explorer...");
  const picked = await pickFolderNativeExplorer();
  if (!picked || !picked.ok) {
    if (picked && picked.cancelled) setStatus("Import dibatalkan.");
    else setStatus(`Error pilih folder: ${(picked && picked.error) || "Gagal membuka dialog."}`);
    return;
  }

  const found = [];
  walkDirRecursive(picked.path, picked.name || path.basename(picked.path), found);
  if (!found.length) {
    setStatus("Tidak ada file .mogrt/.mp4/.mov di folder tersebut.");
    return;
  }

  try {
    const userData = readUserData();
    let added = 0;
    let skipped = 0;

    found.forEach((item) => {
      const type = item.ext.replace(".", "");
      const baseName = path.basename(item.fileName, path.extname(item.fileName));
      const duplicate = userData.presets.some((p) =>
        p.name === baseName && p.folder === item.folderName && p.type === type &&
        sameFile(item.fullPath, toAbs(p.assetPath)));
      if (duplicate) {
        skipped++;
        return;
      }

      const destDir = folderDir(item.folderName);
      const dest = copyUnique(item.fullPath, destDir, item.fileName);
      const destBase = dest.slice(0, -path.extname(dest).length);
      sidecars(item.fullPath).forEach((p) => fs.copyFileSync(p, destBase + path.extname(p)));
      const rel = toRel(dest);
      userData.presets.push({
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: baseName,
        folder: item.folderName,
        category: item.folderName,
        type,
        assetPath: rel,
        previewPath: type === "mogrt" ? "" : rel,
        source: "user"
      });
      added++;
    });

    writeJsonSafe(userManifestPath, userData);
    selectedFolder = "ALL";
    loadPresets();
    setStatus(`${added} preset diimpor, ${skipped} duplikat dilewati.`);
  } catch (e) {
    setStatus(`Gagal impor: ${e.message}`);
  }
});
