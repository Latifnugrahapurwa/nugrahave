(function () {
  function toJson(obj) {
    return JSON.stringify(obj);
  }

  function trimStr(s) {
    return String(s).replace(/^\s+|\s+$/g, "");
  }

  function cleanDisplayLabel(name) {
    var s = String(name || "");
    s = s.replace(/^-Effect-\s*/i, "");
    s = s.replace(/^-{2,}\s*/, "");
    return trimStr(s);
  }

  function getActiveSequence() {
    if (!app || !app.project) return null;
    return app.project.activeSequence || null;
  }

  function findOrCreateBin(binName) {
    var root = app.project.rootItem;
    for (var i = 0; i < root.children.numItems; i++) {
      var item = root.children[i];
      if (item.name === binName && item.type === 2) {
        return item;
      }
    }
    return root.createBin(binName);
  }

  function looksLikeGuid(val) {
    if (typeof val !== "string") return false;
    var s = trimStr(val);
    return /^[0-9a-fA-F\-;]{30,}$/.test(s);
  }

  function extractJsonFieldArray(raw, key) {
    var re = new RegExp('"' + key + '"\\s*:\\s*\\[([^\\]]*)\\]');
    var m = raw.match(re);
    if (!m) return null;
    try {
      return JSON.parse("[" + m[1] + "]");
    } catch (_) {
      return null;
    }
  }

  function isMogrtJsonString(val) {
    if (typeof val !== "string") return false;
    var s = trimStr(val);
    return s.charAt(0) === "{" && (s.indexOf("textEditValue") !== -1 || s.indexOf("fontEditValue") !== -1);
  }

  function parseMogrtTextJson(val) {
    var out = {
      text: "",
      font: "",
      fontStyle: "",
      fontSize: null,
      bold: false,
      italic: false,
      allCaps: false,
      smallCaps: false,
      rawJson: val
    };
    if (typeof val !== "string") return out;
    var s = trimStr(val);
    if (!isMogrtJsonString(s)) {
      out.text = s;
      return out;
    }
    var parsed = null;
    try {
      parsed = JSON.parse(s);
    } catch (_) {
      parsed = null;
    }
    var txtArr = (parsed && parsed.textEditValue) || extractJsonFieldArray(s, "textEditValue");
    var fontArr = (parsed && parsed.fontEditValue) || extractJsonFieldArray(s, "fontEditValue");
    var styleArr = (parsed && parsed.fontStyleEditValue) || extractJsonFieldArray(s, "fontStyleEditValue");
    var sizeArr = (parsed && parsed.fontSizeEditValue) || extractJsonFieldArray(s, "fontSizeEditValue");
    var boldArr = (parsed && parsed.fontFSBoldValue) || extractJsonFieldArray(s, "fontFSBoldValue");
    var italicArr = (parsed && parsed.fontFSItalicValue) || extractJsonFieldArray(s, "fontFSItalicValue");
    var allCapsArr = (parsed && parsed.fontFSAllCapsValue) || extractJsonFieldArray(s, "fontFSAllCapsValue");
    var smallCapsArr = (parsed && parsed.fontFSSmallCapsValue) || extractJsonFieldArray(s, "fontFSSmallCapsValue");

    if (typeof txtArr === "string") out.text = txtArr.replace(/\r/g, "\n");
    else if (txtArr && txtArr.length) out.text = txtArr.join("\n");
    if (fontArr && fontArr.length) out.font = String(fontArr[0]);
    if (styleArr && styleArr.length) out.fontStyle = String(styleArr[0]);
    if (sizeArr && sizeArr.length) out.fontSize = Number(sizeArr[0]);
    if (boldArr && boldArr.length) out.bold = Boolean(boldArr[0]);
    if (italicArr && italicArr.length) out.italic = Boolean(italicArr[0]);
    if (allCapsArr && allCapsArr.length) out.allCaps = Boolean(allCapsArr[0]);
    if (smallCapsArr && smallCapsArr.length) out.smallCaps = Boolean(smallCapsArr[0]);
    return out;
  }

  function intColorToRgb(n) {
    var num = Number(n);
    if (!isFinite(num)) return null;
    var u = num >>> 0;
    return { r: (u >> 16) & 255, g: (u >> 8) & 255, b: u & 255 };
  }

  function normalizeProperty(prop, index) {
    var rawName = String(prop.displayName || ("Param " + index));
    var displayName = cleanDisplayLabel(rawName) || rawName;
    var lowerName = rawName.toLowerCase();

    // Lewati properti bantuan internal yang tidak ada di Properties UI
    if (lowerName === "*help" || lowerName === "help") {
      return null;
    }

    var rawVal;
    try {
      rawVal = prop.getValue();
    } catch (_) {
      return null;
    }

    // Jika nilai kosong / null, kemungkinan besar adalah group header (seperti BG, Wipe, Line, Target, Texts, Box)
    if (rawVal === null || rawVal === undefined || rawVal === "") {
      return { index: index, displayName: displayName, rawName: rawName, kind: "group_header", value: displayName };
    }

    // Satu GUID tanpa ";" diperkirakan slot Media Replacement; namanya tetap jadi judul grup
    if (typeof rawVal === "string" && /^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/.test(trimStr(rawVal))) {
      return { index: index, displayName: displayName, rawName: rawName, kind: "media", value: "" };
    }

    // Jika nilainya GUID, Premiere juga sering menggunakannya sebagai penanda group/section
    if (looksLikeGuid(rawVal)) {
      return { index: index, displayName: displayName, rawName: rawName, kind: "group_header", value: displayName };
    }

    // Deteksi Source Text / JSON teks MOGRT (meski displayName bukan "Source Text")
    if (rawName === "Source Text" || isMogrtJsonString(rawVal)) {
      var meta = parseMogrtTextJson(rawVal);
      return {
        index: index,
        displayName: "Source Text",
        rawName: rawName,
        kind: "mogrt_text",
        value: meta.text,
        font: meta.font,
        fontStyle: meta.fontStyle,
        fontSize: meta.fontSize,
        bold: meta.bold,
        italic: meta.italic,
        allCaps: meta.allCaps,
        smallCaps: meta.smallCaps,
        rawJson: rawVal
      };
    }

    if (lowerName.indexOf("color") !== -1 && typeof prop.getColorValue === "function") {
      try {
        var argb = prop.getColorValue();
        if (argb && argb.length === 4) {
          return { index: index, displayName: displayName, rawName: rawName, kind: "color", value: { r: argb[1], g: argb[2], b: argb[3] } };
        }
      } catch (_) {}
    }

    // Warna (integer atau object RGB)
    if (lowerName.indexOf("color") !== -1 && typeof rawVal === "number") {
      var rgb = intColorToRgb(rawVal);
      if (rgb) return { index: index, displayName: displayName, rawName: rawName, kind: "color", value: rgb };
    }

    if (typeof rawVal === "number" || typeof rawVal === "boolean") {
      return { index: index, displayName: displayName, rawName: rawName, kind: typeof rawVal, value: rawVal };
    }

    if (typeof rawVal === "string") {
      var s = trimStr(rawVal);
      // Abaikan string yang benar-benar raw binary/ID panjang tak terbaca
      if (s.charAt(0) === "*" && s.length > 24) return null;
      return { index: index, displayName: displayName, rawName: rawName, kind: "string", value: rawVal };
    }

    if (rawVal instanceof Array) {
      if (rawVal.length === 2) {
        return { index: index, displayName: displayName, rawName: rawName, kind: "point2d", value: rawVal };
      }
      if (rawVal.length === 4 && lowerName.indexOf("color") !== -1) {
        // Format [A, R, G, B] atau [R, G, B, A]
        var r = Math.round(Number(rawVal[1]) <= 1 ? rawVal[1] * 255 : rawVal[1]);
        var g = Math.round(Number(rawVal[2]) <= 1 ? rawVal[2] * 255 : rawVal[2]);
        var b = Math.round(Number(rawVal[3]) <= 1 ? rawVal[3] * 255 : rawVal[3]);
        return { index: index, displayName: displayName, rawName: rawName, kind: "color", value: { r: r, g: g, b: b } };
      }
      return { index: index, displayName: displayName, rawName: rawName, kind: "array", value: rawVal };
    }

    if (typeof rawVal === "object") {
      if ("red" in rawVal && "green" in rawVal && "blue" in rawVal) {
        return {
          index: index,
          displayName: displayName,
          rawName: rawName,
          kind: "color",
          value: { r: Math.round(rawVal.red), g: Math.round(rawVal.green), b: Math.round(rawVal.blue) }
        };
      }
      if ("x" in rawVal && "y" in rawVal) {
        return { index: index, displayName: displayName, rawName: rawName, kind: "point2d", value: [rawVal.x, rawVal.y] };
      }
    }

    return { index: index, displayName: displayName, rawName: rawName, kind: "string", value: String(rawVal) };
  }

  $.global.nugrahavePickFolder = function () {
    try {
      var f = Folder.selectDialog("Pilih folder preset / MOGRT");
      if (!f) return toJson({ ok: false, cancelled: true });
      return toJson({ ok: true, path: f.fsName, name: f.name });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  function isFree(track, from, to) {
    if (!track || track.isLocked()) return false;
    for (var i = 0; i < track.clips.numItems; i++) {
      var c = track.clips[i];
      if (c.start.seconds < to && c.end.seconds > from) return false;
    }
    return true;
  }

  // Track kosong pertama DI ATAS klip yang tampil selama rentang preset
  function findVideoTrack(seq, from, to, needAudio) {
    var lowest = 0;
    for (var v = 0; v < seq.videoTracks.numTracks; v++) {
      var clips = seq.videoTracks[v].clips;
      for (var i = 0; i < clips.numItems; i++) {
        if (clips[i].start.seconds < to && clips[i].end.seconds > from) lowest = v + 1;
      }
    }
    for (var t = lowest; t < seq.videoTracks.numTracks; t++) {
      if (!isFree(seq.videoTracks[t], from, to)) continue;
      if (needAudio && t < seq.audioTracks.numTracks && !isFree(seq.audioTracks[t], from, to)) continue;
      return t;
    }
    return addVideoTrack(seq);
  }

  // Tidak ada track kosong: tambahkan satu track video di paling atas (API QE)
  function addVideoTrack(seq) {
    try {
      var before = seq.videoTracks.numTracks;
      app.enableQE();
      qe.project.getActiveSequence().addTracks(1, before, 0);
      if (seq.videoTracks.numTracks > before) return seq.videoTracks.numTracks - 1;
    } catch (_) {}
    return -1;
  }

  function findAudioTrack(seq, from, to) {
    for (var a = 0; a < seq.audioTracks.numTracks; a++) {
      if (isFree(seq.audioTracks[a], from, to)) return a;
    }
    return -1;
  }

  var NO_AUDIO = "Tidak ada track audio kosong pada posisi ini. Tambahkan 1 track audio.";

  var NO_TRACK = "Tidak ada track video kosong di atas klip pada posisi playhead. Tambahkan 1 track video.";

  // Pasang sementara, ekspor satu frame dari tengah klip, lalu kembalikan timeline
  $.global.nugrahaveRenderPreview = function (payloadJson) {
    var seq = null, clip = null, oldPos = null, muted = [];
    try {
      var payload = JSON.parse(payloadJson);
      seq = getActiveSequence();
      if (!seq) return toJson({ ok: false, error: "Tidak ada Sequence aktif." });
      var pos = seq.getPlayerPosition();
      var from = pos.seconds;
      var dur = Number(payload.duration) || 4;
      var track = findVideoTrack(seq, from, from + dur, false);
      if (track < 0) return toJson({ ok: false, error: NO_TRACK });
      var audio = findAudioTrack(seq, from, from + dur);
      if (audio < 0) return toJson({ ok: false, error: NO_AUDIO });
      clip = seq.importMGT(payload.assetPath, pos.ticks, track, audio);
      if (!clip) return toJson({ ok: false, error: "importMGT gagal." });

      for (var i = 0; i < seq.videoTracks.numTracks; i++) {
        muted[i] = seq.videoTracks[i].isMuted();
        seq.videoTracks[i].setMute(i === track ? 0 : 1);
      }
      oldPos = pos.ticks;
      app.enableQE();
      var qeSeq = qe.project.getActiveSequence();
      var count = payload.frames.length;
      for (var f = 0; f < count; f++) {
        var at = Number(pos.ticks) + (dur * (f + 0.5) / count) * 254016000000;
        seq.setPlayerPosition(String(Math.round(at)));
        var target = payload.frames[f];
        var out = new File(target);
        if (out.exists) out.remove();
        var stem = target.replace(/\.png$/i, "");
        qeSeq.exportFramePNG(qeSeq.CTI.timecode, stem);
        for (var w = 0; w < 50 && !new File(target).exists; w++) {
          var raw = new File(stem);
          if (raw.exists) raw.rename(new File(target).name);
          else $.sleep(100);
        }
        if (!new File(target).exists) return toJson({ ok: false, error: "Frame tidak berhasil diekspor." });
      }
      return toJson({ ok: true });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    } finally {
      try { if (clip) clip.remove(false, false); } catch (_) {}
      for (var m = 0; m < muted.length; m++) {
        try { seq.videoTracks[m].setMute(muted[m] ? 1 : 0); } catch (_) {}
      }
      try { if (oldPos !== null) seq.setPlayerPosition(String(oldPos)); } catch (_) {}
    }
  };

  // Gambar penanda sudah dijatuhkan Premiere di posisi kursor: tukar dengan MOGRT
  function listVideoClips(seq) {
    var out = [];
    for (var t = 0; t < seq.videoTracks.numTracks; t++) {
      var clips = seq.videoTracks[t].clips;
      for (var i = 0; i < clips.numItems; i++) {
        out.push({ track: t, start: clips[i].start.ticks, end: clips[i].end.ticks, id: clips[i].nodeId });
      }
    }
    return out;
  }

  // Foto timeline sebelum drop, untuk mengetahui apakah ada klip yang tertimpa
  $.global.nugrahaveSnapshot = function () {
    var seq = getActiveSequence();
    $.global.nugrahaveBefore = seq ? { id: seq.sequenceID, clips: listVideoClips(seq) } : null;
    return "ok";
  };

  function overwrittenTracks(seq) {
    var before = $.global.nugrahaveBefore;
    if (!before || before.id !== seq.sequenceID) return [];
    var now = {}, hit = [], clips = listVideoClips(seq);
    for (var i = 0; i < clips.length; i++) now[[clips[i].track, clips[i].start, clips[i].end].join("|")] = true;
    for (var j = 0; j < before.clips.length; j++) {
      var c = before.clips[j];
      if (!now[[c.track, c.start, c.end].join("|")]) hit.push("V" + (c.track + 1));
    }
    return hit;
  }

  // Penanda lama yang tertinggal di timeline tidak boleh ikut terpilih
  function wasThere(nodeId) {
    var before = $.global.nugrahaveBefore;
    if (!before) return false;
    for (var i = 0; i < before.clips.length; i++) {
      if (before.clips[i].id === nodeId) return true;
    }
    return false;
  }

  $.global.nugrahaveReplaceMarker = function (payloadJson) {
    try {
      var payload = JSON.parse(payloadJson);
      var seq = getActiveSequence();
      if (!seq) return toJson({ ok: false, error: "Tidak ada Sequence aktif." });
      var marker = null, track = -1;
      for (var t = 0; t < seq.videoTracks.numTracks && !marker; t++) {
        var clips = seq.videoTracks[t].clips;
        for (var i = 0; i < clips.numItems; i++) {
          if (String(clips[i].name).indexOf(payload.marker) === 0 && !wasThere(clips[i].nodeId)) { marker = clips[i]; track = t; break; }
        }
      }
      if (!marker) return toJson({ ok: false, notFound: true });

      var dropped = track;
      var ticks = marker.start.ticks;
      var from = marker.start.seconds;
      var item = marker.projectItem;
      marker.remove(false, false);
      try {
        var bin = findOrCreateBin("Nugrahave Drop");
        item.moveBin(bin);
        bin.deleteBin();
      } catch (_) {}

      var to = from + (Number(payload.duration) || 10);
      var audio = findAudioTrack(seq, from, to);
      if (audio < 0) return toJson({ ok: false, error: NO_AUDIO });
      var clip = seq.importMGT(payload.assetPath, ticks, track, audio);
      if (!clip) return toJson({ ok: false, error: "importMGT gagal untuk file ini." });

      var actual = track, placed = listVideoClips(seq);
      for (var p = 0; p < placed.length; p++) {
        if (placed[p].id === clip.nodeId) actual = placed[p].track;
      }
      var note = "";
      if (actual !== track) note += " Premiere menaruhnya di V" + (actual + 1) + ", bukan V" + (track + 1) + ".";
      return toJson({ ok: true, message: "MOGRT dipasang di V" + (actual + 1) + " @ " + from.toFixed(2) + "s." + note });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  // Impor media ke bin lalu pilih, agar tinggal diseret ke slot di panel Properties
  // Hanya membaca: nilai slot media dan item yang terpilih di panel Project
  $.global.nugrahaveProbeMedia = function (payloadJson) {
    try {
      var data = JSON.parse(payloadJson);
      var seq = getActiveSequence();
      var selection = seq ? seq.getSelection() : null;
      if (!selection || !selection.length) return toJson({ ok: false, error: "Pilih klip MOGRT di Timeline." });
      var prop = selection[0].components[data.componentIndex].properties[data.propertyIndex];
      var picked = [], items = [];
      try { picked = app.getCurrentProjectViewSelection() || []; } catch (_) {}
      for (var i = 0; i < picked.length; i++) {
        var info = { name: String(picked[i].name), nodeId: String(picked[i].nodeId), treePath: String(picked[i].treePath) };
        try { info.mediaPath = String(picked[i].getMediaPath()); } catch (_) {}
        items.push(info);
      }
      return toJson({ ok: true, version: String(app.version), value: String(prop.getValue()), items: items });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  $.global.nugrahaveImportMedia = function (payloadJson) {
    try {
      var path = JSON.parse(payloadJson).path;
      if (!path) {
        var picked = File.openDialog("Pilih gambar atau video");
        if (!picked) return toJson({ ok: false, cancelled: true });
        path = picked.fsName;
      }
      var bin = findOrCreateBin("Nugrahave Media");
      if (!app.project.importFiles([path], true, bin, false)) return toJson({ ok: false, error: "Impor gagal." });
      var item = bin.children[bin.children.numItems - 1];
      try { item.select(); } catch (_) {}
      return toJson({ ok: true, name: item.name });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  $.global.nugrahaveListFx = function () {
    try {
      app.enableQE();
      var toList = function (list) {
        var out = [];
        for (var i = 0; i < list.length; i++) out.push(String(list[i]));
        return out;
      };
      return toJson({ ok: true, effects: toList(qe.project.getVideoEffectList()), transitions: toList(qe.project.getVideoTransitionList()) });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  // Item QE menghitung celah kosong sebagai item, jadi cocokkan lewat waktu mulai
  function findQeClip(qeTrack, startTicks) {
    for (var i = 0; i < qeTrack.numItems; i++) {
      var item = qeTrack.getItemAt(i);
      if (item && item.type !== "Empty" && String(item.start.ticks) === String(startTicks)) return item;
    }
    return null;
  }

  $.global.nugrahaveApplyFx = function (payloadJson) {
    try {
      var data = JSON.parse(payloadJson);
      var seq = getActiveSequence();
      var selection = seq ? seq.getSelection() : null;
      if (!selection || !selection.length) return toJson({ ok: false, error: "Pilih klip video di Timeline." });
      app.enableQE();
      var qeSeq = qe.project.getActiveSequence();
      var fx = data.kind === "transition"
        ? qe.project.getVideoTransitionByName(data.name)
        : qe.project.getVideoEffectByName(data.name);
      if (!fx) return toJson({ ok: false, error: "Efek tidak ditemukan." });
      var count = 0;
      for (var s = 0; s < selection.length; s++) {
        for (var t = 0; t < seq.videoTracks.numTracks; t++) {
          var clips = seq.videoTracks[t].clips;
          for (var c = 0; c < clips.numItems; c++) {
            if (clips[c].nodeId !== selection[s].nodeId) continue;
            var target = findQeClip(qeSeq.getVideoTrackAt(t), clips[c].start.ticks);
            if (!target) continue;
            if (data.kind === "transition") target.addTransition(fx, data.atStart);
            else target.addVideoEffect(fx);
            count++;
          }
        }
      }
      if (!count) return toJson({ ok: false, error: "Tidak ada klip video yang cocok." });
      return toJson({ ok: true, count: count });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  $.global.nugrahaveApplyPreset = function (payloadJson) {
    try {
      var payload = JSON.parse(payloadJson);
      var seq = getActiveSequence();
      if (!seq) return toJson({ ok: false, error: "Tidak ada Sequence aktif." });
      if (!payload.assetPath) return toJson({ ok: false, error: "Preset belum memiliki file aset." });

      var assetPath = String(payload.assetPath);
      var lowerPath = assetPath.toLowerCase();
      var playerPos = seq.getPlayerPosition();
      var timeSec = playerPos.seconds;
      var ticks = playerPos.ticks;

      if (lowerPath.indexOf(".mogrt") !== -1) {
        var endSec = timeSec + (Number(payload.duration) || 10);
        var trackIdx = findVideoTrack(seq, timeSec, endSec, false);
        if (trackIdx < 0) return toJson({ ok: false, error: NO_TRACK });
        var audioIdx = findAudioTrack(seq, timeSec, endSec);
        if (audioIdx < 0) return toJson({ ok: false, error: NO_AUDIO });
        var mgtItem = null;
        try { mgtItem = seq.importMGT(assetPath, ticks, trackIdx, audioIdx); } catch (_) {}
        if (mgtItem) {
          return toJson({ ok: true, message: "MOGRT dipasang di V" + (trackIdx + 1) + " @ " + timeSec.toFixed(2) + "s." });
        }
        return toJson({ ok: false, error: "importMGT gagal (cek apakah file MOGRT valid)." });
      }

      var targetBin = findOrCreateBin("Nugrahave Presets");
      var beforeCount = targetBin.children.numItems;
      var imported = app.project.importFiles([assetPath], true, targetBin, false);
      if (!imported) return toJson({ ok: false, error: "Gagal mengimpor file aset ke project." });

      var clipItem = targetBin.children.numItems > beforeCount
        ? targetBin.children[targetBin.children.numItems - 1]
        : null;
      if (!clipItem) return toJson({ ok: false, error: "Item hasil import tidak ditemukan di bin." });

      var clipSec = 10;
      try { clipSec = clipItem.getOutPoint().seconds - clipItem.getInPoint().seconds || 10; } catch (_) {}
      var trackIdx2 = findVideoTrack(seq, timeSec, timeSec + clipSec, true);
      if (trackIdx2 < 0) return toJson({ ok: false, error: NO_TRACK });
      seq.videoTracks[trackIdx2].overwriteClip(clipItem, timeSec);
      return toJson({ ok: true, message: "Preset dipasang di V" + (trackIdx2 + 1) + " @ " + timeSec.toFixed(2) + "s." });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  $.global.nugrahaveGetSelectionSignature = function () {
    try {
      var seq = getActiveSequence();
      if (!seq) return "NO_SEQ";
      var sel = seq.getSelection();
      if (!sel || sel.length === 0) return "NONE";
      var c = sel[0];
      var compCount = c.components ? c.components.numItems : 0;
      var startSec = c.start ? c.start.seconds : 0;
      return String(c.name || "") + "|" + compCount + "|" + startSec.toFixed(3);
    } catch (e) {
      return "ERR";
    }
  };

  $.global.nugrahaveGetSelectedEffects = function () {
    try {
      var seq = getActiveSequence();
      if (!seq) return toJson({ ok: false, error: "Tidak ada Sequence aktif." });

      var selection = seq.getSelection();
      if (!selection || selection.length === 0) {
        return toJson({ ok: true, signature: "NONE", clipName: null, isMogrt: false, components: [] });
      }

      var clip = selection[0];
      var comps = [];
      var isMogrt = false;

      if (clip.components) {
        for (var i = 0; i < clip.components.numItems; i++) {
          var comp = clip.components[i];
          var match = String(comp.matchName || "");
          var compName = String(comp.displayName || ("Component " + i));
          var isGraphicComp = (
            match.indexOf("AE.Mogrt") !== -1 ||
            match.indexOf("Graphic") !== -1 ||
            compName === "Graphic Parameters" ||
            compName === "Essential Graphics"
          );
          if (isGraphicComp) isMogrt = true;

          var props = [];
          var currentGroup = "General";
          if (comp.properties) {
            for (var p = 0; p < comp.properties.numItems; p++) {
              var norm = normalizeProperty(comp.properties[p], p);
              if (!norm) continue;
              if (norm.kind === "group_header") {
                currentGroup = norm.displayName;
                continue;
              }
              if (norm.kind === "media") currentGroup = norm.displayName;
              norm.groupName = currentGroup;
              props.push(norm);
            }
          }

          comps.push({
            index: i,
            displayName: isGraphicComp ? "Templates (MOGRT)" : compName,
            isGraphicComp: isGraphicComp,
            matchName: match,
            properties: props
          });
        }
      }

      return toJson({
        ok: true,
        signature: String(clip.name || "") + "|" + comps.length,
        clipName: clip.name || "Selected Clip",
        isMogrt: isMogrt,
        components: comps
      });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  $.global.nugrahaveSetEffectProperty = function (payloadJson) {
    try {
      var data = JSON.parse(payloadJson);
      var seq = getActiveSequence();
      if (!seq) return toJson({ ok: false, error: "Tidak ada Sequence aktif." });

      var selection = seq.getSelection();
      if (!selection || selection.length === 0) return toJson({ ok: false, error: "Pilih minimal satu klip di timeline." });

      var clip = selection[0];
      var comp = clip.components[data.componentIndex];
      if (!comp) return toJson({ ok: false, error: "Component tidak ditemukan." });

      var prop = comp.properties[data.propertyIndex];
      if (!prop) return toJson({ ok: false, error: "Property tidak ditemukan." });

      var val = data.value;
      if (data.kind === "color" && val && typeof val === "object") {
        if (typeof prop.setColorValue === "function") prop.setColorValue(255, val.r, val.g, val.b, true);
        else prop.setValue([255, val.r, val.g, val.b], true);
      } else if (data.kind === "mogrt_text") {
        try {
          var currentRaw = prop.getValue();
          if (typeof currentRaw === "string" && trimStr(currentRaw).charAt(0) === "{") {
            var parsed = JSON.parse(currentRaw);
            if (parsed) {
              if (data.field === "fontSize") parsed.fontSizeEditValue = [Number(val) || 50];
              else if (data.field === "font") parsed.fontEditValue = [String(val)];
              else if (data.field === "fontStyle") parsed.fontStyleEditValue = [String(val)];
              else if (data.field === "bold") parsed.fontFSBoldValue = [Boolean(val)];
              else if (data.field === "italic") parsed.fontFSItalicValue = [Boolean(val)];
              else if (data.field === "allCaps") parsed.fontFSAllCapsValue = [Boolean(val)];
              else if (data.field === "smallCaps") parsed.fontFSSmallCapsValue = [Boolean(val)];
              else {
                var newText = String(val).replace(/\r?\n/g, "\r");
                parsed.textEditValue = parsed.textEditValue instanceof Array ? newText.split("\r") : newText;
                if (parsed.fontTextRunLength) parsed.fontTextRunLength = [newText.length];
              }
              prop.setValue(JSON.stringify(parsed), true);
              return toJson({ ok: true });
            }
          }
        } catch (_) {}
        if (data.field !== "text") {
          return toJson({ ok: false, error: "Format teks MOGRT tidak terbaca; gaya tidak diubah." });
        }
        prop.setValue(String(val), true);
      } else {
        prop.setValue(val, true);
      }
      return toJson({ ok: true });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  // ---- Riwayat undo/redo: perubahan lewat skrip tidak tercatat di undo Premiere
  var undoStack = [], redoStack = [];

  function readProp(prop) {
    try {
      if (typeof prop.getColorValue === "function") {
        var argb = prop.getColorValue();
        if (argb && argb.length === 4) return { color: [argb[0], argb[1], argb[2], argb[3]] };
      }
    } catch (_) {}
    return { value: prop.getValue() };
  }

  function writeProp(prop, saved) {
    if (saved.color) prop.setColorValue(saved.color[0], saved.color[1], saved.color[2], saved.color[3], true);
    else prop.setValue(saved.value, true);
  }

  var setProperty = $.global.nugrahaveSetEffectProperty;
  $.global.nugrahaveSetEffectProperty = function (payloadJson) {
    var entry = null, prop = null;
    try {
      var data = JSON.parse(payloadJson);
      var clip = getActiveSequence().getSelection()[0];
      prop = clip.components[data.componentIndex].properties[data.propertyIndex];
      entry = { group: data.group, clip: clip.nodeId, comp: data.componentIndex, prop: data.propertyIndex, before: readProp(prop), time: new Date().getTime() };
    } catch (_) {}
    var result = setProperty(payloadJson);
    if (entry) {
      try {
        entry.after = readProp(prop);
        var last = undoStack[undoStack.length - 1];
        // Geseran beruntun pada parameter yang sama dihitung satu langkah
        if (last && last.clip === entry.clip && last.comp === entry.comp && last.prop === entry.prop && entry.time - last.time < 1000) {
          last.after = entry.after;
          last.time = entry.time;
        } else {
          undoStack.push(entry);
          if (undoStack.length > 100) undoStack.shift();
        }
        redoStack = [];
      } catch (_) {}
    }
    return result;
  };

  function findClipById(seq, nodeId) {
    for (var t = 0; t < seq.videoTracks.numTracks; t++) {
      var clips = seq.videoTracks[t].clips;
      for (var i = 0; i < clips.numItems; i++) {
        if (clips[i].nodeId === nodeId) return clips[i];
      }
    }
    return null;
  }

  $.global.nugrahaveHistory = function (direction) {
    try {
      var from = direction === "redo" ? redoStack : undoStack;
      var to = direction === "redo" ? undoStack : redoStack;
      if (!from.length) return toJson({ ok: false, error: "Tidak ada perubahan untuk di-" + direction + "." });
      var entry = from[from.length - 1];
      var clip = findClipById(getActiveSequence(), entry.clip);
      if (!clip) return toJson({ ok: false, error: "Klipnya tidak ada di sequence aktif." });
      // Perubahan satu kelompok (mis. dua parameter Blend Mode) dibatalkan bersamaan
      var group = entry.group;
      do {
        entry = from[from.length - 1];
        writeProp(clip.components[entry.comp].properties[entry.prop], direction === "redo" ? entry.after : entry.before);
        from.pop();
        entry.time = 0;
        to.push(entry);
      } while (group && from.length && from[from.length - 1].group === group);
      return toJson({ ok: true });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  // ---- Ukuran frame & sumber, untuk menampilkan Position/Anchor Point dalam piksel
  var getEffects = $.global.nugrahaveGetSelectedEffects;
  $.global.nugrahaveGetSelectedEffects = function () {
    var raw = getEffects.apply(this, arguments);
    try {
      var res = JSON.parse(raw);
      var seq = getActiveSequence();
      var frame = { width: Number(seq.frameSizeHorizontal), height: Number(seq.frameSizeVertical) };
      try {
        var meta = seq.getSelection()[0].projectItem.getProjectMetadata();
        var size = /VideoInfo>\s*(\d+)\s*x\s*(\d+)/.exec(meta);
        if (size) { frame.sourceWidth = Number(size[1]); frame.sourceHeight = Number(size[2]); }
      } catch (_) {}
      res.frame = frame;
      return toJson(res);
    } catch (e) {
      return raw;
    }
  };
})();
