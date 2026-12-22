(function () {
  const csInterface = new CSInterface();
  const fs = require("fs");
  const path = require("path");
  const { execFile } = require("child_process");

  const extRoot = csInterface.getSystemPath(SystemPath.EXTENSION);
  const builtInManifestPath = path.join(extRoot, "presets", "built-in", "manifest.json");
  const legacyDir = path.join(extRoot, "presets", "user");
  // Data pengguna di luar folder ekstensi: %APPDATA%\Nugrahave
  const dataDir = path.join(csInterface.getSystemPath(SystemPath.USER_DATA), "Nugrahave");
  const userManifestPath = path.join(dataDir, "manifest.json");
  const userAssetsDir = path.join(dataDir, "assets");

  const tabPresetsEl = document.getElementById("tabPresets");
  const tabEffectsEl = document.getElementById("tabEffects");
  const panelPresetsEl = document.getElementById("panelPresets");
  const panelEffectsEl = document.getElementById("panelEffects");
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
  let isSyncing = false;
  let openComponents = new Set(["Templates (MOGRT)"]);
  let openSubGroups = new Set();

  const ALLOWED_EXT = new Set([".mogrt", ".mp4", ".mov"]);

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

  function pickFolderNativeExplorer() {
    return new Promise((resolve) => {
      const psCmd = [
        "$code = @'",
        "using System;",
        "using System.Runtime.InteropServices;",
        "public class WinExplorerFolderPicker {",
        "  [ComImport, Guid(\"DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7\")] private class FileOpenDialog {}",
        "  [ComImport, Guid(\"42f85136-db7e-439c-85f1-e4075d135fc8\"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]",
        "  private interface IFileDialog {",
        "    [PreserveSig] int Show(IntPtr parent);",
        "    void SetFileTypes(uint cFileTypes, IntPtr rgFilterSpec);",
        "    void SetFileTypeIndex(uint iFileType);",
        "    void GetFileTypeIndex(out uint piFileType);",
        "    void Advise(IntPtr pfde, out uint pdwCookie);",
        "    void Unadvise(uint dwCookie);",
        "    void SetOptions(uint fos);",
        "    void GetOptions(out uint pfos);",
        "    void SetDefaultFolder(IntPtr psi);",
        "    void SetFolder(IntPtr psi);",
        "    void GetFolder(out IntPtr ppsi);",
        "    void GetCurrentSelection(out IntPtr ppsi);",
        "    void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);",
        "    void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);",
        "    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);",
        "    void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);",
        "    void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);",
        "    void GetResult(out IntPtr ppsi);",
        "  }",
        "  [ComImport, Guid(\"43826d1e-e718-42ee-bc55-a1e261c37bfe\"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]",
        "  private interface IShellItem {",
        "    void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);",
        "    void GetParent(out IShellItem ppsi);",
        "    void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);",
        "  }",
        "  public static string Pick(string title) {",
        "    IFileDialog dlg = (IFileDialog)new FileOpenDialog();",
        "    uint opts; dlg.GetOptions(out opts);",
        "    dlg.SetOptions(opts | 0x00000020u | 0x00000800u);",
        "    dlg.SetTitle(title);",
        "    dlg.SetOkButtonLabel(\"Pilih folder\");",
        "    int hr = dlg.Show(IntPtr.Zero);",
        "    if (hr != 0) return \"\";",
        "    IntPtr pItem; dlg.GetResult(out pItem);",
        "    IShellItem item = (IShellItem)Marshal.GetObjectForIUnknown(pItem);",
        "    string path; item.GetDisplayName(0x80058000u, out path);",
        "    return path ?? \"\";",
        "  }",
        "}",
        "'@",
        "Add-Type -TypeDefinition $code -Language CSharp;",
        "$p = [WinExplorerFolderPicker]::Pick('Pilih folder preset / MOGRT');",
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;",
        "Write-Output $p;"
      ].join("\n");

      execFile(
        "powershell",
        ["-NoProfile", "-STA", "-NonInteractive", "-Command", psCmd],
        { windowsHide: true },
        async (err, stdout) => {
          const pickedPath = (stdout || "").trim();
          if (pickedPath) {
            resolve({ ok: true, path: pickedPath, name: path.basename(pickedPath) });
            return;
          }
          if (!err) {
            // Dialog berjalan normal dan hasilnya kosong = pengguna menekan Batal
            resolve({ ok: false, cancelled: true });
            return;
          }
          const fallback = await evalHost("nugrahavePickFolder()");
          resolve(fallback);
        }
      );
    });
  }

  function escapeJsString(str) {
    return String(str).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  }

  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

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

  const LABELS = ["", "#c00d0d", "#e8c30a", "#14a32a", "#1db8ac", "#1c84f5", "#9a3fe8", "#e0408c"];
  const previewsDir = path.join(dataDir, "previews");
  let labels = {};
  let previewLocation = "library";
  let focusFolder = "";
  let busy = false;
  let menuEl = null;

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
    execFile("explorer", [dir]);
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
    const list = allPresets.filter((p) => inside(p, folder) && p.type === "mogrt" &&
      (!onlyMissing || !fs.existsSync(renderedPath(p))));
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
          visible.filter((p) => inside(p, folder)).length, () => {
            if (selectedFolder === folder && expanded.has(folder)) expanded.delete(folder);
            else expanded.add(folder);
            selectedFolder = folder;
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

  // Lacak apakah kursor yang sedang menyeret masih berada di dalam panel
  let dragInside = true;
  document.addEventListener("dragover", () => { dragInside = true; });
  document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) dragInside = false; });

  // Gambar penanda bernama unik; Premiere menjatuhkannya tepat di posisi kursor
  function createMarker(preset) {
    const marker = `__nugrahave_drop_${Date.now()}`;
    const file = path.join(dataDir, "drop", `${marker}.png`);
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#1c5fa8";
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 32px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(preset.name, 320, 190);
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(canvas.toDataURL("image/png").split(",")[1], "base64"));
    return { marker, file };
  }

  async function replaceMarker(preset, marker, outside) {
    const payload = escapeJsString(JSON.stringify({
      marker,
      assetPath: preset.assetPath,
      duration: mogrtInfo(preset.assetPath).duration
    }));
    let res = null;
    // Premiere butuh sesaat untuk menaruh penanda di timeline
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 250));
      res = await evalHost(`nugrahaveReplaceMarker('${payload}')`);
      if (!res || !res.notFound) break;
    }
    if (res && res.notFound) {
      if (outside) return applyPreset(preset);
      return setStatus("Seret dibatalkan.");
    }
    setStatus(res && res.ok ? res.message : `Error: ${(res && res.error) || "Gagal memasang."}`);
  }

  function makeDraggable(el, preset) {
    const isMogrt = preset.type === "mogrt";
    let marker = "";
    el.draggable = true;
    el.addEventListener("dragstart", (e) => {
      if (busy || !fs.existsSync(preset.assetPath)) {
        e.preventDefault();
        return;
      }
      closeMenu();
      dragInside = true;
      let file = preset.assetPath;
      if (isMogrt) {
        ({ marker, file } = createMarker(preset));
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
      const outside = !dragInside || e.clientX < 0 || e.clientY < 0 ||
        e.clientX > window.innerWidth || e.clientY > window.innerHeight;
      if (isMogrt) replaceMarker(preset, marker, outside);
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

  function renderSidebarAndGrid() {
    const q = (searchInputEl.value || "").toLowerCase().trim();
    renderTree(q);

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
      card.title = `${preset.name} (Seret ke Timeline atau klik dua kali; klik dua kali memakai posisi playhead)`;

      const applyNow = () => applyPreset(preset);
      cardById.set(preset.id, card);
      makeDraggable(card, preset);

      card.addEventListener("dblclick", applyNow);

      const previewBox = document.createElement("div");
      previewBox.className = "preview-box";
      buildPreview(previewBox, card, preset);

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
    label.title = prop.rawName || prop.displayName;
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
      ta.placeholder = "Your Text Here...";
      ta.addEventListener("change", () => pushPropertyValue(compIndex, prop.index, "mogrt_text", ta.value, "text"));
      card.appendChild(ta);

      const metaBar = document.createElement("div");
      metaBar.className = "mogrt-meta-bar";

      const fontInp = document.createElement("input");
      fontInp.type = "text";
      fontInp.className = "mogrt-font-input";
      fontInp.value = prop.font || "";
      fontInp.placeholder = "Font Family";
      fontInp.addEventListener("change", () => pushPropertyValue(compIndex, prop.index, "mogrt_text", fontInp.value, "font"));

      const sizeWrap = document.createElement("div");
      sizeWrap.className = "mogrt-size-wrap";
      const sizeInp = document.createElement("input");
      sizeInp.type = "number";
      sizeInp.step = "1";
      sizeInp.value = prop.fontSize !== null && !Number.isNaN(prop.fontSize) ? String(round2(prop.fontSize)) : "";
      sizeInp.placeholder = "Size";
      sizeInp.addEventListener("change", () => pushPropertyValue(compIndex, prop.index, "mogrt_text", Number(sizeInp.value) || 50, "fontSize"));
      const pxTag = document.createElement("span");
      pxTag.className = "hex-tag";
      pxTag.textContent = "px";
      sizeWrap.appendChild(sizeInp);
      sizeWrap.appendChild(pxTag);

      const styleToggles = document.createElement("div");
      styleToggles.className = "mogrt-style-toggles";
      const makeToggle = (text, title, activeInit, fieldName) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "style-toggle-btn" + (activeInit ? " active" : "");
        btn.textContent = text;
        btn.title = title;
        btn.addEventListener("click", () => {
          const next = !btn.classList.contains("active");
          btn.classList.toggle("active", next);
          pushPropertyValue(compIndex, prop.index, "mogrt_text", next, fieldName);
        });
        return btn;
      };
      styleToggles.appendChild(makeToggle("B", "Bold", Boolean(prop.bold), "bold"));
      styleToggles.appendChild(makeToggle("I", "Italic", Boolean(prop.italic), "italic"));
      styleToggles.appendChild(makeToggle("TT", "All Caps", Boolean(prop.allCaps), "allCaps"));
      styleToggles.appendChild(makeToggle("Tt", "Small Caps", Boolean(prop.smallCaps), "smallCaps"));

      metaBar.appendChild(fontInp);
      metaBar.appendChild(sizeWrap);
      metaBar.appendChild(styleToggles);
      card.appendChild(metaBar);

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

  function buildMediaCard() {
    const card = document.createElement("div");
    card.className = "media-card";
    const btn = document.createElement("button");
    btn.className = "btn btn-primary";
    btn.textContent = "Impor Media";
    btn.addEventListener("click", async () => {
      const res = await evalHost("nugrahaveImportMedia()");
      if (res && res.ok) setStatus(`${res.name} ada di bin "Nugrahave Media". Seret ke kolom media di Properties > Templates.`);
      else setStatus(res && res.cancelled ? "Impor dibatalkan." : `Error: ${(res && res.error) || "Gagal mengimpor."}`);
    });
    const hint = document.createElement("span");
    hint.className = "muted";
    hint.textContent = "Untuk template dengan kolom media: impor di sini, lalu seret dari panel Project ke Properties > Templates.";
    card.appendChild(btn);
    card.appendChild(hint);
    return card;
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

    labelEl.textContent = "Clip: " + res.clipName + (res.isMogrt ? "  ·  MOGRT" : "");
    indicatorEl.textContent = "Synced";
    containerEl.innerHTML = "";

    const comps = res.components || [];
    // Urutkan agar Templates (MOGRT) selalu berada di paling atas seperti panel Properties
    const sortedComps = [
      ...comps.filter((c) => c.isGraphicComp),
      ...comps.filter((c) => !c.isGraphicComp)
    ];

    if (res.isMogrt) containerEl.appendChild(buildMediaCard());

    sortedComps.forEach((comp) => {
      const visibleProps = comp.properties || [];
      if (!visibleProps.length) return;

      const card = document.createElement("div");
      const isOpen = openComponents.has(comp.displayName) || comp.isGraphicComp;
      card.className = "comp-card" + (isOpen ? " open" : "");

      const summary = document.createElement("button");
      summary.className = "comp-summary";
      summary.innerHTML = `<span><span class="comp-chevron">${isOpen ? "▾" : "▸"}</span>${esc(comp.displayName)}</span><span class="muted">${visibleProps.length}</span>`;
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
          const sgKey = `${comp.displayName}::${groupName}`;
          const sgOpen = openSubGroups.has(sgKey) || (comp.isGraphicComp && openSubGroups.size === 0);
          const sg = document.createElement("div");
          sg.className = "mogrt-subgroup" + (sgOpen ? " open" : "");

          const headerBtn = document.createElement("button");
          headerBtn.className = "mogrt-subgroup-header";
          headerBtn.innerHTML = `<span><span class="comp-chevron">${sgOpen ? "▾" : "▸"}</span>${esc(groupName)}</span><span class="muted">${items.length}</span>`;
          headerBtn.addEventListener("click", () => {
            const next = !sg.classList.contains("open");
            if (next) openSubGroups.add(sgKey);
            else openSubGroups.delete(sgKey);
            sg.classList.toggle("open", next);
            headerBtn.querySelector(".comp-chevron").textContent = next ? "▾" : "▸";
          });

          const sgBody = document.createElement("div");
          sgBody.className = "mogrt-subgroup-body";
          items.forEach((prop) => sgBody.appendChild(buildPropertyRow(comp.index, prop)));

          sg.appendChild(headerBtn);
          sg.appendChild(sgBody);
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
      renderEffectsData(res);
    } finally {
      isSyncing = false;
    }
  }

  if (refreshBtnEl) refreshBtnEl.addEventListener("click", () => { lastSignature = ""; syncSelectedClipEffects(true); });

  csInterface.addEventListener("com.adobe.csxs.events.PremiereSequenceSelectionChanged", () => syncSelectedClipEffects(true));
  csInterface.addEventListener("documentAfterActivate", () => syncSelectedClipEffects(true));
  setInterval(() => {
    if (panelEffectsEl.classList.contains("active")) {
      syncSelectedClipEffects(false);
    }
  }, 700);

  searchInputEl.addEventListener("input", renderSidebarAndGrid);

  const sizeEl = document.getElementById("sizeInput");
  const applySize = () => presetListEl.style.setProperty("--card-min", `${sizeEl.value}px`);
  try {
    sizeEl.value = localStorage.getItem("cardSize") || sizeEl.value;
  } catch (_) {}
  applySize();
  sizeEl.addEventListener("input", () => {
    applySize();
    try {
      localStorage.setItem("cardSize", sizeEl.value);
    } catch (_) {}
  });

  loadPresets();
})();
