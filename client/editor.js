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

let frameInfo = null;
const blendRows = new Map();

// Angka yang disimpan Premiere = posisi di menu, garis pemisah ikut dihitung
// Parameter pertama (yang mengatur gambar) dinomori urut abjad; Subtract & Divide di akhir
const RENDER_CODES = ["Color", "Color Burn", "Color Dodge", "Darken", "Darker Color", "Difference", "Dissolve",
  "Exclusion", "Hard Light", "Hard Mix", "Hue", "Lighten", "Lighter Color", "Linear Burn", "Linear Dodge (Add)",
  "Linear Light", "Luminosity", "Multiply", "Normal", "Overlay", "Pin Light", "Saturation", "Screen",
  "Soft Light", "Vivid Light", "Subtract", "Divide"];
// Urutan tampilan sama seperti Effect Controls
const BLEND_GROUPS = [
  ["Normal", "Dissolve"],
  ["Darken", "Multiply", "Color Burn", "Linear Burn", "Darker Color"],
  ["Lighten", "Screen", "Color Dodge", "Linear Dodge (Add)", "Lighter Color"],
  ["Overlay", "Soft Light", "Hard Light", "Vivid Light", "Linear Light", "Pin Light", "Hard Mix"],
  ["Difference", "Exclusion", "Subtract", "Divide"],
  ["Hue", "Saturation", "Color", "Luminosity"]
];

function buildBlendSelect(compIndex, prop, resetBtn) {
  const select = document.createElement("select");
  select.className = "blend-select";
  let index = 0;
  const addOption = (text, disabled) => {
    const option = document.createElement("option");
    option.value = String(index++);
    option.textContent = text;
    option.disabled = disabled;
    select.appendChild(option);
  };
  BLEND_GROUPS.forEach((names, g) => {
    if (g) addOption("──────────", true);
    names.forEach((name) => addOption(name, false));
  });
  const initial = String(prop.value);
  // Isi dua parameter: yang pertama untuk gambar, yang kedua untuk nama di Effect Controls
  const apply = async (value) => {
    select.value = value;
    const name = select.options[select.selectedIndex].textContent;
    const first = blendRows.get(compIndex);
    const group = `blend-${Date.now()}`;
    const writes = [[first && first.index, RENDER_CODES.indexOf(name)], [prop.index, Number(value)]];
    for (const [propertyIndex, code] of writes) {
      if (propertyIndex === undefined || code < 0) continue;
      const payload = escapeJsString(JSON.stringify({ componentIndex: compIndex, propertyIndex, kind: "number", value: code, group }));
      const res = await evalHost(`nugrahaveSetEffectProperty('${payload}')`);
      if (!res || !res.ok) return setStatus(`Gagal update: ${(res && res.error) || "Error"}`);
    }
  };
  select.value = initial;
  select.addEventListener("change", () => apply(select.value));
  resetBtn.addEventListener("click", () => apply(initial));
  return select;
}

