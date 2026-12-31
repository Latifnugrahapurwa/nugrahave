// Tombol dan pintasan Undo/Redo untuk perubahan dari tab Edit
(() => {
  if (!refreshBtnEl) return;

  async function run(direction) {
    const res = await evalHost(`nugrahaveHistory("${direction}")`);
    if (!res || !res.ok) return setStatus((res && res.error) || "Gagal.");
    lastSignature = "";
    await syncSelectedClipEffects(true);
    setStatus(direction === "redo" ? "Redo." : "Undo.");
  }

  [["redo", "↷ Redo"], ["undo", "↶ Undo"]].forEach(([direction, text]) => {
    const btn = document.createElement("button");
    btn.className = refreshBtnEl.className;
    btn.textContent = text;
    btn.addEventListener("click", () => run(direction));
    refreshBtnEl.parentNode.insertBefore(btn, refreshBtnEl);
  });

  // Ctrl+Z / Ctrl+Y diambil panel hanya selama tab Edit aktif
  const keys = [{ keyCode: 90, ctrlKey: true }, { keyCode: 89, ctrlKey: true }, { keyCode: 90, ctrlKey: true, shiftKey: true }];
  const register = () => {
    const active = panelEffectsEl.classList.contains("active");
    try { csInterface.registerKeyEventsInterest(JSON.stringify(active ? keys : [])); } catch (_) {}
  };
  document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => setTimeout(register, 0)));

  document.addEventListener("keydown", (e) => {
    if (!document.getElementById("toolBox").hidden) return;
    if (!e.ctrlKey || !panelEffectsEl.classList.contains("active")) return;
    const key = e.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    // Saat mengetik di kotak teks, biarkan undo bawaan kotak tersebut
    const el = document.activeElement;
    if (el && (el.tagName === "TEXTAREA" || el.type === "text" || el.type === "number")) return;
    e.preventDefault();
    run(key === "y" || e.shiftKey ? "redo" : "undo");
  });
})();
