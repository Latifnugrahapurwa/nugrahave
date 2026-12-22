(function () {
  function toJson(obj) {
    return JSON.stringify(obj);
  }

  function trimStr(s) {
    return String(s).replace(/^\s+|\s+$/g, "");
  }

  function getActiveSequence() {
    if (!app || !app.project) return null;
    return app.project.activeSequence || null;
  }

  function findOrCreateBin(binName) {
    var root = app.project.rootItem;
    for (var i = 0; i < root.children.numItems; i++) {
      var item = root.children[i];
      if (item.name === binName && item.type === 2) {
        return item;
      }
    }
    return root.createBin(binName);
  }

  function looksLikeGroupHeaderValue(val) {
    if (typeof val !== "string") return false;
    var s = trimStr(val);
    return /^[0-9a-fA-F\-;]{32,}$/.test(s);
  }

  function looksLikeRawIdOrJson(val) {
    if (typeof val !== "string") return false;
    var s = trimStr(val);
    if (s.charAt(0) === "{" && s.indexOf("textEditValue") !== -1) return true;
    if (/^[0-9a-fA-F\-;]{32,}$/.test(s)) return true;
    if (s.charAt(0) === "*" && s.length > 20) return true;
    return false;
  }

  function parseMogrtTextJson(val) {
    var out = { text: "", font: "", fontSize: null, rawJson: val };
    if (typeof val !== "string") return out;
    var s = trimStr(val);
    if (s.charAt(0) !== "{") {
      out.text = s;
      return out;
    }
    try {
      var parsed = JSON.parse(s);
      if (parsed) {
        if (parsed.textEditValue && parsed.textEditValue.length) out.text = parsed.textEditValue.join(" ");
        if (parsed.fontEditValue && parsed.fontEditValue.length) out.font = String(parsed.fontEditValue[0]);
        if (parsed.fontSizeEditValue && parsed.fontSizeEditValue.length) out.fontSize = Number(parsed.fontSizeEditValue[0]);
      }
    } catch (_) {
      out.text = s;
    }
    return out;
  }

  function intColorToRgb(n) {
    var num = Number(n);
    if (!isFinite(num)) return null;
    var u = num >>> 0;
    return { r: (u >> 16) & 255, g: (u >> 8) & 255, b: u & 255 };
  }

  function normalizeProperty(prop, index) {
    var name = String(prop.displayName || ("Param " + index));
    var rawVal;
    try {
      rawVal = prop.getValue();
    } catch (_) {
      return { index: index, displayName: name, kind: "string", value: "(unreadable)", isAdvanced: true };
    }

    if (rawVal === null || rawVal === undefined) {
      return { index: index, displayName: name, kind: "string", value: "", isAdvanced: true };
    }

    var lowerName = name.toLowerCase();

    if (looksLikeGroupHeaderValue(rawVal)) {
      return { index: index, displayName: name, kind: "group_header", value: name, isAdvanced: false };
    }

    if (name === "Source Text" && typeof rawVal === "string" && trimStr(rawVal).charAt(0) === "{") {
      var meta = parseMogrtTextJson(rawVal);
      return {
        index: index,
        displayName: name,
        kind: "mogrt_text",
        value: meta.text,
        font: meta.font,
        fontSize: meta.fontSize,
        rawJson: rawVal,
        isAdvanced: false
      };
    }

    var isRaw = looksLikeRawIdOrJson(rawVal) || lowerName === "*help";

    if (lowerName.indexOf("color") !== -1 && typeof rawVal === "number") {
      var rgb = intColorToRgb(rawVal);
      if (rgb) return { index: index, displayName: name, kind: "color", value: rgb, isAdvanced: false };
    }

    if (typeof rawVal === "number" || typeof rawVal === "boolean" || typeof rawVal === "string") {
      return {
        index: index,
        displayName: name,
        kind: typeof rawVal,
        value: isRaw ? String(rawVal).slice(0, 64) + "..." : rawVal,
        isAdvanced: isRaw
      };
    }

    if (rawVal instanceof Array) {
      if (rawVal.length === 2) return { index: index, displayName: name, kind: "point2d", value: rawVal, isAdvanced: false };
      return { index: index, displayName: name, kind: "array", value: rawVal, isAdvanced: true };
    }

    if (typeof rawVal === "object") {
      if ("red" in rawVal && "green" in rawVal && "blue" in rawVal) {
        return {
          index: index,
          displayName: name,
          kind: "color",
          value: { r: Math.round(rawVal.red), g: Math.round(rawVal.green), b: Math.round(rawVal.blue) },
          isAdvanced: false
        };
      }
      if ("x" in rawVal && "y" in rawVal) {
        return { index: index, displayName: name, kind: "point2d", value: [rawVal.x, rawVal.y], isAdvanced: false };
      }
    }

    return { index: index, displayName: name, kind: "string", value: String(rawVal), isAdvanced: true };
  }

  $.global.nugrahavePickFolder = function () {
    try {
      var f = Folder.selectDialog("Pilih folder preset / MOGRT");
      if (!f) return toJson({ ok: false, cancelled: true });
      return toJson({ ok: true, path: f.fsName, name: f.name });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  function findFirstUnlockedVideoTrack(seq) {
    for (var t = 0; t < seq.videoTracks.numTracks; t++) {
      var tr = seq.videoTracks[t];
      if (!tr.isLocked()) return t;
    }
    return 0;
  }

  $.global.nugrahaveApplyPreset = function (payloadJson) {
    try {
      var payload = JSON.parse(payloadJson);
      var seq = getActiveSequence();
      if (!seq) return toJson({ ok: false, error: "Tidak ada Sequence aktif." });
      if (!payload.assetPath) return toJson({ ok: false, error: "Preset belum memiliki file aset." });

      var assetPath = String(payload.assetPath);
      var lowerPath = assetPath.toLowerCase();
      var playerPos = seq.getPlayerPosition();
      var timeSec = playerPos.seconds;
      var ticks = playerPos.ticks;

      if (lowerPath.indexOf(".mogrt") !== -1) {
        var trackIdx = findFirstUnlockedVideoTrack(seq);
        var mgtItem = null;
        try { mgtItem = seq.importMGT(assetPath, ticks, trackIdx, 0); } catch (_) {}
        if (!mgtItem) {
          try { mgtItem = seq.importMGT(assetPath, String(ticks), trackIdx, 0); } catch (_) {}
        }
        if (!mgtItem) {
          for (var i = 0; i < seq.videoTracks.numTracks; i++) {
            if (i === trackIdx || seq.videoTracks[i].isLocked()) continue;
            try { mgtItem = seq.importMGT(assetPath, ticks, i, 0); } catch (_) {}
            if (mgtItem) { trackIdx = i; break; }
          }
        }
        if (mgtItem) {
          return toJson({ ok: true, message: "MOGRT dipasang di V" + (trackIdx + 1) + " @ " + timeSec.toFixed(2) + "s." });
        }
        return toJson({ ok: false, error: "importMGT gagal (cek apakah file MOGRT valid & ada video track tidak terkunci)." });
      }

      var targetBin = findOrCreateBin("Nugrahave Presets");
      var beforeCount = targetBin.children.numItems;
      var imported = app.project.importFiles([assetPath], true, targetBin, false);
      if (!imported) return toJson({ ok: false, error: "Gagal mengimpor file aset ke project." });

      var clipItem = targetBin.children.numItems > beforeCount
        ? targetBin.children[targetBin.children.numItems - 1]
        : null;
      if (!clipItem) return toJson({ ok: false, error: "Item hasil import tidak ditemukan di bin." });

      var trackIdx2 = findFirstUnlockedVideoTrack(seq);
      var targetTrack = seq.videoTracks[trackIdx2];
      if (!targetTrack) return toJson({ ok: false, error: "Video track tidak tersedia." });

      targetTrack.insertClip(clipItem, timeSec);
      return toJson({ ok: true, message: "Preset dipasang di V" + (trackIdx2 + 1) + " @ " + timeSec.toFixed(2) + "s." });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  $.global.nugrahaveGetSelectionSignature = function () {
    try {
      var seq = getActiveSequence();
      if (!seq) return "NO_SEQ";
      var sel = seq.getSelection();
      if (!sel || sel.length === 0) return "NONE";
      var c = sel[0];
      var compCount = c.components ? c.components.numItems : 0;
      var startSec = c.start ? c.start.seconds : 0;
      return String(c.name || "") + "|" + compCount + "|" + startSec.toFixed(3);
    } catch (e) {
      return "ERR";
    }
  };

  $.global.nugrahaveGetSelectedEffects = function () {
    try {
      var seq = getActiveSequence();
      if (!seq) return toJson({ ok: false, error: "Tidak ada Sequence aktif." });

      var selection = seq.getSelection();
      if (!selection || selection.length === 0) {
        return toJson({ ok: true, signature: "NONE", clipName: null, isMogrt: false, components: [] });
      }

      var clip = selection[0];
      var comps = [];
      var isMogrt = false;

      if (clip.components) {
        for (var i = 0; i < clip.components.numItems; i++) {
          var comp = clip.components[i];
          var match = String(comp.matchName || "");
          if (match.indexOf("AE.Mogrt") !== -1 || match.indexOf("Graphic") !== -1 || comp.displayName === "Graphic Parameters") {
            isMogrt = true;
          }

          var props = [];
          var currentGroup = "General";
          if (comp.properties) {
            for (var p = 0; p < comp.properties.numItems; p++) {
              var norm = normalizeProperty(comp.properties[p], p);
              if (!norm) continue;
              if (norm.kind === "group_header") {
                currentGroup = norm.displayName;
                continue;
              }
              norm.groupName = currentGroup;
              props.push(norm);
            }
          }

          comps.push({
            index: i,
            displayName: comp.displayName || ("Component " + i),
            matchName: match,
            properties: props
          });
        }
      }

      return toJson({
        ok: true,
        signature: String(clip.name || "") + "|" + comps.length,
        clipName: clip.name || "Selected Clip",
        isMogrt: isMogrt,
        components: comps
      });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  $.global.nugrahaveSetEffectProperty = function (payloadJson) {
    try {
      var data = JSON.parse(payloadJson);
      var seq = getActiveSequence();
      if (!seq) return toJson({ ok: false, error: "Tidak ada Sequence aktif." });

      var selection = seq.getSelection();
      if (!selection || selection.length === 0) return toJson({ ok: false, error: "Pilih minimal satu klip di timeline." });

      var clip = selection[0];
      var comp = clip.components[data.componentIndex];
      if (!comp) return toJson({ ok: false, error: "Component tidak ditemukan." });

      var prop = comp.properties[data.propertyIndex];
      if (!prop) return toJson({ ok: false, error: "Property tidak ditemukan." });

      var val = data.value;
      if (data.kind === "color" && val && typeof val === "object") {
        prop.setValue([255, val.r, val.g, val.b], true);
      } else if (data.kind === "mogrt_text") {
        try {
          var currentRaw = prop.getValue();
          if (typeof currentRaw === "string" && trimStr(currentRaw).charAt(0) === "{") {
            var parsed = JSON.parse(currentRaw);
            if (parsed) {
              if (data.field === "fontSize" && parsed.fontSizeEditValue) parsed.fontSizeEditValue = [Number(val) || 50];
              else if (data.field === "font" && parsed.fontEditValue) parsed.fontEditValue = [String(val)];
              else if (parsed.textEditValue) parsed.textEditValue = [String(val)];
              prop.setValue(JSON.stringify(parsed), true);
              return toJson({ ok: true });
            }
          }
        } catch (_) {}
        prop.setValue(String(val), true);
      } else {
        prop.setValue(val, true);
      }
      return toJson({ ok: true });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };
})();
```[cite: 58]

---

### 2. `client/index.html`
```html
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Nugrahave</title>
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
  <header class="topbar">
    <div class="tabs" role="tablist">
      <button id="tabPresets" class="tab active" role="tab" aria-selected="true">Browse</button>
      <button id="tabEffects" class="tab" role="tab" aria-selected="false">Edit</button>
    </div>
    <div class="topbar-actions">
      <button id="importBtn" class="btn btn-primary">+ Import Folder</button>
    </div>
  </header>

  <section id="panelPresets" class="panel active">
    <div class="composer-split">
      <aside class="sidebar">
        <div class="search-wrap">
          <input id="searchInput" type="search" placeholder="Cari preset..." />
        </div>
        <nav id="folderNav" class="folder-nav"></nav>
      </aside>
      <main class="preview-pane">
        <div class="pane-header">
          <span id="activeFolderTitle" class="pane-title">All Presets</span>
          <span id="activeFolderCount" class="pane-count">0 items</span>
        </div>
        <div id="presetList" class="preset-grid"></div>
      </main>
    </div>
  </section>

  <section id="panelEffects" class="panel">
    <div class="adobe-prop-header">
      <div class="adobe-clip-info">
        <span id="selectedClipLabel" class="adobe-clip-name">Belum ada klip dipilih</span>
        <span id="syncIndicator" class="adobe-sync-badge">Idle</span>
      </div>
      <div style="display:flex;gap:6px;">
        <button id="refreshBtn" class="btn btn-ghost">Sync</button>
        <button id="modeToggleBtn" class="btn btn-ghost">Mode: Simple</button>
      </div>
    </div>
    <div id="effectsContainer" class="adobe-prop-scroll"></div>
  </section>

  <footer id="statusBar" class="statusbar">Siap.</footer>

  <script src="./CSInterface.js"></script>
  <script src="./app.js"></script>
</body>
</html>
```[cite: 60]

---

### 3. `client/styles.css`
```css
* { box-sizing: border-box; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }
body { margin: 0; background: #1d1d1d; color: #dcdcdc; display: flex; flex-direction: column; height: 100vh; overflow: hidden; }

.topbar { display: flex; justify-content: space-between; align-items: center; padding: 0 10px; height: 38px; border-bottom: 1px solid #2c2c2c; background: #232323; flex-shrink: 0; }
.tabs { display: flex; gap: 6px; height: 100%; }
.tab { background: transparent; color: #9c9c9c; border: none; border-bottom: 2px solid transparent; padding: 0 10px; font-size: 12px; font-weight: 600; cursor: pointer; height: 100%; }
.tab.active { color: #ffffff; border-bottom-color: #2d8ceb; }
.topbar-actions { display: flex; align-items: center; gap: 8px; }

.btn { background: #323232; color: #ececec; border: 1px solid #454545; border-radius: 4px; padding: 4px 10px; font-size: 11px; cursor: pointer; }
.btn:hover { background: #3d3d3d; }
.btn-primary { background: #1473e6; border-color: #1473e6; color: #fff; font-weight: 600; }
.btn-primary:hover { background: #0d66d0; }
.btn-ghost { background: transparent; border: 1px solid #3c3c3c; color: #b8b8b8; padding: 3px 8px; font-size: 11px; }
.btn-reset { background: transparent; border: none; color: #5aa9ff; font-size: 11px; padding: 2px 4px; cursor: pointer; opacity: 0.7; }
.btn-reset:hover { opacity: 1; text-decoration: underline; }

.panel { display: none; flex: 1; flex-direction: column; overflow: hidden; min-height: 0; }
.panel.active { display: flex; }

.composer-split { display: flex; flex: 1; min-height: 0; overflow: hidden; }
.sidebar { width: 210px; min-width: 165px; background: #191919; border-right: 1px solid #2c2c2c; display: flex; flex-direction: column; min-height: 0; }
.search-wrap { padding: 8px; border-bottom: 1px solid #282828; }
.search-wrap input { width: 100%; background: #121212; color: #ececec; border: 1px solid #383838; border-radius: 4px; padding: 5px 8px; font-size: 11px; outline: none; }
.search-wrap input:focus { border-color: #2d8ceb; }

.folder-nav { flex: 1; overflow-y: auto; padding: 6px 0; }
.nav-item { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 6px; background: transparent; border: none; color: #c7c7c7; padding: 6px 12px; font-size: 12px; text-align: left; cursor: pointer; }
.nav-item:hover { background: #262626; color: #fff; }
.nav-item.active { background: #2d8ceb26; color: #fff; border-left: 2px solid #2d8ceb; padding-left: 10px; font-weight: 600; }
.nav-name { display: flex; align-items: center; gap: 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nav-count { font-size: 10px; color: #8c8c8c; flex-shrink: 0; }

.preview-pane { flex: 1; display: flex; flex-direction: column; min-width: 0; min-height: 0; background: #1e1e1e; }
.pane-header { display: flex; justify-content: space-between; align-items: center; padding: 7px 12px; border-bottom: 1px solid #2a2a2a; background: #222222; flex-shrink: 0; }
.pane-title { font-size: 12px; font-weight: 600; color: #fff; }
.pane-count { font-size: 11px; color: #8f8f8f; }

.preset-grid { flex: 1; overflow-y: auto; padding: 10px; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; align-content: start; }
.card { background: #151515; border: 1px solid #2c2c2c; border-radius: 5px; overflow: hidden; display: flex; flex-direction: column; cursor: pointer; transition: border-color 0.12s; }
.card:hover { border-color: #2d8ceb; }

.preview-box { height: 86px; background: #0c0c0c; display: flex; align-items: center; justify-content: center; position: relative; overflow: hidden; }
.preview-box img, .preview-box video { width: 100%; height: 100%; object-fit: cover; }
.preview-badge { font-size: 10px; font-weight: 700; letter-spacing: 0.5px; color: #6e6e6e; border: 1px solid #2f2f2f; padding: 3px 7px; border-radius: 3px; }
.add-overlay { position: absolute; bottom: 5px; right: 5px; opacity: 0; transition: opacity 0.12s; }
.card:hover .add-overlay { opacity: 1; }
.add-overlay button { background: #1473e6; color: #fff; border: none; border-radius: 3px; padding: 3px 8px; font-size: 11px; font-weight: 600; cursor: pointer; }

.card-footer { padding: 6px 8px; display: flex; align-items: center; justify-content: space-between; gap: 6px; border-top: 1px solid #232323; }
.card-title { font-size: 11px; color: #e2e2e2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.adobe-prop-header { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; border-bottom: 1px solid #2f2f2f; background: #232323; flex-shrink: 0; gap: 8px; }
.adobe-clip-info { display: flex; align-items: center; gap: 8px; min-width: 0; }
.adobe-clip-name { font-size: 12px; font-weight: 600; color: #f0f0f0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.adobe-sync-badge { font-size: 10px; color: #9c9c9c; background: #181818; border: 1px solid #353535; padding: 2px 6px; border-radius: 3px; flex-shrink: 0; }
.adobe-prop-scroll { flex: 1; overflow-y: auto; background: #1d1d1d; }

.comp-card { border-bottom: 1px solid #2f2f2f; }
.comp-summary { width: 100%; display: flex; align-items: center; justify-content: space-between; background: #262626; color: #e6e6e6; border: none; padding: 7px 12px; font-size: 12px; font-weight: 600; cursor: pointer; text-align: left; }
.comp-summary:hover { background: #2d2d2d; }
.comp-chevron { margin-right: 6px; font-size: 10px; color: #999; display: inline-block; width: 10px; }
.comp-body { display: none; padding: 4px 12px 10px; background: #1d1d1d; }
.comp-card.open .comp-body { display: block; }

.mogrt-subgroup { margin-top: 6px; padding-top: 6px; border-top: 1px solid #2b2b2b; }
.mogrt-subgroup:first-child { margin-top: 0; padding-top: 2px; border-top: none; }
.mogrt-subgroup-title { font-size: 11px; font-weight: 600; color: #b8b8b8; margin-bottom: 4px; }

.prop-row { display: grid; grid-template-columns: 128px 1fr auto; gap: 8px; align-items: center; padding: 4px 0; font-size: 11px; }
.prop-row.stacked { grid-template-columns: 1fr auto; }
.prop-row.stacked .prop-label { grid-column: 1 / -1; margin-bottom: -2px; color: #d6d6d6; font-weight: 600; }

.prop-label { color: #b5b5b5; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.prop-control { display: flex; align-items: center; gap: 6px; min-width: 0; }
.prop-control input[type="range"] { flex: 1; height: 3px; accent-color: #2d8ceb; }
.prop-control input[type="number"],
.prop-control input[type="text"] { background: #141414; color: #4ba3ff; border: 1px solid #353535; border-radius: 3px; padding: 3px 6px; font-size: 11px; width: 78px; }
.prop-control input[type="color"] { width: 28px; height: 20px; padding: 0; border: 1px solid #4a4a4a; border-radius: 2px; background: transparent; cursor: pointer; }
.hex-tag { font-size: 11px; color: #9c9c9c; font-family: ui-monospace, Consolas, monospace; }
.vec-group { display: flex; gap: 5px; align-items: center; }
.vec-tag { font-size: 10px; color: #8c8c8c; }

.mogrt-text-card { width: 100%; display: flex; flex-direction: column; gap: 6px; }
.mogrt-text-card textarea { width: 100%; min-height: 48px; background: #141414; color: #f0f0f0; border: 1px solid #353535; border-radius: 3px; padding: 5px 7px; font-size: 12px; resize: vertical; }
.mogrt-font-row { display: grid; grid-template-columns: 1fr 78px; gap: 6px; }
.mogrt-font-row input { width: 100% !important; color: #e2e2e2 !important; }

.muted { color: #888; font-size: 11px; }
.statusbar { padding: 4px 10px; font-size: 11px; color: #9c9c9c; border-top: 1px solid #2c2c2c; background: #181818; flex-shrink: 0; }
```[cite: 61]

---

### 4. `client/app.js`
```javascript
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
  const refreshBtnEl = document.getElementById("refreshBtn");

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
    if (!isPresets) {
      lastSignature = "";
      syncSelectedClipEffects(true);
    }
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
      card.title = `${preset.name} (Klik + Add atau klik dua kali untuk pasang ke playhead)`;

      const applyNow = async () => {
        setStatus(`Menerapkan ${preset.name}...`);
        const payload = escapeJsString(JSON.stringify({ assetPath: preset.assetPath }));
        const res = await evalHost(`nugrahaveApplyPreset('${payload}')`);
        setStatus(res && res.ok ? res.message : `Error: ${(res && res.error) || "Gagal memasang preset."}`);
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

  importBtnEl.addEventListener("click", async () => {
    setStatus("Membuka dialog folder...");
    const picked = await evalHost("nugrahavePickFolder()");
    if (!picked || !picked.ok) {
      if (picked && picked.cancelled) setStatus("Import dibatalkan.");
      else setStatus(`Error pilih folder: ${(picked && picked.error) || "Gagal membuka dialog."}`);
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
      const thumb = (item.ext === ".mp4" || item.ext === ".mov") ? destPath : "";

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
    if (!res || !res.ok) setStatus(`Gagal update: ${(res && res.error) || "Error"}`);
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
      resetBtn.addEventListener("click", () => { cb.checked = Boolean(initialValue); pushPropertyValue(compIndex, prop.index, "boolean", cb.checked); });
      control.appendChild(cb);
    } else if (prop.kind === "number") {
      const valRounded = round2(prop.value);
      const range = document.createElement("input");
      range.type = "range";
      const isOpacity = prop.displayName.toLowerCase().includes("opacity");
      range.min = String(Math.min(isOpacity ? 0 : -100, valRounded));
      range.max = String(Math.max(isOpacity ? 100 : 400, valRounded));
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
      xInp.type = "number"; xInp.step = "0.01"; xInp.value = String(round2(prop.value[0]));
      const yInp = document.createElement("input");
      yInp.type = "number"; yInp.step = "0.01"; yInp.value = String(round2(prop.value[1]));
      const sendVec = () => pushPropertyValue(compIndex, prop.index, "array", [round2(xInp.value), round2(yInp.value)]);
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
      resetBtn.addEventListener("click", () => { txt.value = String(initialValue); pushPropertyValue(compIndex, prop.index, "string", txt.value); });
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
      if (!res || !res.ok) lastSignature = "";
      lastEffectsData = res;
      renderEffectsData(res);
    } finally {
      isSyncing = false;
    }
  }

  if (refreshBtnEl) refreshBtnEl.addEventListener("click", () => { lastSignature = ""; syncSelectedClipEffects(true); });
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
```[cite: 59]

Setelah keempat file di atas ditimpa, tutup total **Adobe Premiere Pro** lalu buka kembali.