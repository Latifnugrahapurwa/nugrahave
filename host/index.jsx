(function () {
  function toJson(obj) {
    return JSON.stringify(obj);
  }

  function trimStr(s) {
    return String(s).replace(/^\s+|\s+$/g, "");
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
    if (/^[0-9a-fA-F\-;]{32,}$/.test(s)) return true;
    return false;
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
        if (parsed.textEditValue && parsed.textEditValue.length) {
          out.text = parsed.textEditValue.join(" ");
        }
        if (parsed.fontEditValue && parsed.fontEditValue.length) {
          out.font = String(parsed.fontEditValue[0]);
        }
        if (parsed.fontSizeEditValue && parsed.fontSizeEditValue.length) {
          out.fontSize = Number(parsed.fontSizeEditValue[0]);
        }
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
    return {
      r: (u >> 16) & 255,
      g: (u >> 8) & 255,
      b: u & 255
    };
  }

  function normalizeProperty(prop, index) {
    var name = String(prop.displayName || ("Param " + index));
    var rawVal;
    try {
      rawVal = prop.getValue();
    } catch (_) {
      return null;
    }

    if (rawVal === null || rawVal === undefined) return null;

    var lowerName = name.toLowerCase();

    // Deteksi header grup bawaan MOGRT (misal: Global Controls, Color Controls, Text, Media)
    if (looksLikeGroupHeaderValue(rawVal)) {
      return {
        index: index,
        displayName: name,
        kind: "group_header",
        value: name,
        isAdvanced: false
      };
    }

    // Deteksi MOGRT Source Text (Opsi A: pisahkan Text, Font, Font Size)
    if (name === "Source Text" && typeof rawVal === "string" && trimStr(rawVal).charAt(0) === "{") {
      var meta = parseMogrtTextJson(rawVal);
      return {
        index: index,
        displayName: name,
        kind: "mogrt_text",
        value: meta.text,
        font: meta.font,
        fontSize: meta.fontSize,
        rawJson: rawVal,
        isAdvanced: false
      };
    }

    var isRaw = looksLikeRawIdOrJson(rawVal) || lowerName === "*help";

    if (lowerName.indexOf("color") !== -1 && typeof rawVal === "number") {
      var rgb = intColorToRgb(rawVal);
      if (rgb) {
        return {
          index: index,
          displayName: name,
          kind: "color",
          value: rgb,
          isAdvanced: false
        };
      }
    }

    if (typeof rawVal === "number" || typeof rawVal === "boolean" || typeof rawVal === "string") {
      return {
        index: index,
        displayName: name,
        kind: typeof rawVal,
        value: isRaw ? String(rawVal).slice(0, 64) + "..." : rawVal,
        isAdvanced: isRaw
      };
    }

    if (rawVal instanceof Array) {
      if (rawVal.length === 2) {
        return {
          index: index,
          displayName: name,
          kind: "point2d",
          value: rawVal,
          isAdvanced: false
        };
      }
      return {
        index: index,
        displayName: name,
        kind: "array",
        value: rawVal,
        isAdvanced: true
      };
    }

    if (typeof rawVal === "object") {
      if ("red" in rawVal && "green" in rawVal && "blue" in rawVal) {
        return {
          index: index,
          displayName: name,
          kind: "color",
          value: {
            r: Math.round(rawVal.red),
            g: Math.round(rawVal.green),
            b: Math.round(rawVal.blue)
          },
          isAdvanced: false
        };
      }
      if ("x" in rawVal && "y" in rawVal) {
        return {
          index: index,
          displayName: name,
          kind: "point2d",
          value: [rawVal.x, rawVal.y],
          isAdvanced: false
        };
      }
    }

    return null;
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

      // Khusus .mogrt gunakan importMGT agar langsung terpasang di timeline
      if (lowerPath.indexOf(".mogrt") !== -1) {
        var mgtItem = seq.importMGT(assetPath, playerPos.ticks, 0, 0);
        if (!mgtItem) {
          // Fallback ke track kosong paling atas jika track 0 penuh
          var targetIdx = Math.max(0, seq.videoTracks.numTracks - 1);
          mgtItem = seq.importMGT(assetPath, playerPos.ticks, targetIdx, 0);
        }
        if (mgtItem) {
          return toJson({ ok: true, message: "MOGRT dipasang di " + timeSec.toFixed(2) + "s." });
        }
        return toJson({ ok: false, error: "Gagal memasang file MOGRT ke timeline." });
      }

      // Selain MOGRT (.mp4, .mov, .prproj, dll.)
      var targetBin = findOrCreateBin("Nugrahave Presets");
      var beforeCount = targetBin.children.numItems;
      var imported = app.project.importFiles([assetPath], true, targetBin, false);
      if (!imported) return toJson({ ok: false, error: "Gagal mengimpor file aset ke project." });

      var clipItem = null;
      if (targetBin.children.numItems > beforeCount) {
        clipItem = targetBin.children[targetBin.children.numItems - 1];
      } else {
        // Cari item yang baru saja ada di bin
        var fileName = assetPath.replace(/^.*[\\\/]/, "");
        for (var i = targetBin.children.numItems - 1; i >= 0; i--) {
          if (String(targetBin.children[i].name).indexOf(fileName.split(".")[0]) !== -1) {
            clipItem = targetBin.children[i];
            break;
          }
        }
      }

      if (!clipItem) {
        return toJson({ ok: false, error: "Item hasil import tidak ditemukan di bin." });
      }

      var videoTracks = seq.videoTracks;
      var targetTrack = videoTracks.numTracks > 0 ? videoTracks[0] : null;
      if (!targetTrack) return toJson({ ok: false, error: "Video track tidak tersedia." });

      targetTrack.insertClip(clipItem, timeSec);
      return toJson({ ok: true, message: "Preset dipasang di " + timeSec.toFixed(2) + "s." });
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
      return (c.nodeId || c.name || "") + "|" + compCount;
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
          if (match.indexOf("AE.Mogrt") !== -1 || match.indexOf("Graphic") !== -1 || comp.displayName === "Graphic Parameters") {
            isMogrt = true;
          }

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
              norm.groupName = currentGroup;
              props.push(norm);
            }
          }

          comps.push({
            index: i,
            displayName: comp.displayName,
            matchName: match,
            properties: props
          });
        }
      }

      return toJson({
        ok: true,
        signature: (clip.nodeId || clip.name || "") + "|" + comps.length,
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
      if (!selection || selection.length === 0) {
        return toJson({ ok: false, error: "Pilih minimal satu klip di timeline." });
      }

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
              if (data.field === "fontSize" && parsed.fontSizeEditValue) {
                parsed.fontSizeEditValue = [Number(val) || 50];
              } else if (data.field === "font" && parsed.fontEditValue) {
                parsed.fontEditValue = [String(val)];
              } else if (parsed.textEditValue) {
                parsed.textEditValue = [String(val)];
              }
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
