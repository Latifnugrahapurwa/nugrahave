(function () {
  const csInterface = new CSInterface();
  const fs = require("fs");
  const path = require("path");

  const extRoot = csInterface.getSystemPath(SystemPath.EXTENSION);
  const builtInManifestPath = path.join(extRoot, "presets", "built-in", "manifest.json");
  const userManifestPath = path.join(extRoot, "presets", "user", "manifest.json");
  const userAssetsDir = path.join(extRoot, "presets", "user", "assets");

  let allPresets = [];

  const presetListEl = document.getElementById("presetList");
  const searchInputEl = document.getElementById("searchInput");
  const categoryFilterEl = document.getElementById("categoryFilter");
  const importBtnEl = document.getElementById("importBtn");
  const fileInputEl = document.getElementById("fileInput");
  const refreshSelectionBtnEl = document.getElementById("refreshSelectionBtn");
  const statusBarEl = document.getElementById("statusBar");

  function setStatus(msg) {
    statusBarEl.textContent = msg;
  }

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
          resolve({ ok: false, error: res || "Respons JSX tidak valid." });
        }
      });
    });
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
      const matchCat = cat === "ALL" || p.category === cat;
      const matchQ = !q || p.name.toLowerCase().includes(q) || (p.category || "").toLowerCase().includes(q);
      return matchCat && matchQ;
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
        const encoded = JSON.stringify({ assetPath: preset.assetPath }).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
        const res = await evalHost(`nugrahaveApplyPreset('${encoded}')`);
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
    setStatus(`${files.length} preset berhasil diimpor ke Nugrahave.`);
    fileInputEl.value = "";
    loadPresets();
  });

  async function syncSelectedClipEffects() {
    const res = await evalHost("nugrahaveGetSelectedEffects()");
    const labelEl = document.getElementById("selectedClipLabel");
    const containerEl = document.getElementById("effectsContainer");
    containerEl.innerHTML = "";

    if (!res.ok) {
      labelEl.textContent = res.error;
      return;
    }
    if (!res.clipName) {
      labelEl.textContent = "Belum ada klip dipilih di timeline.";
      return;
    }

    labelEl.textContent = `Klip: ${res.clipName}`;
    (res.components || []).forEach((comp) => {
      const block = document.createElement("div");
      block.className = "comp-block";
      block.innerHTML = `<div class="comp-title">${comp.displayName}</div>`;

      (comp.properties || []).forEach((prop) => {
        const row = document.createElement("div");
        row.className = "prop-row";

        const label = document.createElement("label");
        label.textContent = `${prop.displayName}: ${prop.value}`;

        const input = document.createElement("input");
        if (typeof prop.value === "number") {
          input.type = "range";
          input.min = "0";
          input.max = "200";
          input.step = "0.5";
          input.value = String(prop.value);
        } else {
          input.type = "text";
          input.value = String(prop.value);
        }

        input.addEventListener("change", async () => {
          const nextVal = typeof prop.value === "number" ? Number(input.value) : input.value;
          label.textContent = `${prop.displayName}: ${nextVal}`;
          const payload = JSON.stringify({
            componentIndex: comp.index,
            propertyIndex: prop.index,
            value: nextVal
          }).replace(/'/g, "\\'");
          const upd = await evalHost(`nugrahaveSetEffectProperty('${payload}')`);
          if (!upd.ok) setStatus(`Gagal update efek: ${upd.error}`);
        });

        row.appendChild(label);
        row.appendChild(input);
        block.appendChild(row);
      });

      containerEl.appendChild(block);
    });
  }

  searchInputEl.addEventListener("input", renderPresets);
  categoryFilterEl.addEventListener("change", renderPresets);
  refreshSelectionBtnEl.addEventListener("click", syncSelectedClipEffects);

  loadPresets();
  syncSelectedClipEffects();
})();
