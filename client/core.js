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
const subGroupState = new Map();

const ALLOWED_EXT = new Set([".mogrt", ".mp4", ".mov"]);

function setStatus(msg) {
  statusBarEl.textContent = msg;
  statusBarEl.title = msg;
  if (typeof recordEvent === "function") recordEvent(msg);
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
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, filePath);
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
