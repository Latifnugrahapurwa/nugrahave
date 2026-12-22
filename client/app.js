(function () {
  const csInterface = new CSInterface();
  const fs = require("fs");
  const path = require("path");

  const extRoot = csInterface.getSystemPath(SystemPath.EXTENSION);
  const builtInManifestPath = path.join(extRoot, "presets", "built-in", "manifest.json");
  const userManifestPath = path.join(extRoot, "presets", "user", "manifest.json");
  const userAssetsDir = path.join(extRoot, "presets", "user", "assets");

  const tabPresetsEl = document.getElementById("tabPresets");
  const tabEffectsEl = document.getElementById("tabEffects");
  const panelPresetsEl = document.getElementById("panelPresets");
  const panelEffectsEl = document.getElementById("panelEffects");
  const modeToggleBtnEl = document.getElementById("modeToggleBtn");

  const presetListEl = document.getElementById("presetList");
  const searchInputEl = document.getElementById("searchInput");
  const categoryFilterEl = document.getElementById("categoryFilter");
  const importBtnEl = document.getElementById("importBtn");
  const fileInputEl = document.getElementById("fileInput");
  const statusBarEl = document.getElementById("statusBar");

  let allPresets = [];
  let lastSignature = "";
  let lastEffectsData = null;
  let isSyncing = false;
  let showAdvanced = false;
  let openComponents = new Set([0, 1]);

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

  function loadPresets() {
    const builtIn = readJsonSafe(builtInManifestPath, { presets: [] }).presets || [];
    const user = readJsonSafe(userManifestPath, { presets: [] }).presets || [];
    allPresets = [...builtIn, ...user];
    renderPresets();
  }

  function renderPresets() {
    const q = (searchInputEl.value || "").toLowerCase().trim();
    const cat = categoryFilterEl.value;
    const filtered = allPresets.filter((p) => {
      const okCat = cat === "ALL" || p.category === cat;
      const okQ = !q || p.name.toLowerCase().includes(q) || (p.category || "").toLowerCase().includes(q);
      return okCat && okQ;
    });

    presetListEl.innerHTML = "";
    if (!filtered.length) {
      presetListEl.innerHTML = `<div class="muted">Tidak ada preset cocok.</div>`;
      return;
    }

    filtered.forEach((preset) => {
      const card = document.createElement("div");
      card.className = "card";

      const previewBox = document.createElement("div");
      previewBox.className = "preview-box";
      if (preset.previewPath && fs.existsSync(preset.previewPath)) {
        const vid = document.createElement("video");
        vid.src = `file:///${preset.previewPath.replace(/\\/g, "/")}`;
        vid.muted = true;
        vid.loop = true;
        vid.preload = "none";
        card.addEventListener("mouseenter", () => vid.play().catch(() => {}));
        card.addEventListener("mouseleave", () => { vid.pause(); vid.currentTime = 0; });
        previewBox.appendChild(vid);
      } else {
        previewBox.innerHTML = `<span class="muted">${(preset.type || "preset").toUpperCase()}</span>`;
      }

      const body = document.createElement("div");
      body.className = "card-body";
      body.innerHTML = `
        <div class="card-title">${preset.name}</div>
        <div class="card-meta">${preset.category} · ${preset.source}</div>
      `;

      const applyBtn = document.createElement("button");
      applyBtn.className = "btn btn-primary";
      applyBtn.textContent = "Apply";
      applyBtn.addEventListener("click", async () => {
        setStatus(`Menerapkan ${preset.name}...`);
        const payload = escapeJsString(JSON.stringify({ assetPath: preset.assetPath }));
        const res = await evalHost(`nugrahaveApplyPreset('${payload}')`);
        setStatus(res.ok ? res.message : `Error: ${res.error}`);
      });

      body.appendChild(applyBtn);
      card.appendChild(previewBox);
      card.appendChild(body);
      presetListEl.appendChild(card);
    });
  }

  importBtnEl.addEventListener("click", () => fileInputEl.click());
  fileInputEl.addEventListener("change", (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    fs.mkdirSync(userAssetsDir, { recursive: true });
    const userData = readJsonSafe(userManifestPath, { presets: [] });

    files.forEach((file) => {
      const destPath = path.join(userAssetsDir, file.name);
      fs.copyFileSync(file.path, destPath);
      const ext = path.extname(file.name).replace(".", "").toLowerCase();
      userData.presets.push({
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: path.basename(file.name, path.extname(file.name)),
        category: "User",
        type: ext || "asset",
        assetPath: destPath,
        previewPath: ["mp4", "mov"].includes(ext) ? destPath : "",
        source: "user"
      });
    });

    writeJsonSafe(userManifestPath, userData);
    setStatus(`${files.length} preset diimpor.`);
    fileInputEl.value = "";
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

  async function pushPropertyValue(compIndex, propIndex, kind, value) {
    const payload = escapeJsString(JSON.stringify({
      componentIndex: compIndex,
      propertyIndex: propIndex,
      kind,
      value
    }));
    const res = await evalHost(`nugrahaveSetEffectProperty('${payload}')`);
    if (!res.ok) setStatus(`Gagal update: ${res.error}`);
  }

  function buildPropertyRow(compIndex, prop) {
    const row = document.createElement("div");
    row.className = "prop-row";

    const label = document.createElement("div");
    label.className = "prop-label";
    label.title = prop.displayName;
    label.textContent = prop.displayName;

    const control = document.createElement("div");
    control.className = "prop-control";

    const resetBtn = document.createElement("button");
    resetBtn.className = "btn-reset";
    resetBtn.textContent = "Reset";

    const initialValue = JSON.parse(JSON.stringify(prop.value));

    if (prop.kind === "mogrt_text") {
      const ta = document.createElement("textarea");
      ta.className = "mogrt-text";
      ta.value = String(prop.value || "");
      ta.addEventListener("change", () => pushPropertyValue(compIndex, prop.index, "mogrt_text", ta.value));
      resetBtn.addEventListener("click", () => {
        ta.value = String(initialValue || "");
        pushPropertyValue(compIndex, prop.index, "mogrt_text", ta.value);
      });
      control.appendChild(ta);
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
      labelEl.textContent = "Belum ada klip dipilih di timeline.";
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
      card.className = "comp-card" + (openComponents.has(comp.index) ? " open" : "");

      const summary = document.createElement("button");
      summary.className = "comp-summary";
      summary.innerHTML = `<span>${comp.displayName}</span><span>${visibleProps.length} params</span>`;
      summary.addEventListener("click", () => {
        if (openComponents.has(comp.index)) openComponents.delete(comp.index);
        else openComponents.add(comp.index);
        card.classList.toggle("open");
      });

      const body = document.createElement("div");
      body.className = "comp-body";
      visibleProps.forEach((prop) => {
        body.appendChild(buildPropertyRow(comp.index, prop));
      });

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

  searchInputEl.addEventListener("input", renderPresets);
  categoryFilterEl.addEventListener("change", renderPresets);

  loadPresets();
})();
