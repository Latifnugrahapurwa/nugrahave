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

  function looksLikeGroupHeaderValue(val) {
    if (typeof val !== "string") return false;
    var s = trimStr(val);
    return /^[0-9a-fA-F\-;]{32,}$/.test(s);
  }

  function looksLikeRawIdOrJson(val) {
    if (typeof val !== "string") return false;
    var s = trimStr(val);
    if (s.charAt(0) === "{" && s.indexOf("textEditValue") !== -1) return true;
    if (/^[0-9a-fA-F\-;]{32,}$/.test(s)) return true;
    if (s.charAt(0) === "*" && s.length > 20) return true;
    return false;
  }

  function parseMogrtTextJson(val) {
    var out = {
      text: "",
      font: "",
      fontStyle: "",
      fontSize: null,
      rawJson: val
    };
    if (typeof val !== "string") return out;
    var s = trimStr(val);
    if (s.charAt(0) !== "{") {
      out.text = s;
      return out;
    }
    try {
      var parsed = JSON.parse(s);
      if (parsed) {
        if (parsed.textEditValue && parsed.textEditValue.length) out.text = parsed.textEditValue.join("\n");
        if (parsed.fontEditValue && parsed.fontEditValue.length) out.font = String(parsed.fontEditValue[0]);
        if (parsed.fontStyleEditValue && parsed.fontStyleEditValue.length) out.fontStyle = String(parsed.fontStyleEditValue[0]);
        if (parsed.fontSizeEditValue && parsed.fontSizeEditValue.length) out.fontSize = Number(parsed.fontSizeEditValue[0]);
      }
    } catch (_) {
      out.text = s;
    }
    return out;
  }

  function intColorToRgb(n) {
    var num = Number(n);
    if (!isFinite(num)) return null;
    var u = num >>> 0;
    return { r: (u >> 16) & 255, g: (u >> 8) & 255, b: u & 255 };
  }

  function inferGroupFromName(rawName, currentGroup) {
    var low = String(rawName || "").toLowerCase();
    if (low.indexOf("color") !== -1 || low.indexOf("bg color") !== -1 || low.indexOf("gradient color") !== -1) {
      return "Color Controls";
    }
    if (low.indexOf("footage") !== -1 || low.indexOf("media") !== -1 || low.indexOf("in point") !== -1) {
      return "Media";
    }
    if (low.indexOf("tracking") !== -1 || low.indexOf("line spacing") !== -1 || low.indexOf("source text") !== -1) {
      return "Text";
    }
    return currentGroup || "General";
  }

  function normalizeProperty(prop, index) {
    var rawName = String(prop.displayName || ("Param " + index));
    var displayName = cleanDisplayLabel(rawName) || rawName;
    var rawVal;
    try {
      rawVal = prop.getValue();
    } catch (_) {
      return { index: index, displayName: displayName, rawName: rawName, kind: "string", value: "(unreadable)", isAdvanced: true };
    }

    if (rawVal === null || rawVal === undefined) {
      return { index: index, displayName: displayName, rawName: rawName, kind: "string", value: "", isAdvanced: true };
    }

    var lowerName = rawName.toLowerCase();

    if (looksLikeGroupHeaderValue(rawVal)) {
      return { index: index, displayName: displayName, rawName: rawName, kind: "group_header", value: displayName, isAdvanced: false };
    }

    if (rawName === "Source Text" || (typeof rawVal === "string" && trimStr(rawVal).indexOf('"textEditValue"') !== -1)) {
      var meta = parseMogrtTextJson(rawVal);
      return {
        index: index,
        displayName: "Your Text Here",
        rawName: rawName,
        kind: "mogrt_text",
        value: meta.text,
        font: meta.font,
        fontStyle: meta.fontStyle,
        fontSize: meta.fontSize,
        rawJson: rawVal,
        isAdvanced: false
      };
    }

    var isRaw = looksLikeRawIdOrJson(rawVal) || lowerName === "*help";

    if (lowerName.indexOf("color") !== -1 && typeof rawVal === "number") {
      var rgb = intColorToRgb(rawVal);
      if (rgb) return { index: index, displayName: displayName, rawName: rawName, kind: "color", value: rgb, isAdvanced: false };
    }

    if (typeof rawVal === "number" || typeof rawVal === "boolean" || typeof rawVal === "string") {
      return {
        index: index,
        displayName: displayName,
        rawName: rawName,
        kind: typeof rawVal,
        value: isRaw ? String(rawVal).slice(0, 64) + "..." : rawVal,
        isAdvanced: isRaw
      };
    }

    if (rawVal instanceof Array) {
      if (rawVal.length === 2) return { index: index, displayName: displayName, rawName: rawName, kind: "point2d", value: rawVal, isAdvanced: false };
      return { index: index, displayName: displayName, rawName: rawName, kind: "array", value: rawVal, isAdvanced: true };
    }

    if (typeof rawVal === "object") {
      if ("red" in rawVal && "green" in rawVal && "blue" in rawVal) {
        return {
          index: index,
          displayName: displayName,
          rawName: rawName,
          kind: "color",
          value: { r: Math.round(rawVal.red), g: Math.round(rawVal.green), b: Math.round(rawVal.blue) },
          isAdvanced: false
        };
      }
      if ("x" in rawVal && "y" in rawVal) {
        return { index: index, displayName: displayName, rawName: rawName, kind: "point2d", value: [rawVal.x, rawVal.y], isAdvanced: false };
      }
    }

    return { index: index, displayName: displayName, rawName: rawName, kind: "string", value: String(rawVal), isAdvanced: true };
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

  function findFirstUnlockedVideoTrack(seq) {
    for (var t = 0; t < seq.videoTracks.numTracks; t++) {
      var tr = seq.videoTracks[t];
      if (!tr.isLocked()) return t;
    }
    return 0;
  }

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
        var trackIdx = findFirstUnlockedVideoTrack(seq);
        var mgtItem = null;
        try { mgtItem = seq.importMGT(assetPath, ticks, trackIdx, 0); } catch (_) {}
        if (!mgtItem) {
          try { mgtItem = seq.importMGT(assetPath, String(ticks), trackIdx, 0); } catch (_) {}
        }
        if (!mgtItem) {
          for (var i = 0; i < seq.videoTracks.numTracks; i++) {
            if (i === trackIdx || seq.videoTracks[i].isLocked()) continue;
            try { mgtItem = seq.importMGT(assetPath, ticks, i, 0); } catch (_) {}
            if (mgtItem) { trackIdx = i; break; }
          }
        }
        if (mgtItem) {
          return toJson({ ok: true, message: "MOGRT dipasang di V" + (trackIdx + 1) + " @ " + timeSec.toFixed(2) + "s." });
        }
        return toJson({ ok: false, error: "importMGT gagal (cek apakah file MOGRT valid & ada video track tidak terkunci)." });
      }

      var targetBin = findOrCreateBin("Nugrahave Presets");
      var beforeCount = targetBin.children.numItems;
      var imported = app.project.importFiles([assetPath], true, targetBin, false);
      if (!imported) return toJson({ ok: false, error: "Gagal mengimpor file aset ke project." });

      var clipItem = targetBin.children.numItems > beforeCount
        ? targetBin.children[targetBin.children.numItems - 1]
        : null;
      if (!clipItem) return toJson({ ok: false, error: "Item hasil import tidak ditemukan di bin." });

      var trackIdx2 = findFirstUnlockedVideoTrack(seq);
      var targetTrack = seq.videoTracks[trackIdx2];
      if (!targetTrack) return toJson({ ok: false, error: "Video track tidak tersedia." });

      targetTrack.insertClip(clipItem, timeSec);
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
          if (match.indexOf("AE.Mogrt") !== -1 || match.indexOf("Graphic") !== -1 || compName === "Graphic Parameters") {
            isMogrt = true;
          }

          var props = [];
          var currentGroup = isMogrt ? "Global Controls" : "General";
          if (comp.properties) {
            for (var p = 0; p < comp.properties.numItems; p++) {
              var norm = normalizeProperty(comp.properties[p], p);
              if (!norm) continue;
              if (norm.kind === "group_header") {
                currentGroup = norm.displayName;
                continue;
              }
              norm.groupName = isMogrt ? inferGroupFromName(norm.rawName, currentGroup) : currentGroup;
              props.push(norm);
            }
          }

          comps.push({
            index: i,
            displayName: compName === "Graphic Parameters" ? "Templates (MOGRT)" : compName,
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
        prop.setValue([255, val.r, val.g, val.b], true);
      } else if (data.kind === "mogrt_text") {
        try {
          var currentRaw = prop.getValue();
          if (typeof currentRaw === "string" && trimStr(currentRaw).charAt(0) === "{") {
            var parsed = JSON.parse(currentRaw);
            if (parsed) {
              if (data.field === "fontSize" && parsed.fontSizeEditValue) parsed.fontSizeEditValue = [Number(val) || 50];
              else if (data.field === "font" && parsed.fontEditValue) parsed.fontEditValue = [String(val)];
              else if (data.field === "fontStyle" && parsed.fontStyleEditValue) parsed.fontStyleEditValue = [String(val)];
              else if (parsed.textEditValue) parsed.textEditValue = String(val).split("\n");
              prop.setValue(JSON.stringify(parsed), true);
              return toJson({ ok: true });
            }
          }
        } catch (_) {}
        prop.setValue(String(val), true);
      } else {
        prop.setValue(val, true);
      }
      return toJson({ ok: true });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };
})();
