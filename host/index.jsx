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

  // Never insert a temporary clip or change the user's track layout.
  function freeTail(tracks, from, above) {
    for (var t = tracks.numTracks - 1; t >= 0; t--) {
      var track = tracks[t], clear = true;
      for (var i = 0; i < track.clips.numItems; i++) {
        if (!(track.clips[i].end.seconds <= from)) { clear = false; break; }
      }
      var transitions = track.transitions;
      if (transitions) for (var j = 0; j < transitions.numItems; j++) {
        if (!(transitions[j].end.seconds <= from)) { clear = false; break; }
      }
      if (!clear && above) break;
      if (clear && !track.isLocked() && (!track.isMuted || !track.isMuted())) return t;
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
      var v = freeTail(seq.videoTracks, pos.seconds, true);
      var a = freeTail(seq.audioTracks, pos.seconds, false);
      if (v < 0 || a < 0) throw Error("Siapkan track " + (v < 0 ? "video paling atas" : "audio") +
        " yang aktif, tidak terkunci, dan kosong dari playhead hingga akhir.");
      var token = toJson([scope(seq),String(pos.ticks),file,v,a]);
      if (request.preview) return toJson({ok:true,token:token,video:v+1,audio:a+1,time:pos.seconds});
      if (request.token !== token) throw Error("Sequence, playhead atau track berubah. Coba lagi.");
      var item = seq.importMGT(file, pos.ticks, v, a);
      if (!item) throw Error("Premiere gagal memasang MOGRT.");
      return toJson({ok:true, message:"MOGRT dipasang di V" + (v+1) + " pada " + pos.seconds.toFixed(2) + " detik."});
    } catch (e) { return toJson({ok:false, error:e.toString()}); }
  };

  // The asynchronous CEP bridge must finish locking BEFORE dragstart can
  // expose any media file. The lock owner survives a panel HTML reload.
  function lockState(track) {
    var state = track.isLocked();
    if (state === true || state === 1) return true;
    if (state === false || state === 0) return false;
    throw Error("Status kunci tidak dapat dibaca.");
  }

  // CEP receives dragend after Premiere edits a sequence. Only a disposable
  // clone can receive the still. Never expose an unlocked original video lane.
  function ticks(t) {
    var s = String(t && t.ticks);
    if (!/^[0-9]+$/.test(s)) throw Error("Waktu klip tidak terbaca.");
    return s.replace(/^0+(?=\d)/,"");
  }
  function before(a,b) {
    return a.length === b.length ? a < b : a.length < b.length;
  }
  function ranges(track) {
    var rows = [], groups = [track.clips,track.transitions];
    for (var k=0;k<2;k++) {
      var items=groups[k];
      if (!items || !(items.numItems>=0)) throw Error("Isi track tidak terbaca.");
      for (var i=0;i<items.numItems;i++) {
        var item=items[i], start=ticks(item.start), end=ticks(item.end);
        if (!before(start,end)) throw Error("Durasi klip tidak valid.");
        rows.push([start,end,k,String(item.nodeId)]);
      }
    }
    return rows;
  }
  function clearRange(rows,start,end) {
    for (var i=0;i<rows.length;i++)
      if (before(rows[i][0],end) && before(start,rows[i][1])) return false;
    return true;
  }
  function snapshot(seq) {
    var sets=[seq.videoTracks,seq.audioTracks], data=[];
    for (var k=0;k<2;k++) {
      var rows=[];
      for (var i=0;i<sets[k].numTracks;i++) {
        var t=sets[k][i];
        if (t.id==null) throw Error("ID track tidak tersedia.");
        rows.push([t.id,lockState(t),!!t.isMuted(),ranges(t)]);
      }
      data.push(rows);
    }
    return toJson(data);
  }
  function sameSource(clip,file) {
    try {
      var actual=clip.projectItem.getMediaPath();
      return !!actual && new File(actual).fsName===new File(file).fsName;
    } catch (_) { return false; }
  }
  function locator(seq,file) {
    var hit=null;
    for(var v=0;v<seq.videoTracks.numTracks;v++) {
      var clips=seq.videoTracks[v].clips;
      for(var j=0;j<clips.numItems;j++) if(sameSource(clips[j],file)) {
        if(hit) throw Error("Penanda ganda. Drop dibatalkan.");
        hit={clip:clips[j],v:v,start:ticks(clips[j].start)};
      }
    }
    return hit;
  }
  function findSeq(id) {
    var seqs=app.project.sequences;
    for(var i=0;i<seqs.numSequences;i++) if(seqs[i].sequenceID===id) return seqs[i];
    return null;
  }
  function sourceOf(s) {
    var src=findSeq(s.src);
    if(!src || scope(src)!==s.scope) throw Error("Project atau sequence asal berubah.");
    return src;
  }
  function openSeq(id) {
    if (!getActiveSequence() || getActiveSequence().sequenceID!==id) app.project.openSequence(id);
    if(!getActiveSequence() || getActiveSequence().sequenceID!==id) throw Error("Gagal membuka sequence.");
  }
  function releaseLanes(s) {
    var failed=[], names=[];
    s.closed=true;
    if(s.temp) {
      try {
        sourceOf(s);
        var tmp=findSeq(s.temp);
        if(tmp) {
          if(tmp.sequenceID===s.src || tmp.projectItem.nodeId!==s.node ||
             (s.tag && tmp.name!==s.tag)) throw Error("Identitas salinan berubah.");
          openSeq(s.src);
          app.project.deleteSequence(tmp);
          if(findSeq(s.temp)) throw Error("Salinan masih ada.");
        }
        s.temp=null;
      } catch (_) { names.push("salinan NV Drop"); }
    }
    for(var i=s.changed.length-1;i>=0;i--) {
      var ref=s.changed[i];
      try {
        if(ref.track.id!==ref.id) throw Error("ID berubah");
        if(lockState(ref.track)) ref.track.setLocked(0);
        if(lockState(ref.track)) throw Error("Terkunci");
      } catch (_) { failed.push(ref); names.push(ref.label); }
    }
    s.changed=failed;
    if(!names.length) $.global.nugrahaveGuard=null;
    return names.join(", ");
  }
  function guard(s) {
    if(s.closed || !app.projects || app.projects.numProjects!==1) throw Error("Sesi drag berubah.");
    var src=sourceOf(s);
    if(snapshot(src)!==s.sealed) throw Error("Isi atau kunci timeline berubah. Drop dibatalkan.");
    for(var i=0;i<s.locks.length;i++) {
      var r=s.locks[i];
      if(r.track.id!==r.id || (!r.released && !lockState(r.track))) throw Error("Kunci track berubah.");
    }
    return src;
  }
  function prepareLanes(s) {
    var p=app.project,src=getActiveSequence(),known={},i,j,t,seq;
    if(!app.projects || app.projects.numProjects!==1 || !src) throw Error("Aktifkan satu project dan sequence.");
    s.scope=scope(src); s.src=src.sequenceID; s.locks=[]; s.allowed={};
    var lanes=[];
    for(i=0;i<src.videoTracks.numTracks;i++) {
      t=src.videoTracks[i];
      if(!lockState(t) && !t.isMuted()) { s.allowed["v"+i]=t.id; lanes.push("V"+(i+1)); }
    }
    if(!lanes.length) throw Error("Tidak ada track video aktif yang terbuka.");
    if(locator(src,s.file)) throw Error("Periksa NV_Cursor.png lama di sequence asal.");
    var original=snapshot(src), count=p.sequences.numSequences;
    for(i=0;i<count;i++) {
      seq=p.sequences[i];
      if(!seq.sequenceID) throw Error("ID sequence tidak tersedia.");
      known["s"+seq.sequenceID]=true;
    }
    if(!known["s"+s.src] || !src.clone || !p.openSequence || !p.deleteSequence ||
       !src.clone() || p.sequences.numSequences!==count+1) throw Error("Salinan Timeline tidak dapat disiapkan.");
    var tmp=null;
    for(i=0;i<p.sequences.numSequences;i++) {
      seq=p.sequences[i];
      if(!known["s"+seq.sequenceID]) {
        if(tmp) throw Error("Salinan tidak unik.");
        tmp=seq;
      }
    }
    if(!tmp || !tmp.sequenceID || !tmp.projectItem || !tmp.projectItem.nodeId ||
       tmp.projectItem.nodeId===src.projectItem.nodeId) throw Error("Identitas salinan tidak valid.");
    s.node=tmp.projectItem.nodeId; s.temp=tmp.sequenceID;
    tmp.name="NV Drop "+s.id;
    s.tag=tmp.name;
    openSeq(s.temp);
    if(original!==snapshot(src) || tmp.videoTracks.numTracks!==src.videoTracks.numTracks ||
       tmp.audioTracks.numTracks!==src.audioTracks.numTracks || tmp.timebase!==src.timebase)
      throw Error("Struktur salinan berbeda.");
    s.ids=[];
    for(i=0;i<tmp.videoTracks.numTracks;i++) s.ids.push(tmp.videoTracks[i].id);
    for(i=0;i<p.sequences.numSequences;i++) {
      seq=p.sequences[i];
      if(seq.sequenceID===s.temp) continue;
      for(j=0;j<seq.videoTracks.numTracks;j++) {
        t=seq.videoTracks[j];
        var ref={id:t.id,track:t,label:seq.name+" V"+(j+1),source:seq.sequenceID===s.src,index:j};
        s.locks.push(ref);
        if(!lockState(t)) {
          if(!t.setLocked) throw Error("Premiere tidak mendukung kunci track.");
          s.changed.push(ref); t.setLocked(1);
        }
      }
    }
    s.sealed=snapshot(src); guard(s);
    if(getActiveSequence().sequenceID!==s.temp) throw Error("Salinan tidak aktif.");
    return {ok:true,lanes:lanes.join(", "),name:src.name};
  }

  // Prefer the longest free audio interval at the drop point. A silent
  // template may use offset zero even when every audio lane is occupied.
  function audioOffset(seq,start) {
    var best=-1,limit=null;
    for(var i=0;i<seq.audioTracks.numTracks;i++) {
      var t=seq.audioTracks[i], rows=ranges(t), next=null;
      if(lockState(t)||t.isMuted()) continue;
      for(var j=0;j<rows.length;j++) if(before(start,rows[j][1])) {
        if(!before(start,rows[j][0])) { next=start; break; }
        if(next===null || before(rows[j][0],next)) next=rows[j][0];
      }
      if(next===null) return i;
      if(best<0 || before(limit,next)) { best=i; limit=next; }
    }
    return best<0 ? 0 : best;
  }
  function audioState(seq) {
    var out=[];
    for(var i=0;i<seq.audioTracks.numTracks;i++) out.push(ranges(seq.audioTracks[i]));
    return out;
  }
  function verifyAudio(src,tmp,prior,a,start,end) {
    var after=audioState(tmp);
    if(after.length!==prior.length) throw Error("MOGRT memerlukan track audio tambahan.");
    for(var i=0;i<after.length;i++) {
      if(toJson(after[i])===toJson(prior[i])) continue;
      var t=src.audioTracks[i];
      if(i!==a || lockState(t) || t.isMuted() || after[i].length!==prior[i].length+1 ||
         !clearRange(ranges(t),start,end)) throw Error("Benturan audio. Drop dibatalkan.");
      var kept=[],added=0;
      for(var j=0;j<after[i].length;j++) {
        var row=after[i][j];
        if(row[2]===0 && row[0]===start && !before(end,row[1])) added++;
        else kept.push(row);
      }
      if(added!==1 || toJson(kept)!==toJson(prior[i])) throw Error("Perubahan audio tidak aman.");
    }
  }
  function assetStamp(file) {
    var f=new File(file);
    if(!f.exists) throw Error("MOGRT tidak tersedia.");
    return String(f.length)+"@"+String(f.modified && f.modified.getTime());
  }
  function onLane(track,item) {
    if(item.nodeId==null) return false;
    for(var k=0;k<track.clips.numItems;k++) if(track.clips[k].nodeId===item.nodeId) return true;
    return false;
  }
  function finishCursor(s) {
    var src=guard(s),tmp=getActiveSequence(),i;
    if(!tmp || tmp.sequenceID!==s.temp || tmp.projectItem.nodeId!==s.node || tmp.name!==s.tag ||
       tmp.videoTracks.numTracks!==s.ids.length || tmp.audioTracks.numTracks!==src.audioTracks.numTracks)
      throw Error("Gunakan track yang sudah ada di tab NV Drop.");
    for(i=0;i<s.ids.length;i++) if(tmp.videoTracks[i].id!==s.ids[i]) throw Error("Urutan track berubah.");
    var hit=locator(tmp,s.file);
    if(!hit) return {ok:false,waiting:true};
    var v=hit.v,target=src.videoTracks[v],start=hit.start,rows=ranges(target);
    if(s.allowed["v"+v]!==target.id || lockState(tmp.videoTracks[v]) || tmp.videoTracks[v].isMuted())
      throw Error("Track tujuan terkunci atau nonaktif.");
    for(i=0;i<rows.length;i++) if(!before(start,rows[i][0]) && before(start,rows[i][1]))
      throw Error("Titik drop mengenai klip atau transisi.");
    var stamp=assetStamp(s.asset);
    hit.clip.remove(false,false);
    if(locator(tmp,s.file)) throw Error("Penanda masih ada.");
    var a=audioOffset(src,start);
    // A locked probe lane could conceal audio in the template.
    if(tmp.audioTracks.numTracks && lockState(tmp.audioTracks[a])) {
      tmp.audioTracks[a].setLocked(0);
      if(lockState(tmp.audioTracks[a])) throw Error("Audio tidak bisa diperiksa.");
    }
    var prior=audioState(tmp);
    var probe=tmp.importMGT(s.asset,start,v,a);
    if(!probe || !onLane(tmp.videoTracks[v],probe) || ticks(probe.start)!==start || tmp.videoTracks.numTracks!==s.ids.length)
      throw Error("Posisi uji tidak valid.");
    var end=ticks(probe.end);
    if(!before(start,end) || !clearRange(rows,start,end))
      throw Error("MOGRT bertabrakan dengan klip atau transisi. Drop dibatalkan.");
    verifyAudio(src,tmp,prior,a,start,end);
    openSeq(s.src);
    src=guard(s);
    var released=false;
    for(i=0;i<s.changed.length;i++) {
      var r=s.changed[i];
      if(r.source && r.index===v && r.id===target.id) {
        r.track.setLocked(0); r.released=true; released=true;
      }
    }
    if(assetStamp(s.asset)!==stamp || !released || lockState(target) || target.isMuted() || !clearRange(ranges(target),start,end) ||
       getActiveSequence().sequenceID!==s.src) throw Error("Target berubah sebelum pemasangan.");
    var item=src.importMGT(s.asset,start,v,a);
    if(!item || !onLane(target,item) || ticks(item.start)!==start || ticks(item.end)!==end)
      throw Error("Hasil Premiere berbeda dari uji. Periksa Timeline sebelum mengulang.");
    return {ok:true,placed:true,video:v+1,ticks:start,seconds:item.start.seconds};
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
          new File(req.file).name !== "NV_Cursor.png")
        return toJson({ok:false,error:"Berkas drag tidak valid."});
      session = {id:req.id,asset:req.asset,file:req.file,changed:[]};
      $.global.nugrahaveGuard = session;
      try { return toJson(prepareLanes(session)); }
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
