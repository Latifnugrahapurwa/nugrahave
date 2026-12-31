if (refreshBtnEl) refreshBtnEl.addEventListener("click", () => { lastSignature = ""; syncSelectedClipEffects(true); });

const editorActive = () => panelEffectsEl.classList.contains("active") && !document.hidden && !toolPage;
function selectionChanged() {
  if (editorActive()) syncSelectedClipEffects(true);
}
csInterface.addEventListener("com.adobe.csxs.events.PremiereSequenceSelectionChanged", selectionChanged);
csInterface.addEventListener("documentAfterActivate", selectionChanged);
document.addEventListener("visibilitychange", selectionChanged);
async function pollEditor() {
  const before = lastSignature;
  try { if (editorActive()) await syncSelectedClipEffects(false); }
  finally { setTimeout(pollEditor, before === lastSignature ? 2300 : 900); }
}
setTimeout(pollEditor, 1500);

let searchTimer = null;
searchInputEl.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(renderSidebarAndGrid, 150);
});

const sizeEl = document.getElementById("sizeInput");
const applySize = () => presetListEl.style.setProperty("--card-min", `${sizeEl.value}px`);
try {
  sizeEl.value = localStorage.getItem("cardSize") || sizeEl.value;
} catch (_) {}
applySize();
sizeEl.addEventListener("input", () => {
  applySize();
  presetListEl.scrollTop = 0;
  drawGrid(true);
  try {
    localStorage.setItem("cardSize", sizeEl.value);
  } catch (_) {}
});

loadPresets();
