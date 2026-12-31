// Render pratinjau di latar belakang lewat After Effects (aerender), tanpa menyentuh Premiere
function findAerender() {
  const root = path.join(process.env.ProgramFiles || "C:\\Program Files", "Adobe");
  try {
    const found = fs.readdirSync(root)
      .filter((name) => name.startsWith("Adobe After Effects"))
      .sort().reverse()
      .map((name) => path.join(root, name, "Support Files", "aerender.exe"))
      .find((exe) => fs.existsSync(exe));
    return found || "";
  } catch (_) {
    return "";
  }
}

function zipEntries(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  const out = [];
  let pos = buf.readUInt32LE(end + 16);
  for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
    const nameLen = buf.readUInt16LE(pos + 28);
    const local = buf.readUInt32LE(pos + 42);
    const size = buf.readUInt32LE(pos + 20);
    const method = buf.readUInt16LE(pos + 10);
    out.push({
      name: buf.toString("utf8", pos + 46, pos + 46 + nameLen),
      data: () => {
        const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
        const raw = buf.slice(start, start + size);
        return method === 8 ? require("zlib").inflateRawSync(raw) : raw;
      }
    });
    pos += 46 + nameLen + buf.readUInt16LE(pos + 30) + buf.readUInt16LE(pos + 32);
  }
  return out;
}

// Bongkar project AE dari MOGRT; kembalikan path .aep dan nama komposisinya
function extractProject(mogrt, dir) {
  const outer = zipEntries(fs.readFileSync(mogrt));
  const graphic = outer.find((e) => e.name === "project.aegraphic");
  const definition = outer.find((e) => e.name === "definition.json");
  if (!graphic || !definition) throw new Error("Bukan MOGRT buatan After Effects.");
  const json = JSON.parse(definition.data().toString("utf8").replace(/^\uFEFF/, ""));
  const info = Object.values(json.sourceInfoLocalized || {})[0];
  if (json.authorApp !== "aefx" || !info || !info.name) throw new Error("Bukan MOGRT buatan After Effects.");
  let project = "";
  zipEntries(graphic.data()).forEach((entry) => {
    const target = path.resolve(dir, entry.name);
    if (!target.startsWith(path.resolve(dir) + path.sep) || /[\\/]$/.test(entry.name)) return;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, entry.data());
    if (/\.aep$/i.test(target)) project = target;
  });
  if (!project) throw new Error("File .aep tidak ditemukan di dalam MOGRT.");
  return { project, comp: info.name };
}

// Indeks frame AVI tanpa kompresi (template "Lossless"), dibaca tanpa memuat seluruh file
function indexAvi(fd, total) {
  const head = Buffer.alloc(12);
  const frames = [];
  let format = null;
  let pos = 0;
  while (pos + 8 <= total) {
    fs.readSync(fd, head, 0, 12, pos);
    const id = head.toString("ascii", 0, 4);
    const size = head.readUInt32LE(4);
    if (id === "RIFF" || id === "LIST") {
      pos += 12;
      continue;
    }
    if (id === "strf" && !format) {
      const b = Buffer.alloc(20);
      fs.readSync(fd, b, 0, 20, pos + 8);
      format = { width: b.readInt32LE(4), height: b.readInt32LE(8), bits: b.readUInt16LE(14), compression: b.readUInt32LE(16) };
    }
    if ((id === "00db" || id === "00dc") && size) frames.push({ offset: pos + 8, size });
    pos += 8 + size + (size % 2);
  }
  if (!format || format.compression || (format.bits !== 24 && format.bits !== 32) || !frames.length) {
    throw new Error("Format hasil render AE tidak dikenali (template Lossless harus AVI tanpa kompresi).");
  }
  return { format, frames };
}

function toRgba(raw, format) {
  const { width, bits } = format;
  const height = Math.abs(format.height);
  const step = bits / 8;
  const stride = Math.floor((width * bits + 31) / 32) * 4;
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    let src = (format.height > 0 ? height - 1 - y : y) * stride;
    for (let x = 0, dst = y * width * 4; x < width; x++, src += step, dst += 4) {
      out[dst] = raw[src + 2];
      out[dst + 1] = raw[src + 1];
      out[dst + 2] = raw[src];
      out[dst + 3] = 255;
    }
  }
  return out;
}

