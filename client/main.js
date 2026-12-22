if (refreshBtnEl) refreshBtnEl.addEventListener("click", () => { lastSignature = ""; syncSelectedClipEffects(true); });

csInterface.addEventListener("com.adobe.csxs.events.PremiereSequenceSelectionChanged", () => syncSelectedClipEffects(true));
csInterface.addEventListener("documentAfterActivate", () => syncSelectedClipEffects(true));
setInterval(() => {
  if (panelEffectsEl.classList.contains("active")) {
    syncSelectedClipEffects(false);
  }
}, 700);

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
  try {
    localStorage.setItem("cardSize", sizeEl.value);
  } catch (_) {}
});

loadPresets();
