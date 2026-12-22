(function () {
  const csInterface = new CSInterface();
  const fs = require("fs");
  const path = require("path");
  const { execFileSync } = require("child_process");

  const extRoot = csInterface.getSystemPath(SystemPath.EXTENSION);
  const builtInManifestPath = path.join(extRoot, "presets", "built-in", "manifest.json");
  const userManifestPath = path.join(extRoot, "presets", "user", "manifest.json");
  const userAssetsDir = path.join(extRoot, "presets", "user", "assets");
  const thumbsDir = path.join(extRoot, "presets", "user", "thumbs");

  const tabPresetsEl = document.getElementById("tabPresets");
  const tabEffectsEl = document.getElementById("tabEffects");
  const panelPresetsEl = document.getElementById("panelPresets");
  const panelEffectsEl = document.getElementById("panelEffects");
  const modeToggleBtnEl = document.getElementById("modeToggleBtn");

  const folderNavEl = document.getElementById("folderNav");
  const activeFolderTitleEl = document.getElementById("activeFolderTitle");
  const activeFolderCountEl = document.getElementById("activeFolderCount");
  const presetListEl = document.getElementById("presetList");
  const searchInputEl = document.getElementById("searchInput");
  const importBtnEl = document.getElementById("importBtn");
  const statusBarEl = document.getElementById("statusBar");

  let allPresets = [];
  let selectedFolder = "ALL";
  let lastSignature = "";
  let lastEffectsData = null;
  let isSyncing = false;
  let showAdvanced = false;
  let openComponents = new Set(["Graphic Parameters", "Motion", "Opacity"]);

  const ALLOWED_EXT = new Set([".mogrt", ".prproj", ".prfpset", ".mp4", ".mov"]);

  function setStatus(msg) {
    statusBarEl.textContent = msg;
  }

  function switchTab(name) {
    const isPresets = name === "presets";
    tabPresetsEl.classList.toggle("active", isPresets);
    tabEffectsEl.classList.toggle("active", !isPresets);
    panelPresetsEl.classList.toggle("active", isPresets);
    panelEffectsEl.classList.toggle("active", !isPresets);
    if (!isPresets) syncSelectedClipEffects(true);
  }

  tabPresetsEl.addEventListener("click", () => switchTab("presets"));
  tabEffectsEl.addEventListener("click", () => switchTab("effects"));

  function readJsonSafe(filePath, fallback) {
    try {
      if (!fs.existsSync(filePath)) return fallback;
      return JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch (_) {
      return fallback;
    }
  }

  function writeJsonSafe(filePath, data) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
  }

  function evalHost(script) {
    return new Promise((resolve) => {
      csInterface.evalScript(script, (res) => {
        try {
          resolve(JSON.parse(res));
        } catch (_) {
          resolve({ ok: false, raw: res, error: res || "Respons JSX tidak valid." });
        }
      });
    });
  }

  function escapeJsString(str) {
    return String(str).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  }

  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function extractMogrtThumb(mogrtPath, safeKey) {
    try {
      fs.mkdirSync(thumbsDir, { recursive: true });
      const outPng = path.join(thumbsDir, safeKey + ".png");
      if (fs.existsSync(outPng)) return outPng;

      // Gunakan PowerShell .NET ZipFile untuk mengekstrak thumb.png dari arsip .mogrt di Windows
      const psScript = [
        "Add-Type -AssemblyName System.IO.Compression.FileSystem;",
        `$z = [System.IO.Compression.ZipFile]::OpenRead('${mogrtPath.replace(/'/g, "''")}');`,
        "$e = $z.Entries | Where-Object { $_.Name -eq 'thumb.png' -or $_.Name -like '*thumb*.png' } | Select-Object -First 1;",
        `if ($e) { [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, '${outPng.replace(/'/g, "''")}', $true) };`,
        "$z.Dispose();"
      ].join(" ");
      execFileSync("powershell", ["-NoProfile", "-Command", psScript], { windowsHide: true, timeout: 4000 });
      if (fs.existsSync(outPng)) return outPng;
    } catch (_) {}
    return "";
  }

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
        walkDirRecursive(fullPath, ent.name, outList);
      } else {
        const ext = path.extname(ent.name).toLowerCase();
        if (ALLOWED_EXT.has(ext)) {
          outList.push({ fullPath, fileName: ent.name, folderName: rootFolderName, ext });
        }
      }
    }
  }

  function loadPresets() {
    const builtIn = (readJsonSafe(builtInManifestPath, { presets: [] }).presets || []).map((p) => ({
      ...p,
      folder: p.folder || p.category || "Built-in"
    }));
    const user = (readJsonSafe(userManifestPath, { presets: [] }).presets || []).map((p) => ({
      ...p,
      folder: p.folder || p.category || "User"
    }));
    allPresets = [...builtIn, ...user];
    renderSidebarAndGrid();
  }

  function renderSidebarAndGrid() {
    const q = (searchInputEl.value || "").toLowerCase().trim();
    const folderCounts = new Map();
    allPresets.forEach((p) => {
      const f = p.folder || "Lainnya";
      folderCounts.set(f, (folderCounts.get(f) || 0) + 1);
    });
    const folders = Array.from(folderCounts.keys()).sort();

    // Render Sidebar Kiri (Navigasi Folder)
    folderNavEl.innerHTML = "";
    const addNavBtn = (id, label, count, icon) => {
      const btn = document.createElement("button");
      btn.className = "nav-item" + (selectedFolder === id ? " active" : "");
      btn.innerHTML = `<span class="nav-name">${icon} ${label}</span><span class="nav-count">${count}</span>`;
      btn.addEventListener("click", () => {
        selectedFolder = id;
        renderSidebarAndGrid();
      });
      folderNavEl.appendChild(btn);
    };

    addNavBtn("ALL", "All Presets", allPresets.length, "🗂");
    folders.forEach((f) => addNavBtn(f, f, folderCounts.get(f), "📁"));

    // Filter Grid Kanan
    const filtered = allPresets.filter((p) => {
      const f = p.folder || "Lainnya";
      const okFolder = selectedFolder === "ALL" || f === selectedFolder;
      const okQ = !q || p.name.toLowerCase().includes(q) || f.toLowerCase().includes(q);
      return okFolder && okQ;
    });

    activeFolderTitleEl.textContent = selectedFolder === "ALL" ? "All Presets" : selectedFolder;
    activeFolderCountEl.textContent = `${filtered.length} items`;

    presetListEl.innerHTML = "";
    if (!filtered.length) {
      presetListEl.innerHTML = `<div class="muted">Tidak ada preset di folder ini. Klik <b>+ Import Folder</b> untuk menambahkan pack.</div>`;
      return;
    }

    filtered.forEach((preset) => {
      const card = document.createElement("div");
      card.className = "card";
      card.draggable = true;
      card.title = `${preset.name} (Klik dua kali atau drag ke timeline)`;

      card.addEventListener("dragstart", (ev) => {
        if (preset.assetPath) {
          ev.dataTransfer.setData("text/uri-list", "file:///" + preset.assetPath.replace(/\\/g, "/"));
          ev.dataTransfer.setData("text/plain", preset.assetPath);
        }
      });

      const applyNow = async () => {
        setStatus(`Menerapkan ${preset.name}...`);
        const payload = escapeJsString(JSON.stringify({ assetPath: preset.assetPath }));
        const res = await evalHost(`nugrahaveApplyPreset('${payload}')`);
        setStatus(res.ok ? res.message : `Error: ${res.error}`);
      };

      card.addEventListener("dblclick", applyNow);

      const previewBox = document.createElement("div");
      previewBox.className = "preview-box";
      if (preset.previewPath && fs.existsSync(preset.previewPath)) {
        const pExt = path.extname(preset.previewPath).toLowerCase();
        if (pExt === ".mp4" || pExt === ".mov") {
          const vid = document.createElement("video");
          vid.src = `file:///${preset.previewPath.replace(/\\/g, "/")}`;
          vid.muted = true;
          vid.loop = true;
          vid.preload = "metadata";
          card.addEventListener("mouseenter", () => vid.play().catch(() => {}));
          card.addEventListener("mouseleave", () => { vid.pause(); vid.currentTime = 0; });
          previewBox.appendChild(vid);
        } else {
          const img = document.createElement("img");
          img.src = `file:///${preset.previewPath.replace(/\\/g, "/")}`;
          previewBox.appendChild(img);
        }
      } else {
        previewBox.innerHTML = `<span class="preview-badge">${(preset.type || "MOGRT").toUpperCase()}</span>`;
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
      footer.innerHTML = `<span class="card-title">${preset.name}</span>`;

      card.appendChild(previewBox);
      card.appendChild(footer);
      presetListEl.appendChild(card);
    });
  }

  // Gunakan dialog folder native ExtendScript agar bebas bug Browse For Folder CEP
  importBtnEl.addEventListener("click", async () => {
    const picked = await evalHost("nugrahavePickFolder()");
    if (!picked || !picked.ok) {
      if (picked && !picked.cancelled && picked.error) {
        setStatus(`Error pilih folder: ${picked.error}`);
      }
      return;
    }

    const found = [];
    walkDirRecursive(picked.path, picked.name || path.basename(picked.path), found);
    if (!found.length) {
      setStatus("Tidak ada file .mogrt/.prproj/.prfpset/.mp4/.mov di folder tersebut.");
      return;
    }

    const userData = readJsonSafe(userManifestPath, { presets: [] });
    let added = 0;

    found.forEach((item) => {
      const safeFolder = item.folderName.replace(/[<>:"/\\|?*]/g, "_");
      const destDir = path.join(userAssetsDir, safeFolder);
      fs.mkdirSync(destDir, { recursive: true });
      const destPath = path.join(destDir, item.fileName);
      if (item.fullPath !== destPath) {
        fs.copyFileSync(item.fullPath, destPath);
      }

      const baseName = path.basename(item.fileName, item.ext);
      let thumb = "";
      if (item.ext === ".mogrt") {
        thumb = extractMogrtThumb(destPath, `${safeFolder}_${baseName.replace(/\W+/g, "_")}`);
      } else if (item.ext === ".mp4" || item.ext === ".mov") {
        thumb = destPath;
      }

      userData.presets.push({
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: baseName,
        folder: item.folderName,
        category: item.folderName,
        type: item.ext.replace(".", ""),
        assetPath: destPath,
        previewPath: thumb,
        source: "user"
      });
      added++;
    });

    writeJsonSafe(userManifestPath, userData);
    selectedFolder = picked.name || "ALL";
    setStatus(`${added} preset diimpor dari "${picked.name}".`);
    loadPresets();
  });

  function rgbToHex(r, g, b) {
    const toHex = (n) => Math.max(0, Math.min(255, Number(n) || 0)).toString(16).padStart(2, "0");
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function hexToRgb(hex) {
    const clean = hex.replace("#", "");
    return {
      r: parseInt(clean.slice(0, 2), 16) || 0,
      g: parseInt(clean.slice(2, 4), 16) || 0,
      b: parseInt(clean.slice(4, 6), 16) || 0
    };
  }

  async function pushPropertyValue(compIndex, propIndex, kind, value, field) {
    const payload = escapeJsString(JSON.stringify({
      componentIndex: compIndex,
      propertyIndex: propIndex,
      kind,
      value,
      field
    }));
    const res = await evalHost(`nugrahaveSetEffectProperty('${payload}')`);
    if (!res.ok) setStatus(`Gagal update: ${res.error}`);
  }

  function buildPropertyRow(compIndex, prop) {
    const row = document.createElement("div");
    row.className = "prop-row" + (prop.kind === "mogrt_text" ? " stacked" : "");

    const label = document.createElement("div");
    label.className = "prop-label";
    label.title = prop.displayName;
    label.textContent = prop.displayName;

    const control = document.createElement("div");
    control.className = "prop-control";

    const resetBtn = document.createElement("button");
    resetBtn.className = "btn-reset";
    resetBtn.textContent = "↺";
    resetBtn.title = "Reset ke nilai awal";

    const initialValue = JSON.parse(JSON.stringify(prop.value));

    if (prop.kind === "mogrt_text") {
      const card = document.createElement("div");
      card.className = "mogrt-text-card";

      const ta = document.createElement("textarea");
      ta.value = String(prop.value || "");
      ta.addEventListener("change", () => pushPropertyValue(compIndex, prop.index, "mogrt_text", ta.value, "text"));
      card.appendChild(ta);

      if (prop.font || prop.fontSize !== null) {
        const fontRow = document.createElement("div");
        fontRow.className = "mogrt-font-row";

        const fontInp = document.createElement("input");
        fontInp.type = "text";
        fontInp.value = prop.font || "";
        fontInp.placeholder = "Font";
        fontInp.addEventListener("change", () => pushPropertyValue(compIndex, prop.index, "mogrt_text", fontInp.value, "font"));

        const sizeInp = document.createElement("input");
        sizeInp.type = "number";
        sizeInp.step = "1";
        sizeInp.value = prop.fontSize !== null ? String(round2(prop.fontSize)) : "";
        sizeInp.placeholder = "Size";
        sizeInp.addEventListener("change", () => pushPropertyValue(compIndex, prop.index, "mogrt_text", Number(sizeInp.value) || 50, "fontSize"));

        fontRow.appendChild(fontInp);
        fontRow.appendChild(sizeInp);
        card.appendChild(fontRow);
      }

      resetBtn.addEventListener("click", () => {
        ta.value = String(initialValue || "");
        pushPropertyValue(compIndex, prop.index, "mogrt_text", ta.value, "text");
      });

      control.appendChild(card);
    } else if (prop.kind === "boolean") {
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = Boolean(prop.value);
      cb.addEventListener("change", () => pushPropertyValue(compIndex, prop.index, "boolean", cb.checked));
      resetBtn.addEventListener("click", () => {
        cb.checked = Boolean(initialValue);
        pushPropertyValue(compIndex, prop.index, "boolean", cb.checked);
      });
      control.appendChild(cb);
    } else if (prop.kind === "number") {
      const valRounded = round2(prop.value);
      const range = document.createElement("input");
      range.type = "range";
      const isOpacity = prop.displayName.toLowerCase().includes("opacity");
      const min = isOpacity ? 0 : -100;
      const max = isOpacity ? 100 : 400;
      range.min = String(Math.min(min, valRounded));
      range.max = String(Math.max(max, valRounded));
      range.step = "0.5";
      range.value = String(valRounded);

      const num = document.createElement("input");
      num.type = "number";
      num.step = "0.5";
      num.value = String(valRounded);

      const applyNum = (v) => {
        const parsed = round2(v);
        if (Number.isNaN(parsed)) return;
        range.value = String(parsed);
        num.value = String(parsed);
        pushPropertyValue(compIndex, prop.index, "number", parsed);
      };

      range.addEventListener("input", () => { num.value = range.value; });
      range.addEventListener("change", () => applyNum(range.value));
      num.addEventListener("change", () => applyNum(num.value));
      resetBtn.addEventListener("click", () => applyNum(initialValue));

      control.appendChild(range);
      control.appendChild(num);
    } else if (prop.kind === "color") {
      const hex = rgbToHex(prop.value.r, prop.value.g, prop.value.b);
      const picker = document.createElement("input");
      picker.type = "color";
      picker.value = hex;
      const hexTag = document.createElement("span");
      hexTag.className = "hex-tag";
      hexTag.textContent = hex.toUpperCase();

      picker.addEventListener("change", () => {
        hexTag.textContent = picker.value.toUpperCase();
        pushPropertyValue(compIndex, prop.index, "color", hexToRgb(picker.value));
      });
      resetBtn.addEventListener("click", () => {
        const initHex = rgbToHex(initialValue.r, initialValue.g, initialValue.b);
        picker.value = initHex;
        hexTag.textContent = initHex.toUpperCase();
        pushPropertyValue(compIndex, prop.index, "color", initialValue);
      });
      control.appendChild(picker);
      control.appendChild(hexTag);
    } else if (prop.kind === "point2d" || (prop.kind === "array" && prop.value.length === 2)) {
      const group = document.createElement("div");
      group.className = "vec-group";
      const xInp = document.createElement("input");
      xInp.type = "number";
      xInp.step = "0.01";
      xInp.value = String(round2(prop.value[0]));
      const yInp = document.createElement("input");
      yInp.type = "number";
      yInp.step = "0.01";
      yInp.value = String(round2(prop.value[1]));

      const sendVec = () => {
        const next = [round2(xInp.value), round2(yInp.value)];
        pushPropertyValue(compIndex, prop.index, "array", next);
      };
      xInp.addEventListener("change", sendVec);
      yInp.addEventListener("change", sendVec);
      resetBtn.addEventListener("click", () => {
        xInp.value = String(round2(initialValue[0]));
        yInp.value = String(round2(initialValue[1]));
        sendVec();
      });

      group.appendChild(Object.assign(document.createElement("span"), { className: "vec-tag", textContent: "X" }));
      group.appendChild(xInp);
      group.appendChild(Object.assign(document.createElement("span"), { className: "vec-tag", textContent: "Y" }));
      group.appendChild(yInp);
      control.appendChild(group);
    } else {
      const txt = document.createElement("input");
      txt.type = "text";
      txt.style.width = "100%";
      txt.value = typeof prop.value === "object" ? JSON.stringify(prop.value) : String(prop.value);
      txt.addEventListener("change", () => pushPropertyValue(compIndex, prop.index, "string", txt.value));
      resetBtn.addEventListener("click", () => {
        txt.value = String(initialValue);
        pushPropertyValue(compIndex, prop.index, "string", txt.value);
      });
      control.appendChild(txt);
    }

    row.appendChild(label);
    row.appendChild(control);
    row.appendChild(resetBtn);
    return row;
  }

  function renderEffectsData(res) {
    const labelEl = document.getElementById("selectedClipLabel");
    const indicatorEl = document.getElementById("syncIndicator");
    const containerEl = document.getElementById("effectsContainer");

    if (!res || !res.ok) {
      labelEl.textContent = (res && res.error) || "Gagal sinkronisasi.";
      indicatorEl.textContent = "Error";
      return;
    }
    if (!res.clipName) {
      labelEl.textContent = "Belum ada klip dipilih";
      indicatorEl.textContent = "Idle";
      containerEl.innerHTML = "";
      return;
    }

    labelEl.textContent = res.clipName + (res.isMogrt ? "  ·  MOGRT" : "");
    indicatorEl.textContent = "Synced";
    containerEl.innerHTML = "";

    (res.components || []).forEach((comp) => {
      const visibleProps = (comp.properties || []).filter((p) => showAdvanced || !p.isAdvanced);
      if (!visibleProps.length) return;

      const card = document.createElement("div");
      const isOpen = openComponents.has(comp.displayName);
      card.className = "comp-card" + (isOpen ? " open" : "");

      const summary = document.createElement("button");
      summary.className = "comp-summary";
      summary.innerHTML = `<span><span class="comp-chevron">${isOpen ? "▾" : "▸"}</span>${comp.displayName}</span><span class="muted">${visibleProps.length}</span>`;
      summary.addEventListener("click", () => {
        const nextOpen = !card.classList.contains("open");
        if (nextOpen) openComponents.add(comp.displayName);
        else openComponents.delete(comp.displayName);
        card.classList.toggle("open", nextOpen);
        summary.querySelector(".comp-chevron").textContent = nextOpen ? "▾" : "▸";
      });

      const body = document.createElement("div");
      body.className = "comp-body";

      const subGroups = new Map();
      visibleProps.forEach((prop) => {
        const g = prop.groupName || "General";
        if (!subGroups.has(g)) subGroups.set(g, []);
        subGroups.get(g).push(prop);
      });

      if (subGroups.size > 1 || (subGroups.size === 1 && !subGroups.has("General"))) {
        subGroups.forEach((items, groupName) => {
          const sg = document.createElement("div");
          sg.className = "mogrt-subgroup";
          const title = document.createElement("div");
          title.className = "mogrt-subgroup-title";
          title.textContent = groupName;
          sg.appendChild(title);
          items.forEach((prop) => sg.appendChild(buildPropertyRow(comp.index, prop)));
          body.appendChild(sg);
        });
      } else {
        visibleProps.forEach((prop) => body.appendChild(buildPropertyRow(comp.index, prop)));
      }

      card.appendChild(summary);
      card.appendChild(body);
      containerEl.appendChild(card);
    });
  }

  async function syncSelectedClipEffects(force = false) {
    if (isSyncing) return;
    isSyncing = true;
    try {
      if (!force) {
        const sig = await new Promise((resolve) => {
          csInterface.evalScript("nugrahaveGetSelectionSignature()", (r) => resolve(r || ""));
        });
        if (sig === lastSignature) return;
        lastSignature = sig;
      }

      const res = await evalHost("nugrahaveGetSelectedEffects()");
      lastEffectsData = res;
      renderEffectsData(res);
    } finally {
      isSyncing = false;
    }
  }

  modeToggleBtnEl.addEventListener("click", () => {
    showAdvanced = !showAdvanced;
    modeToggleBtnEl.textContent = showAdvanced ? "Mode: All" : "Mode: Simple";
    if (lastEffectsData) renderEffectsData(lastEffectsData);
  });

  csInterface.addEventListener("com.adobe.csxs.events.PremiereSequenceSelectionChanged", () => syncSelectedClipEffects(true));
  csInterface.addEventListener("documentAfterActivate", () => syncSelectedClipEffects(true));
  setInterval(() => {
    if (panelEffectsEl.classList.contains("active")) {
      syncSelectedClipEffects(false);
    }
  }, 700);

  searchInputEl.addEventListener("input", renderSidebarAndGrid);

  loadPresets();
})();
