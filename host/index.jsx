(function () {
  function toJson(obj) {
    return JSON.stringify(obj);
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

  $.global.nugrahaveApplyPreset = function (payloadJson) {
    try {
      var payload = JSON.parse(payloadJson);
      var seq = getActiveSequence();
      if (!seq) {
        return toJson({ ok: false, error: "Tidak ada Sequence aktif." });
      }

      if (!payload.assetPath) {
        return toJson({ ok: false, error: "Preset belum memiliki file aset (.mogrt / .prproj / media)." });
      }

      var targetBin = findOrCreateBin("Nugrahave Presets");
      var imported = app.project.importFiles([payload.assetPath], true, targetBin, false);
      if (!imported) {
        return toJson({ ok: false, error: "Gagal mengimpor file aset ke project." });
      }

      var clipItem = targetBin.children[targetBin.children.numItems - 1];
      if (!clipItem) {
        return toJson({ ok: false, error: "Item hasil import tidak ditemukan." });
      }

      var timeSec = seq.getPlayerPosition().seconds;
      var videoTracks = seq.videoTracks;
      var targetTrack = videoTracks.numTracks > 0 ? videoTracks[0] : null;
      if (!targetTrack) {
        return toJson({ ok: false, error: "Video track tidak tersedia." });
      }

      targetTrack.insertClip(clipItem, timeSec);
      return toJson({ ok: true, message: "Preset dipasang di " + timeSec.toFixed(2) + "s." });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };

  $.global.nugrahaveGetSelectedEffects = function () {
    try {
      var seq = getActiveSequence();
      if (!seq) {
        return toJson({ ok: false, error: "Tidak ada Sequence aktif." });
      }

      var selection = seq.getSelection();
      if (!selection || selection.length === 0) {
        return toJson({ ok: true, clipName: null, components: [] });
      }

      var clip = selection[0];
      var comps = [];
      if (clip.components) {
        for (var i = 0; i < clip.components.numItems; i++) {
          var comp = clip.components[i];
          var props = [];
          if (comp.properties) {
            for (var p = 0; p < comp.properties.numItems; p++) {
              var prop = comp.properties[p];
              var val = prop.getValue();
              if (typeof val === "number" || typeof val === "boolean" || typeof val === "string") {
                props.push({
                  index: p,
                  displayName: prop.displayName,
                  value: val,
                  type: typeof val
                });
              }
            }
          }
          comps.push({
            index: i,
            displayName: comp.displayName,
            matchName: comp.matchName,
            properties: props
          });
        }
      }

      return toJson({
        ok: true,
        clipName: clip.name || "Selected Clip",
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

      prop.setValue(data.value, true);
      return toJson({ ok: true });
    } catch (e) {
      return toJson({ ok: false, error: e.toString() });
    }
  };
})();
