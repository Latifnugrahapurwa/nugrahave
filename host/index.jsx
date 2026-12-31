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
      return toJson({ ok: true, name: new File(path).name });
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
          if (seq.videoTracks[t].isLocked() || selection[s].mediaType === "Audio") continue;
          var clips = seq.videoTracks[t].clips;
          for (var c = 0; c < clips.numItems; c++) {
            if (clips[c].nodeId !== selection[s].nodeId) continue;
            var target = findQeClip(qeSeq.getVideoTrackAt(t), clips[c].start.ticks);
            if (!target) continue;
            var response = data.kind === "transition" ? target.addTransition(fx, data.atStart) : target.addVideoEffect(fx);
            if (response !== false) count++;
          }
        }
      }
      if (!count) return toJson({ ok: false, error: "Tidak ada klip video yang cocok." });
      return toJson({ ok: true, count: count });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  function availableAt(tracks,start,end){
    for(var i=tracks.numTracks-1;i>=0;i--){
      var t=tracks[i],groups=[t.clips,t.transitions],clear=true;
      if(lockState(t)||(t.isMuted && t.isMuted()))continue;
      for(var g=0;g<groups.length && clear;g++){
        var items=groups[g];
        if(!items){if(g===0)clear=false;continue;}
        for(var j=0;j<items.numItems;j++){
          var clip=items[j];
          if(clip.end && clip.end.seconds<=start)continue;
          if(clip.start && clip.start.seconds>=end)continue;
          clear=false;break;
        }
      }
      if(clear)return i;
    }
    return -1;
  }

  $.global.nugrahaveApplyPreset = function (payloadJson) {
    try {
      var request = JSON.parse(payloadJson), file = request.assetPath;
      var seq = getActiveSequence();
      if (!seq || !file || !(new File(file)).exists || !/\.mogrt$/i.test(file))
        throw Error("Periksa sequence aktif dan file MOGRT.");
      var pos = seq.getPlayerPosition();
      if($.global.nugrahaveGuard)throw Error("Sesi drag belum selesai.");
      var duration=Number(request.duration),known=duration>0 && isFinite(duration) && typeof request.audio==="boolean";
      var unit=Number(seq.timebase);
      if(known && unit>0)duration=Math.ceil(duration*254016000000/unit)*unit/254016000000;
      var end=known?pos.seconds+duration:Infinity;
      var v=availableAt(seq.videoTracks,pos.seconds,end);
      var silent=known && request.audio===false;
      var a=silent?0:availableAt(seq.audioTracks,pos.seconds,end);
      if(v<0 || a<0)throw Error("Tidak ada ruang "+(v<0?"video":"audio")+" di playhead"+
        (known?" untuk "+duration.toFixed(3)+" detik.":" hingga akhir karena durasi tidak terbaca."));
      var token=toJson([scope(seq),String(pos.ticks),file,v,a,known?duration:0,silent,
        seq.videoTracks[v].id,silent?null:seq.audioTracks[a].id]);
      if (request.preview) return toJson({ok:true,token:token,video:v+1,audio:a+1,time:pos.seconds});
      if (request.token !== token) throw Error("Sequence, playhead atau track berubah. Coba lagi.");
      var item = seq.importMGT(file, pos.ticks, v, a);
      if (!item) throw Error("Premiere gagal memasang MOGRT.");
      return toJson({ok:true, message:"MOGRT dipasang di V" + (v+1) + " pada " + pos.seconds.toFixed(2) + " detik."});
    } catch (e) { return toJson({ok:false, error:e.toString()}); }
  };

  function lockState(track) {
    var state = track.isLocked();
    if (state === true || state === 1) return true;
    if (state === false || state === 0) return false;
    throw Error("Status kunci tidak dapat dibaca.");
  }

  function stamp(file) {
    var f=new File(file);
    if(!f.exists || !/\.mogrt$/i.test(file))throw Error("File MOGRT tidak tersedia.");
    return String(f.length)+"@"+String(f.modified.getTime());
  }
  function emptyLane(track) {
    return track.clips && track.clips.numItems === 0 &&
      track.transitions && track.transitions.numItems === 0;
  }

  function singleProject() {
    if (!app.projects || app.projects.numProjects !== 1)
      throw Error("Buka hanya satu project untuk drag MOGRT.");
    var seq = getActiveSequence();
    if (!seq || !seq.sequenceID) throw Error("Aktifkan timeline tujuan.");
    return seq;
  }

  function releaseLanes(session) {
    var failed = [], names = [];
    for (var i = session.changed.length - 1; i >= 0; i--) {
      var ref = session.changed[i];
      try {
        if (ref.track.id !== ref.id) throw Error("Track berubah.");
        if (lockState(ref.track)) ref.track.setLocked(0);
        if (lockState(ref.track)) throw Error("Masih terkunci.");
      } catch (_) { failed.push(ref); names.push(ref.label); }
    }
    session.changed = failed;
    session.closed = true;
    if (!failed.length) $.global.nugrahaveGuard = null;
    return names.join(", ");
  }

  function sameSource(clip, file) {
    try {
      var actual = clip.projectItem.getMediaPath();
      return !!actual && new File(actual).fsName === new File(file).fsName;
    } catch (_) { return false; }
  }

  function prepareLanes(session) {
    var seq = singleProject(), sequences = app.project.sequences;
    if (!sequences || !(sequences.numSequences > 0)) throw Error("Daftar sequence tidak tersedia.");
    session.scope = scope(seq);
    session.ids=[];
    for(var z=0;z<seq.videoTracks.numTracks;z++) session.ids.push(seq.videoTracks[z].id);
    session.allowed = {};
    session.tracks = [];
    session.audio = -1;
    var candidates = [], visited = false;
    for (var i = 0; i < sequences.numSequences; i++) {
      var current = sequences[i], active = current.sequenceID === seq.sequenceID;
      if (active) visited = true;
      // A silent MOV has no audio. Only the destination needs audio isolation.
      var sets = active ? [current.videoTracks,current.audioTracks] : [current.videoTracks];
      for (var k = 0; k < sets.length; k++) {
        var tracks = sets[k];
        for (var t = 0; t < tracks.numTracks; t++) {
          var track = tracks[t], empty = emptyLane(track), locked = lockState(track);
          if (track.id == null) throw Error("ID track tidak tersedia.");
          var label = current.name + " / " + (k ? "A" : "V") + (t+1);
          if (active && empty && !locked && !track.isMuted()) {
            if (k) session.audio = t;
            else { session.allowed["v"+t] = track.id; candidates.push("V"+(t+1)); }
          }
          var ref = {track:track, id:track.id, label:label, protect:!empty};
          session.tracks.push(ref);
          if (!empty && !locked) {
            if (!track.setLocked) throw Error("Track.setLocked tidak tersedia pada host.");
            ref.change = true;
          }
        }
      }
    }
    if (!visited || !session.ids.length || (session.sound && session.audio < 0))
      throw Error("Siapkan satu track video dan satu audio kosong, aktif dan tidak terkunci.");
    if(!candidates.length)candidates.push("atas V"+session.ids.length);
    if(session.sound)session.audioId = seq.audioTracks[session.audio].id;
    else session.audio=0;
    for (var j = 0; j < session.tracks.length; j++) {
      var item = session.tracks[j];
      if (item.change) {
        session.changed.push(item);
        item.track.setLocked(1);
      }
    }
    checkLanes(session);
    for (var n = 0; n < session.tracks.length; n++) {
      var refCheck = session.tracks[n];
      if (!refCheck.protect && !emptyLane(refCheck.track))
        throw Error("Isi timeline berubah selama pemeriksaan.");
    }
    return {ok:true, lanes:candidates.join(", "), changed:session.changed.length, name:String(seq.name)};
  }

  function checkLanes(session) {
    var seq = singleProject();
    if (scope(seq) !== session.scope || session.closed) throw Error("Sequence atau sesi berubah.");
    for (var i = 0; i < session.tracks.length; i++) {
      var ref = session.tracks[i];
      if (ref.track.id !== ref.id || (ref.protect && !lockState(ref.track)))
        throw Error("Kunci atau struktur track berubah.");
    }
    var count=session.ids.length;
    if(seq.videoTracks.numTracks<count || seq.videoTracks.numTracks>count+1)throw Error("Struktur video berubah.");
    for(var v=0;v<count;v++){
      if(seq.videoTracks[v].id!==session.ids[v] || (seq.videoTracks.numTracks>count && seq.videoTracks[count].id===session.ids[v]))
        throw Error("Urutan track berubah.");
    }
    if(!session.sound)return seq;
    var audio = seq.audioTracks[session.audio];
    if (!audio || audio.id !== session.audioId || lockState(audio) || audio.isMuted() || !emptyLane(audio))
      throw Error("Track audio tidak lagi kosong.");
    return seq;
  }

  function finishCursor(session) {
    var seq = checkLanes(session), hit = null;
    for (var v = 0; v < seq.videoTracks.numTracks; v++) {
      var track = seq.videoTracks[v];
      if (track.id==null || (v!==session.ids.length && session.allowed["v"+v] !== track.id) || lockState(track) || track.isMuted()) continue;
      if (track.clips.numItems !== 1 || track.transitions.numItems !== 0) continue;
      var clip = track.clips[0];
      if (!sameSource(clip, session.file)) continue;
      if (hit) throw Error("Lebih dari satu penanda. Periksa timeline.");
      hit = {clip:clip, track:track, index:v, ticks:String(clip.start.ticks)};
    }
    if (!hit) return {ok:false,waiting:true};
    if (!/^[0-9]+$/.test(hit.ticks)) throw Error("Posisi drop tidak valid.");
    // Never ripple, delete a bin, remove an unrelated item, or guess a time.
    hit.clip.remove(false,false);
    if (!emptyLane(hit.track)) throw Error("Penanda tidak dapat dilepas.");
    if (!(new File(session.asset)).exists) throw Error("File MOGRT tidak ditemukan.");
    checkLanes(session);
    if(seq.videoTracks[hit.index].id!==hit.track.id || lockState(hit.track) || hit.track.isMuted() || !emptyLane(hit.track) ||
        stamp(session.asset)!==session.stamp) throw Error("Target atau MOGRT berubah.");
    var item = seq.importMGT(session.asset, hit.ticks, hit.index, session.audio);
    if (!item) throw Error("Premiere gagal mengimpor MOGRT.");
    if (String(item.start.ticks) !== hit.ticks || hit.track.clips.numItems !== 1 ||
        hit.track.clips[0].nodeId !== item.nodeId)
      throw Error("Premiere menempatkan grafik di posisi berbeda. Periksa timeline sebelum mengulang.");
    return {ok:true,placed:true,video:hit.index+1,ticks:hit.ticks,seconds:item.start.seconds};
  }

  $.global.nugrahaveCursor = function (payload) {
    var session = $.global.nugrahaveGuard, result, req;
    try { req = JSON.parse(payload); }
    catch (_) { return toJson({ok:false,error:"Permintaan drag tidak valid."}); }
    if (req.action === "status") return toJson({ok:true,owner:session ? session.id : ""});
    if (req.action === "arm") {
      if (session) return toJson({ok:false,error:"Pulihkan sesi drag sebelumnya dahulu."});
      if (!/^[0-9a-f]{24}$/.test(req.id) || !/\.mogrt$/i.test(req.asset) ||
          !(new File(req.asset)).exists || !(new File(req.file)).exists ||
          typeof req.sound!=="boolean" || !/^NV_Duration_[0-9]+\.mov$/.test(new File(req.file).name))
        return toJson({ok:false,error:"Berkas drag tidak valid."});
      session = {id:req.id,asset:req.asset,file:req.file,changed:[]};
      $.global.nugrahaveGuard = session;
      try { session.sound=req.sound;session.stamp=stamp(req.asset);return toJson(prepareLanes(session)); }
      catch (e) { result = {ok:false,error:e.toString()}; }
    } else {
      if (!session || session.id !== req.id) return toJson({ok:false,error:"Sesi drag tidak cocok."});
      try {
        if (req.action === "finish") {
          result = finishCursor(session);
          if (result.waiting && !req.last) return toJson(result);
          if (result.waiting) result = {ok:false,error:"Drop dibatalkan atau penanda tidak ditemukan. Periksa Timeline dan Project."};
        } else result = {ok:true,cancelled:true};
      } catch (err) { result = {ok:false,error:err.toString()}; }
    }
    var failed = releaseLanes(session);
    if (failed) result.recovery = failed;
    return toJson(result);
  };

  function scope(seq) {
    var id = app.project.documentID || app.project.path;
    if (!id || !seq || !seq.sequenceID) throw Error("Simpan project dan aktifkan sequence.");
    return toJson([String(id), String(seq.sequenceID)]);
  }

  function identity(seq, clip) {
    if (clip.nodeId == null || clip.nodeId === "") throw Error("ID klip tidak tersedia.");
    var shape = [];
    for (var i = 0; i < clip.components.numItems; i++) {
      var c = clip.components[i], fields = [];
      if (c.properties) for (var j = 0; j < c.properties.numItems; j++)
        fields.push(String(c.properties[j].displayName));
      shape.push([String(c.matchName), String(c.displayName), fields]);
    }
    return toJson([scope(seq), String(clip.nodeId), String(clip.mediaType), shape]);
  }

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
        target: identity(seq, clip),
        signature: String(clip.name || "") + "|" + comps.length,
        clipName: clip.name || "Selected Clip",
        isMogrt: isMogrt,
        components: comps
      });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  function lockedItems(seq) {
    var blocked = {}, sets = [seq.videoTracks, seq.audioTracks];
    for (var k = 0; k < sets.length; k++) {
      for (var t = 0; t < sets[k].numTracks; t++) {
        var track = sets[k][t];
        if (!track.isLocked()) continue;
        for (var i = 0; i < track.clips.numItems; i++)
          blocked["id:" + track.clips[i].nodeId] = true;
      }
    }
    return blocked;
  }

  function checkWritable(clip, prop, blocked) {
    if (blocked["id:" + clip.nodeId]) throw Error("Track terkunci.");
    if (prop.isTimeVarying && prop.isTimeVarying()) throw Error("Parameter memakai keyframe. Edit melalui Premiere.");
  }

  function setProperty(prop, data) {
    try {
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
        } catch (parseError) { throw parseError; }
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


  function readProp(prop, isColor) {
    if (isColor) try {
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

  var histories = {};
  function history(seq) {
    var key = scope(seq);
    if (!histories[key]) histories[key] = {undo:[], redo:[]};
    return histories[key];
  }

  function same(a, b) { return toJson(a) === toJson(b); }

  $.global.nugrahaveSetEffectProperty = function (payloadJson) {
    try {
      var data = JSON.parse(payloadJson), seq = getActiveSequence();
      var clip = seq.getSelection()[0];
      if (!clip || identity(seq, clip) !== data.target) throw Error("Pilihan berubah. Tekan Sync.");
      var prop = clip.components[data.componentIndex].properties[data.propertyIndex];
      checkWritable(clip, prop, lockedItems(seq));
      var before = readProp(prop, data.kind === "color"), h = history(seq);
      var result = setProperty(prop, data);
      if (!JSON.parse(result).ok) return result;
      var after = readProp(prop, before.color);
      if (same(before, after)) return result;
      var last = h.undo[h.undo.length - 1], time = new Date().getTime();
      if (!data.group && last && !last.group && last.target === data.target &&
          last.comp === data.componentIndex && last.prop === data.propertyIndex &&
          last.field === data.field && time - last.time < 1000 && same(last.after, before)) {
        last.after = after;
        last.time = time;
        if (same(last.before, after)) h.undo.pop();
      } else {
        h.undo.push({target:data.target, id:String(clip.nodeId), media:String(clip.mediaType),
          comp:data.componentIndex, prop:data.propertyIndex, field:data.field, group:data.group,
          before:before, after:after, time:time});
        while (h.undo.length > 100) {
          var old = h.undo.shift();
          while (old.group && h.undo.length && h.undo[0].group === old.group) h.undo.shift();
        }
      }
      h.redo = [];
      return result;
    } catch (e) { return toJson({ok:false, error:e.toString()}); }
  };

  // A style contains only explicit fields. Source text itself stays on each clip.
  function styleFields(clip) {
    var result = [], components = clip.components;
    for (var c = 0; c < components.numItems; c++) {
      var comp = components[c], props = comp.properties;
      if (!props) continue;
      for (var i = 0; i < props.numItems; i++) {
        var prop = props[i];
        try {
          if (prop.isTimeVarying && prop.isTimeVarying()) continue;
          var norm = normalizeProperty(prop, i);
          if (!norm || norm.displayName === "Blend Mode") continue;
          var prefix = [c, String(comp.matchName || comp.displayName), i, String(prop.displayName), norm.kind];
          var label = comp.displayName + " / " + norm.displayName;
          if (norm.kind === "mogrt_text") {
            var raw = JSON.parse(prop.getValue());
            var keys = ["fontEditValue","fontSizeEditValue","fontStyleEditValue","fontFSBoldValue","fontFSItalicValue","fontFSAllCapsValue","fontFSSmallCapsValue"];
            for (var n = 0; n < keys.length; n++) {
              var key = keys[n];
              if (raw[key] instanceof Array && raw[key].length === 1)
                result.push({media:String(clip.mediaType),key:toJson(prefix.concat(key)), label:label+" / "+key.replace(/EditValue|Value/g,""),
                  comp:c, prop:i, field:key, value:raw[key][0]});
            }
          } else if (norm.kind === "number" || norm.kind === "boolean" || norm.kind === "point2d" || norm.kind === "color") {
            var saved = readProp(prop, norm.kind === "color");
            if (norm.kind === "color" && !saved.color) continue;
            result.push({media:String(clip.mediaType),key:toJson(prefix),label:label,comp:c,prop:i,value:saved.color || saved.value,color:!!saved.color});
          }
        } catch (_) {}
      }
    }
    return result;
  }

  $.global.nugrahaveStyle = function (payload) {
    try {
      var req = JSON.parse(payload), seq = getActiveSequence(), sel = seq && seq.getSelection();
      if (!sel || !sel.length) throw Error("Pilih klip di timeline.");
      if (req.action === "capture") return toJson({ok:true, name:sel[0].name, fields:styleFields(sel[0])});
      var blocked = lockedItems(seq);
      var wanted = {}, steps = [], targets = [], matched = 0, skipped = 0;
      for (var w = 0; w < req.fields.length; w++) wanted[req.fields[w].key] = req.fields[w];
      for (var s = 0; s < sel.length; s++) {
        var clip = sel[s], target = identity(seq, clip), fields = styleFields(clip), plan = {}, hits = 0;
        targets.push(target);
        if (blocked["id:" + clip.nodeId]) { skipped += req.fields.length; continue; }
        for (var f = 0; f < fields.length; f++) {
          var field = fields[f], source = wanted[field.key];
          if (!source || (source.media && field.media !== source.media) || typeof field.value !== typeof source.value) continue;
          var id = field.comp + "/" + field.prop;
          var prop = clip.components[field.comp].properties[field.prop];
          if (!plan[id]) {
            var before = readProp(prop,field.color);
            plan[id] = {target:target,id:String(clip.nodeId),media:String(clip.mediaType),comp:field.comp,
              prop:field.prop,before:before,after:JSON.parse(toJson(before)),time:0};
          }
          var next = plan[id].after;
          if (field.field) {
            var obj = JSON.parse(next.value);
            obj[field.field] = [source.value];
            next.value = toJson(obj);
          } else if (field.color) next.color = source.value;
          else next.value = source.value;
          hits++;
        }
        if (hits) matched++;
        skipped += req.fields.length - hits;
        for (var k in plan) if (plan.hasOwnProperty(k) && !same(plan[k].before,plan[k].after))
          steps.push({prop:clip.components[plan[k].comp].properties[plan[k].prop],entry:plan[k]});
      }
      var entries = [];
      for (var i = 0; i < steps.length; i++) entries.push(steps[i].entry);
      var token = toJson([targets,entries]);
      if (req.action === "preview") return toJson({ok:true,token:token,count:steps.length,matched:matched,total:sel.length,skipped:skipped});
      if (req.action !== "apply" || req.token !== token) throw Error("Pilihan atau nilai berubah. Periksa ulang.");
      if (!steps.length) return toJson({ok:true,count:0});
      var h = history(seq), group = "style-" + new Date().getTime() + "-" + Math.random();
      try {
        for (var j = 0; j < steps.length; j++) {
          var entry = entries[j];
          entry.group = group;
          writeProp(steps[j].prop,entry.after);
          if (!same(readProp(steps[j].prop,entry.before.color),entry.after)) throw Error("Nilai ditolak Premiere.");
        }
      } catch (e) {
        var restored = true;
        for (; j >= 0; j--) {
          try {
            writeProp(steps[j].prop,entries[j].before);
            if (!same(readProp(steps[j].prop,entries[j].before.color),entries[j].before)) restored=false;
          } catch (_) { restored=false; }
        }
        throw Error(restored ? "Batch dibatalkan. Nilai dipulihkan." : "Pemulihan belum lengkap. Periksa klip.");
      }
      for (var z = 0; z < entries.length; z++) h.undo.push(entries[z]);
      while (h.undo.length > 100 && h.undo[0].group !== group) {
        var old = h.undo.shift();
        while (old.group && h.undo.length && h.undo[0].group === old.group) h.undo.shift();
      }
      h.redo = [];
      return toJson({ok:true,count:steps.length});
    } catch (e) { return toJson({ok:false,error:e.toString()}); }
  };

  function findClip(seq, entry) {
    var sets = [seq.videoTracks, seq.audioTracks];
    for (var k = 0; k < sets.length; k++) {
      var tracks = sets[k];
      for (var t = 0; t < tracks.numTracks; t++) {
        var clips = tracks[t].clips;
        for (var i = 0; i < clips.numItems; i++) {
          var clip = clips[i];
          if (String(clip.nodeId) === entry.id && String(clip.mediaType) === entry.media &&
              identity(seq, clip) === entry.target) return clip;
        }
      }
    }
    throw Error("Klip atau susunan efek berubah. Tekan Sync.");
  }

  $.global.nugrahaveHistory = function (direction) {
    try {
      var seq = getActiveSequence(), h = history(seq), redo = direction === "redo";
      var from = redo ? h.redo : h.undo, to = redo ? h.undo : h.redo;
      if (!from.length) throw Error("Riwayat " + direction + " kosong.");
      var blocked = lockedItems(seq);
      var top = from[from.length - 1], clip, currentTarget = null, steps = [];
      for (var i = from.length - 1; i >= 0; i--) {
        var entry = from[i];
        if (entry !== top && (!top.group || entry.group !== top.group)) break;
        if (currentTarget !== entry.target) {
          clip = findClip(seq, entry);
          currentTarget = entry.target;
        }
        var prop = clip.components[entry.comp].properties[entry.prop];
        checkWritable(clip, prop, blocked);
        var now = readProp(prop, entry.before.color);
        if (!same(now, redo ? entry.before : entry.after)) throw Error("Nilai berubah di luar panel. Riwayat tidak diterapkan.");
        steps.push({prop:prop, now:now, next:redo ? entry.after : entry.before});
      }
      try {
        for (var j = 0; j < steps.length; j++) {
          writeProp(steps[j].prop, steps[j].next);
          if (!same(readProp(steps[j].prop, steps[j].now.color), steps[j].next)) throw Error("Perubahan ditolak Premiere.");
        }
      } catch (failure) {
        for (; j >= 0; j--) try { writeProp(steps[j].prop, steps[j].now); } catch (_) {}
        throw failure;
      }
      for (var n = 0; n < steps.length; n++) {
        var moved = from.pop();
        moved.time = 0;
        to.push(moved);
      }
      return toJson({ok:true});
    } catch (e) { return toJson({ok:false, error:e.toString()}); }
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
