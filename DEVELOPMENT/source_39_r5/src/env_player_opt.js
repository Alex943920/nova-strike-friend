/* =====================================================================
   NOVA STRIKE — INTERNAL ONLY · 玩家机体静态甲片 / 场地静态壳体 / 装饰旋转组内合并
   ---------------------------------------------------------------------
   安全原则：
   - 仅合并不透明、非 ShaderMaterial、非顶点色材质（深度缓冲保证合并与顺序无关）；
   - 显式排除所有被 refs / userData 引用的动画部件（腿、枪、光环、推进器、护盾泡等）；
   - 合并网格挂到父节点 P 下、局部矩阵为单位阵，因此 P 的整体动画（旋转/浮动/换肤）完全保留；
   - 原被合并网格仅设 visible=false 与 matrixAutoUpdate=false，不销毁几何（杜绝误删共享几何）。
   ===================================================================== */
(function () {
  'use strict';
  if (window.__NS_ENV_OPT__) return;
  window.__NS_ENV_OPT__ = true;

  function isDescOfOrSelf(o, anc, stop) {
    var p = o;
    while (p && p !== stop) { if (p === anc) return true; p = p.parent; }
    return p === anc;
  }

  function mergeUnder(parent, excludeRoots) {
    if (!parent || parent._nsSubMerged) return { skipped: true };
    parent._nsSubMerged = true;
    var ex = excludeRoots || [];
    parent.updateWorldMatrix(true, true);
    var invP = new THREE.Matrix4().copy(parent.matrixWorld).invert();

    var candidates = [];
    parent.traverse(function (o) {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
      if (!o.visible) return;
      if (o.renderOrder !== 0) return;
      var mat = o.material;
      if (!mat || Array.isArray(mat) || mat.isShaderMaterial || mat.isRawShaderMaterial) return;
      if (mat.transparent && mat.blending !== THREE.AdditiveBlending) return; /* 不透明或加色透明（顺序无关） */
      var geo = o.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position || geo.attributes.color) return;
      if (geo.morphAttributes && Object.keys(geo.morphAttributes).length) return;
      if (mat.map && !geo.attributes.uv) return;
      if (!(mat.isMeshBasicMaterial || mat.isMeshStandardMaterial || mat.isMeshLambertMaterial || mat.isMeshPhongMaterial)) return;
      if (!geo.attributes.normal && !mat.isMeshBasicMaterial) return;
      for (var i = 0; i < ex.length; i++) if (ex[i] && isDescOfOrSelf(o, ex[i], parent)) return;
      candidates.push(o);
    });

    var groups = Object.create(null), keys = [];
    var rel = new THREE.Matrix4(), nm = new THREE.Matrix3(), v3 = new THREE.Vector3(), n3 = new THREE.Vector3();
    for (var i = 0; i < candidates.length; i++) {
      var m = candidates[i], mt = m.material;
      var key = mt.uuid + '|' + (m.castShadow ? 1 : 0) + '|' + (m.receiveShadow ? 1 : 0) + '|' + (m.geometry.attributes.normal ? 1 : 0) + (m.geometry.attributes.uv ? 1 : 0);
      var g = groups[key];
      if (!g) { g = { mat: mt, cast: m.castShadow, rec: m.receiveShadow, hasN: !!m.geometry.attributes.normal, hasU: !!m.geometry.attributes.uv, list: [] }; groups[key] = g; keys.push(key); }
      rel.multiplyMatrices(invP, m.matrixWorld);
      nm.getNormalMatrix(rel);
      var posA = m.geometry.attributes.position.array, norA = m.geometry.attributes.normal ? m.geometry.attributes.normal.array : null, uvA = m.geometry.attributes.uv ? m.geometry.attributes.uv.array : null;
      var idx = m.geometry.index ? m.geometry.index.array : null;
      var cnt = idx ? idx.length : m.geometry.attributes.position.count;
      var part = { p: new Float32Array(cnt * 3), n: (g.hasN && norA) ? new Float32Array(cnt * 3) : null, u: (g.hasU && uvA) ? new Float32Array(cnt * 2) : null, nPts: cnt };
      var po = 0, no = 0, uo = 0;
      for (var k = 0; k < cnt; k++) {
        var vi = idx ? idx[k] : k;
        v3.set(posA[vi * 3], posA[vi * 3 + 1], posA[vi * 3 + 2]).applyMatrix4(rel);
        part.p[po++] = v3.x; part.p[po++] = v3.y; part.p[po++] = v3.z;
        if (part.n) { n3.set(norA[vi * 3], norA[vi * 3 + 1], norA[vi * 3 + 2]).applyMatrix3(nm).normalize(); part.n[no++] = n3.x; part.n[no++] = n3.y; part.n[no++] = n3.z; }
        if (part.u) { part.u[uo++] = uvA[vi * 2]; part.u[uo++] = uvA[vi * 2 + 1]; }
      }
      g.list.push(part);
    }

    var added = 0;
    for (var q = 0; q < keys.length; q++) {
      var gg = groups[keys[q]];
      var total = 0, j;
      for (j = 0; j < gg.list.length; j++) total += gg.list[j].nPts;
      var pArr = new Float32Array(total * 3), nArr = (gg.hasN) ? new Float32Array(total * 3) : null, uArr = (gg.hasU) ? new Float32Array(total * 2) : null;
      var po2 = 0, no2 = 0, uo2 = 0;
      for (j = 0; j < gg.list.length; j++) {
        var pt = gg.list[j];
        pArr.set(pt.p, po2); po2 += pt.p.length;
        if (nArr && pt.n) { nArr.set(pt.n, no2); }
        no2 += total * 0 + pt.nPts * 3;
        if (uArr && pt.u) { uArr.set(pt.u, uo2); }
        uo2 += pt.nPts * 2;
      }
      var geoM = new THREE.BufferGeometry();
      geoM.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
      if (nArr) geoM.setAttribute('normal', new THREE.BufferAttribute(nArr, 3));
      if (uArr) geoM.setAttribute('uv', new THREE.BufferAttribute(uArr, 2));
      geoM.computeBoundingSphere();
      var mm = new THREE.Mesh(geoM, gg.mat);
      mm.castShadow = gg.cast; mm.receiveShadow = gg.rec;
      mm.matrixAutoUpdate = false; mm.matrix.identity();
      mm.userData._nsEnvMerged = true;
      parent.add(mm); added++;
    }

    for (var r = 0; r < candidates.length; r++) {
      candidates[r].visible = false;
      candidates[r].matrixAutoUpdate = false;
    }
    return { merged: candidates.length, added: added };
  }

  function mergePlayer(g) {
    if (!g || !g.userData || g._nsPlayerMerged) return;
    g._nsPlayerMerged = true;
    var ud = g.userData;
    var ex = [ud.gun, ud.halo, ud.bubble, ud.ring, ud.padGlow, ud.tip, ud.mflash, ud.visor];
    if (ud.legs) for (var i = 0; i < ud.legs.length; i++) ex.push(ud.legs[i]);
    if (ud.thrusters) for (var j = 0; j < ud.thrusters.length; j++) ex.push(ud.thrusters[j]);
    mergeUnder(g, ex);
  }

  function install() {
    if (installed) return;
    installed = true;

    /* 1. 玩家机体：包装 buildPlayer（player / player2 / 重建均生效） */
    if (typeof buildPlayer === 'function') {
      var origBP = buildPlayer;
      window.buildPlayer = function () {
        var g = origBP.apply(this, arguments);
        try { mergePlayer(g); } catch (e) { window.__NS_ENV_ERR__ = String(e && e.stack || e); }
        return g;
      };
    }
    try { if (typeof player !== 'undefined' && player) mergePlayer(player); } catch (e) {}
    try { if (typeof player2 !== 'undefined' && player2) mergePlayer(player2); } catch (e) {}

    /* 2. 场地外壳：排除 refs 中所有被引用对象（呼吸/旋转地板网格、rim、光环等） */
    try {
      if (typeof arenaShells !== 'undefined' && arenaShells) {
        for (var id in arenaShells) {
          var refs = arenaShells[id];
          if (!refs || !refs.group) continue;
          var exS = [refs.coreHaloA, refs.coreHaloB, refs.arenaDash, refs.arenaField].filter(Boolean);
          if (refs.arenaPylons) for (var a = 0; a < refs.arenaPylons.length; a++) exS.push(refs.arenaPylons[a]);
          mergeUnder(refs.group, exS);
        }
      }
    } catch (e) { window.__NS_ENV_ERR__ = 'shell:' + String(e && e.stack || e); }

    /* 3. ACT 装饰组内部子零件合并（保留父组 spin/bob 动画） */
    try {
      if (typeof buildActScenery === 'function' && typeof ACT_GROUPS !== 'undefined' && !ACT_GROUPS) { try { buildActScenery(); } catch (e) {} }
      if (typeof ACT_VFX !== 'undefined' && ACT_VFX) {
        Object.keys(ACT_VFX).forEach(function (id) {
          var vfx = ACT_VFX[id]; if (!vfx) return;
          ['spin', 'bob'].forEach(function (kk) {
            (vfx[kk] || []).forEach(function (e) {
              if (e && e.o) { try { mergeUnder(e.o, []); } catch (er) {} }
            });
          });
          if (vfx.deckSpin) { try { mergeUnder(vfx.deckSpin, []); } catch (er) {} }
        });
      }
    } catch (e) {}

    window.__NS_ENV_STATS__ = function () {
      var countMesh = function (o) { var n = 0; if (o) o.traverse(function (c) { if (c.isMesh && c.visible) { var v = true, p = c; while (p) { if (!p.visible) v = false; p = p.parent; } if (v) n++; } }); return n; };
      var shellM = {};
      if (typeof arenaShells !== 'undefined' && arenaShells) for (var sid in arenaShells) shellM[sid] = countMesh(arenaShells[sid].group);
      return { playerVisMeshes: countMesh(typeof player !== 'undefined' ? player : null), shellVisMeshes: shellM, err: window.__NS_ENV_ERR__ || null };
    };
  }

  var installed = false;
  if (typeof scene !== 'undefined' && scene) install();
  else window.addEventListener('DOMContentLoaded', install);
})();
