// Tab Effects: daftar efek & transisi video bawaan Premiere (lewat API QE)
(() => {
  const tab = document.getElementById("tabFx");
  const panel = document.getElementById("panelFx");
  const grid = document.getElementById("fxGrid");
  const search = document.getElementById("fxSearch");
  const kindEl = document.getElementById("fxKind");
  const edgeEl = document.getElementById("fxEdge");
  let lists = null;
  let favorites = [];
  try { favorites = JSON.parse(localStorage.getItem("fxFavorites")) || []; } catch (_) {}

  function render() {
    if (!lists) return;
    const kind = kindEl.value;
    const q = search.value.trim().toLowerCase();
    edgeEl.style.display = kind === "transition" ? "" : "none";
    const isFav = (name) => favorites.includes(`${kind}:${name}`);
    const names = lists[kind]
      .filter((n) => n && n.toLowerCase().includes(q))
      .sort((a, b) => isFav(b) - isFav(a) || a.localeCompare(b));
    grid.innerHTML = "";
    names.forEach((name) => {
      const btn = document.createElement("button");
      btn.className = "fx-card";
      btn.textContent = (isFav(name) ? "★ " : "") + name;
      btn.title = "Klik: pasang ke klip terpilih. Klik kanan: favorit.";
      btn.addEventListener("click", async () => {
        const payload = escapeJsString(JSON.stringify({ kind, name, atStart: edgeEl.value === "start" }));
        const res = await evalHost(`nugrahaveApplyFx('${payload}')`);
        setStatus(res && res.ok ? `${name} dipasang ke ${res.count} klip.` : `Error: ${(res && res.error) || "Gagal."}`);
      });
      btn.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        const key = `${kind}:${name}`;
        favorites = isFav(name) ? favorites.filter((f) => f !== key) : favorites.concat(key);
        try { localStorage.setItem("fxFavorites", JSON.stringify(favorites)); } catch (_) {}
        render();
      });
      grid.appendChild(btn);
    });
  }

  async function open() {
    document.querySelectorAll(".tab, .panel").forEach((el) => el.classList.remove("active"));
    tab.classList.add("active");
    panel.classList.add("active");
    if (!lists) {
      const res = await evalHost("nugrahaveListFx()");
      if (!res || !res.ok) return setStatus(`Error: ${(res && res.error) || "Gagal membaca daftar efek."}`);
      lists = { effect: res.effects, transition: res.transitions };
    }
    render();
  }

  document.querySelectorAll(".tab").forEach(item=>item.addEventListener("click",()=>{
    document.querySelectorAll(".tab").forEach(other=>other.setAttribute("aria-selected",String(item===other)));
  }));
  tab.addEventListener("click", open);
  ["tabPresets", "tabEffects"].forEach((id) => {
    document.getElementById(id).addEventListener("click", () => {
      tab.classList.remove("active");
      panel.classList.remove("active");
    });
  });
  search.addEventListener("input", render);
  kindEl.addEventListener("change", render);
})();