function spriteFromAvi(file, output) {
  const fd = fs.openSync(file, "r");
  try {
    const { format, frames } = indexAvi(fd, fs.fstatSync(fd).size);
    const frameCanvas = document.createElement("canvas");
    frameCanvas.width = format.width;
    frameCanvas.height = Math.abs(format.height);
    const frameCtx = frameCanvas.getContext("2d");
    const sprite = document.createElement("canvas");
    sprite.width = 320 * COLS;
    sprite.height = 180 * (FRAMES / COLS);
    const ctx = sprite.getContext("2d");
    for (let i = 0; i < FRAMES; i++) {
      const frame = frames[Math.floor(((i + 0.5) * frames.length) / FRAMES)];
      const raw = Buffer.alloc(frame.size);
      fs.readSync(fd, raw, 0, frame.size, frame.offset);
      const image = frameCtx.createImageData(frameCanvas.width, frameCanvas.height);
      image.data.set(toRgba(raw, format));
      frameCtx.putImageData(image, 0, 0);
      ctx.drawImage(frameCanvas, (i % COLS) * 320, Math.floor(i / COLS) * 180, 320, 180);
    }
    fs.writeFileSync(output, Buffer.from(sprite.toDataURL("image/jpeg", 0.85).split(",")[1], "base64"));
  } finally {
    fs.closeSync(fd);
  }
}

function runAerender(exe, project, comp, output) {
  return new Promise((resolve, reject) => {
    const args = ["-project", project, "-comp", comp, "-OMtemplate", "Lossless", "-output", output];
    require("child_process").execFile(exe, args, { windowsHide: true, timeout: 900000, maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) => {
      const log = `${stdout}\n${stderr}`;
      try { fs.writeFileSync(path.join(dataDir, "aerender.log"), log); } catch (_) {}
      if (!err && fs.existsSync(output)) return resolve();
      const reason = log.split(/\r?\n/).filter((line) => /error/i.test(line)).pop();
      reject(new Error(reason || "aerender gagal. Lihat aerender.log di folder Nugrahave."));
    });
  });
}

function renderInBackground(list) {
  return exclusiveJob("Render AE", async () => {
    if (!list.length) return setStatus("Semua preview sudah tersedia.");
    const exe = findAerender();
    if (!exe) throw Error("Perlu aerender.exe di Windows. Preview bawaan tetap tersedia.");
    const tmp = path.join(dataDir, "tmp");
    await io.mkdir(tmp, {recursive:true});
    const failed = [];
    let done = 0;
    for (const preset of list) {
      setStatus("Render AE " + (done + failed.length + 1) + "/" + list.length + " · " + preset.name);
      const dir = await io.mkdtemp(path.join(tmp, "ae-"));
      const output = renderedPath(preset);
      const staged = output + "." + path.basename(dir) + ".tmp";
      try {
        const key = fileKey(preset.assetPath);
        const {project, comp} = extractProject(preset.assetPath, dir);
        const avi = path.join(dir, "preview.avi");
        await runAerender(exe, project, comp, avi);
        await io.mkdir(path.dirname(output), {recursive:true});
        spriteFromAvi(avi, staged);
        if (key !== fileKey(preset.assetPath)) throw Error("Sumber berubah selama render.");
        await io.writeFile(staged + ".key", key);
        await io.rename(staged, output);
        await io.rename(staged + ".key", output + ".key");
        done++;
      } catch (e) {
        failed.push(preset.name + " · " + e.message);
      } finally {
        for (const f of [staged, staged + ".key"]) try { await io.unlink(f); } catch (_) {}
        try {
          if (io.rm) await io.rm(dir, {recursive:true, force:true});
          else await io.rmdir(dir, {recursive:true});
        } catch (_) {}
      }
    }
    renderSidebarAndGrid();
    setStatus(done + " selesai" + (failed.length ? ", " + failed.length + " gagal. " + failed[0] : "."));
  });
}
