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
let openComponents = new Set();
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

async function pickFolderNativeExplorer(){
  // The host owns the dialog, so it stays in front of the active project.
  const result=await evalHost("nugrahavePickFolder()");
  if(result && result.ok && result.path){
    result.name=path.basename(result.path);
    return result;
  }
  return result || {ok:false,error:"Premiere tidak merespons."};
}

function escapeJsString(str) {
  return String(str).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