// Premiere menyimpan titik sebagai pecahan (0,5 = tengah); ini pengali ke piksel
function pixelScale(prop) {
  const name = prop.displayName.toLowerCase();
  const normalized = Math.abs(prop.value[0]) <= 10 && Math.abs(prop.value[1]) <= 10;
  if (!frameInfo || !normalized || !/position|anchor/.test(name)) return [1, 1];
  // Anchor Point dihitung dari ukuran file sumber, Position dari ukuran sequence
  if (name.includes("anchor") && frameInfo.sourceWidth) return [frameInfo.sourceWidth, frameInfo.sourceHeight];
  return [frameInfo.width || 1, frameInfo.height || 1];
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

  if (prop.kind === "media") {
    const zone = document.createElement("div");
    zone.className = "media-drop";
    zone.textContent = "Jatuhkan item dari panel Project (atau pilih item di Project, lalu klik di sini)";
    // Mode uji: baca nilai slot dan item Project, belum mengisi slot
    const probe = async (dropped) => {
      const payload = escapeJsString(JSON.stringify({ componentIndex: compIndex, propertyIndex: prop.index }));
      const res = await evalHost(`nugrahaveProbeMedia('${payload}')`);
      if (!res || !res.ok) {
        setStatus(`Error: ${(res && res.error) || "Gagal membaca slot."}`);
        return;
      }
      const file = path.join(dataDir, "media-probe.txt");
      fs.mkdirSync(dataDir, { recursive: true });
      fs.appendFileSync(file, JSON.stringify({ waktu: new Date().toISOString(), slot: prop.displayName, dropped, ...res }, null, 2) + "\n");
      setStatus(res.items.length
        ? `${res.items[0].name}: data tercatat di ${file}. Slot belum bisa diisi otomatis.`
        : `Tidak ada item Project terpilih. Data slot tercatat di ${file}.`);
    };
    zone.addEventListener("click", () => probe(null));
    zone.addEventListener("dragover", (e) => e.preventDefault());
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      const dropped = {};
      Array.from(e.dataTransfer.types).forEach((t) => { dropped[t] = e.dataTransfer.getData(t); });
      probe(dropped);
    });
    control.appendChild(zone);
    resetBtn.style.visibility = "hidden";
  } else if (prop.kind === "mogrt_text") {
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
    const toggles = [];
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
      toggles.push({ btn, initial: activeInit, fieldName });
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
      const push = (value, field) => pushPropertyValue(compIndex, prop.index, "mogrt_text", value, field);
      if (prop.font) {
        fontInp.value = prop.font;
        push(prop.font, "font");
      }
      if (Number(prop.fontSize) > 0) {
        sizeInp.value = String(round2(prop.fontSize));
        push(Number(prop.fontSize), "fontSize");
      }
      toggles.forEach(({ btn, initial, fieldName }) => {
        if (btn.classList.contains("active") === initial) return;
        btn.classList.toggle("active", initial);
        push(initial, fieldName);
      });
    });
    control.appendChild(card);
  } else if (prop.kind === "boolean") {
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = Boolean(prop.value);
    cb.addEventListener("change", () => pushPropertyValue(compIndex, prop.index, "boolean", cb.checked));
    resetBtn.addEventListener("click", () => { cb.checked = Boolean(initialValue); pushPropertyValue(compIndex, prop.index, "boolean", cb.checked); });
    control.appendChild(cb);
  } else if (prop.kind === "number" && prop.displayName === "Blend Mode") {
    // Komponen Opacity punya parameter Blend Mode kedua yang tidak dipakai di Effect Controls
    // Parameter pertama tidak dipakai Premiere; sembunyikan saat yang kedua (asli) muncul
    const first = blendRows.get(compIndex);
    if (first) first.row.style.display = "none";
    else blendRows.set(compIndex, { row, index: prop.index });
    control.appendChild(buildBlendSelect(compIndex, prop, resetBtn));
  } else if (prop.kind === "number") {
    const valRounded = round2(prop.value);
    const range = document.createElement("input");
    range.type = "range";
    const isOpacity = prop.displayName.toLowerCase().includes("opacity");
    // Rentang sesuai jenis parameter, agar slider tidak terlalu sensitif
    const lower = prop.displayName.toLowerCase();
    const [low, high] = isOpacity ? [0, 100]
      : lower.includes("rotation") ? [-180, 180]
      : lower.includes("scale") ? [0, 200]
      : [-100, 200];
    range.min = String(Math.min(low, valRounded));
    range.max = String(Math.max(high, valRounded));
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
    const [sx, sy] = pixelScale(prop);
    const inPixels = sx !== 1;
    const show = (value, factor) => String(inPixels ? Math.round(value * factor * 10) / 10 : round2(value));
    const xInp = document.createElement("input");
    const yInp = document.createElement("input");
    [xInp, yInp].forEach((inp) => { inp.type = "number"; inp.step = inPixels ? "1" : "0.01"; });
    xInp.value = show(prop.value[0], sx);
    yInp.value = show(prop.value[1], sy);
    const sendVec = () => pushPropertyValue(compIndex, prop.index, "array", [(Number(xInp.value) || 0) / sx, (Number(yInp.value) || 0) / sy]);
    xInp.addEventListener("change", sendVec);
    yInp.addEventListener("change", sendVec);
    resetBtn.addEventListener("click", () => {
      xInp.value = show(initialValue[0], sx);
      yInp.value = show(initialValue[1], sy);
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
  frameInfo = res.frame || null;
  blendRows.clear();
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

// Jangan gambar ulang selagi pengguna menekan mouse atau sedang mengisi kontrol
let editorPressed = false;
const editorRoot = document.getElementById("effectsContainer");
editorRoot.addEventListener("mousedown", () => { editorPressed = true; }, true);
document.addEventListener("mouseup", () => { editorPressed = false; }, true);
editorRoot.addEventListener("change", (e) => { if (e.target.tagName === "SELECT") e.target.blur(); });

function isEditing() {
  const el = document.activeElement;
  return editorPressed || Boolean(el && editorRoot.contains(el) &&
    (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || ["text", "number", "color"].includes(el.type)));
}

async function syncSelectedClipEffects(force = false) {
  if (isSyncing || (!force && isEditing())) return;
  isSyncing = true;
  try {
    const res = await evalHost("nugrahaveGetSelectedEffects()");
    // Bandingkan seluruh nilai, sehingga perubahan dari Effect Controls ikut terbaca
    const snapshot = JSON.stringify(res);
    if (!force && (snapshot === lastSignature || isEditing())) return;
    lastSignature = snapshot;
    const scroller = editorRoot.scrollHeight > editorRoot.clientHeight ? editorRoot : editorRoot.parentElement;
    const top = scroller.scrollTop;
    renderEffectsData(res);
    scroller.scrollTop = top;
  } finally {
    isSyncing = false;
  }
}
