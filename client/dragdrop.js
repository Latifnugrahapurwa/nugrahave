// Keep the v13 filename for upgrades. No native file drag or temporary markers.
let applying = false;
async function applyPreset(preset) {
  if (applying) return;
  applying = true;
  try {
    if (!fs.existsSync(preset.assetPath)) throw Error("File tidak tersedia. Impor ulang preset.");
    const mogrt = preset.type === "mogrt";
    const command = mogrt ? "nugrahaveApplyPreset" : "nugrahaveImportMedia";
    const body = mogrt ? {assetPath:preset.assetPath} : {path:preset.assetPath};
    const res = await evalHost(`${command}('${escapeJsString(JSON.stringify(body))}')`);
    if (!res || !res.ok) throw Error((res && res.error) || "Operasi gagal.");
    setStatus(mogrt ? res.message : "Video diimpor ke bin Nugrahave Media.");
  } catch (e) {
    setStatus(e.message);
  } finally {
    applying = false;
  }
}
