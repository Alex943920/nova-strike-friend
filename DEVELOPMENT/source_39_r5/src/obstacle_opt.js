/* =====================================================================
   NOVA STRIKE — INTERNAL ONLY · 掩体/柱体 几何合并与材质比例治理
   ---------------------------------------------------------------------
   1) 保留每个掩体主体 Mesh（受击闪白、castShadow、grow 缩放 100% 不变）。
   2) 装饰子网格按 共享材质 + renderOrder + 阴影/属性签名 合并，且合并后的
      几何做成模板缓存跨障碍物跨房间复用（不再每面墙 new 26 个 BoxGeometry）。
      合并网格作为 o 的子节点、局部矩阵为单位阵，自动跟随 o 的 scale/位置。
   3) 材质与底圈比例视觉降噪：压低过亮底圈/饰条，让掩体回归实体结构。
   ===================================================================== */
(function () {
  'use strict';
  if (window.__NS_OB_OPT__) return;
  window.__NS_OB_OPT__ = true;

  var wallBodyGeo = null, pillarBodyGeo = null;
  var mergedGeoCache = { wall: Object.create(null), pillar: Object.create(null) };
  var installed = false;

  function mergeChildrenForObstacle(o, kindTag) {
    if (!o || o.userData._nsMerged) return;
    o.userData._nsMerged = true;
    var cache = mergedGeoCache[kindTag];

    if (kindTag === 'wall') {
      if (!wallBodyGeo) { wallBodyGeo = new THREE.BoxGeometry(6.4, 2.3, 1.2); wallBodyGeo.userData.b65shared = true; }
      var oldW = o.geometry; o.geometry = wallBodyGeo; try { oldW.dispose(); } catch (e) {}
    } else {
      if (!pillarBodyGeo) { pillarBodyGeo = new THREE.CylinderGeometry(.84, 1.12, 2.6, 12); pillarBodyGeo.userData.b65shared = true; }
      var oldP = o.geometry; o.geometry = pillarBodyGeo; try { oldP.dispose(); } catch (e) {}
    }

    var kids = o.children.slice();
    var groups = Object.create(null), groupOrder = [];
    var toRemove = [];

    for (var i = 0; i < kids.length; i++) {
      var c = kids[i];
      if (!c || !c.isMesh || !c.geometry) continue;
      /* 独立材质（own=true，如柱顶棱晶）与逻辑引用件保留原样由原版管理 */
      var ownMat = !!(c.material && c.material.userData && c.material.userData.own);
      if (ownMat || c === o.userData.ring || c === o.userData.cap) continue;
      if (!c.material || !c.geometry.attributes.position) continue;

      c.geometry.computeBoundingBox();
      var bb = c.geometry.boundingBox;
      if (bb) {
        var sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y, sz = bb.max.z - bb.min.z;
        /* 剔除小于 4cm 的亚像素微饰条（游戏中不可辨，只产生碎面和噪点） */
        if (Math.min(sx, Math.min(sy, sz)) < 0.04) { toRemove.push(c); continue; }
      }
      var g2 = c.geometry;
      var sig = (g2.attributes.normal ? 'N' : '') + (g2.attributes.uv ? 'U' : '');
      var key = c.material.uuid + '|' + (c.renderOrder || 0) + '|' + (c.receiveShadow ? 1 : 0) + '|' + sig;
      var gg = groups[key];
      if (!gg) {
        gg = { mat: c.material, order: c.renderOrder || 0, rec: !!c.receiveShadow, sig: sig, chunks: [] };
        groups[key] = gg; groupOrder.push(key);
      }
      var lm = new THREE.Matrix4().compose(c.position, c.quaternion, c.scale);
      var nm = new THREE.Matrix3().getNormalMatrix(lm);
      gg.chunks.push({ g: g2, m: lm, nm: nm });
      toRemove.push(c);
    }

    for (var q = 0; q < groupOrder.length; q++) {
      var grp = groups[groupOrder[q]];
      var ck = groupOrder[q];
      var mergedGeo = cache[ck];
      if (!mergedGeo) {
        var totalV = 0, i2, ch;
        for (i2 = 0; i2 < grp.chunks.length; i2++) {
          ch = grp.chunks[i2];
          totalV += ch.g.index ? ch.g.index.array.length : ch.g.attributes.position.count;
        }
        var posArr = new Float32Array(totalV * 3);
        var norArr = grp.sig.indexOf('N') >= 0 ? new Float32Array(totalV * 3) : null;
        var uvArr = grp.sig.indexOf('U') >= 0 ? new Float32Array(totalV * 2) : null;
        var po = 0, no = 0, uo = 0;
        var v3 = new THREE.Vector3(), n3 = new THREE.Vector3();
        for (i2 = 0; i2 < grp.chunks.length; i2++) {
          ch = grp.chunks[i2];
          var pa = ch.g.attributes.position.array, na = ch.g.attributes.normal ? ch.g.attributes.normal.array : null, ua = ch.g.attributes.uv ? ch.g.attributes.uv.array : null;
          var ia = ch.g.index ? ch.g.index.array : null;
          var cnt = ia ? ia.length : ch.g.attributes.position.count;
          for (var kk = 0; kk < cnt; kk++) {
            var vii = ia ? ia[kk] : kk;
            v3.set(pa[vii * 3], pa[vii * 3 + 1], pa[vii * 3 + 2]).applyMatrix4(ch.m);
            posArr[po++] = v3.x; posArr[po++] = v3.y; posArr[po++] = v3.z;
            if (norArr) { n3.set(na[vii * 3], na[vii * 3 + 1], na[vii * 3 + 2]).applyMatrix3(ch.nm).normalize(); norArr[no++] = n3.x; norArr[no++] = n3.y; norArr[no++] = n3.z; }
            if (uvArr) { uvArr[uo++] = ua[vii * 2]; uvArr[uo++] = ua[vii * 2 + 1]; }
          }
        }
        mergedGeo = new THREE.BufferGeometry();
        mergedGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
        if (norArr) mergedGeo.setAttribute('normal', new THREE.BufferAttribute(norArr, 3));
        if (uvArr) mergedGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
        mergedGeo.computeBoundingSphere();
        mergedGeo.userData = { b65shared: true };
        cache[ck] = mergedGeo;
      }
      var mm = new THREE.Mesh(mergedGeo, grp.mat);
      mm.renderOrder = grp.order; mm.receiveShadow = grp.rec;
      mm.matrixAutoUpdate = false; mm.matrix.identity();
      mm.userData._nsMergedTrim = true;
      o.add(mm);
    }

    for (var r = 0; r < toRemove.length; r++) {
      var orig = toRemove[r];
      o.remove(orig);
      if (orig.geometry) { try { orig.geometry.dispose(); } catch (e) {} }
    }
  }

  function polishMaterialsOnce() {
    try {
      if (typeof PILLAR_RIM_MAT !== 'undefined' && PILLAR_RIM_MAT) { PILLAR_RIM_MAT.opacity = 0.24; }
      if (typeof PILLAR_COLLAR_MAT !== 'undefined' && PILLAR_COLLAR_MAT) { PILLAR_COLLAR_MAT.emissiveIntensity = 0.48; }
      if (typeof getWallDecalMat === 'function') {
        var dm = getWallDecalMat();
        if (dm) { dm.opacity = 0.62; dm.color.setHex(0xa8b8c8); }
      }
      if (typeof WALL_BODY_MAT !== 'undefined' && WALL_BODY_MAT) {
        WALL_BODY_MAT.color.setHex(0x2c3c52); WALL_BODY_MAT.emissiveIntensity = 0.26;
      }
    } catch (e) {}
  }

  function install() {
    if (installed) return;
    installed = true;
    polishMaterialsOnce();
    if (typeof spawnWall === 'function') {
      var origW = spawnWall;
      window.spawnWall = function (x, z, ang) {
        var o = origW.apply(this, arguments);
        try { mergeChildrenForObstacle(o, 'wall'); } catch (e) { window.__NS_OB_ERR__ = String(e && e.stack || e); }
        return o;
      };
    }
    if (typeof spawnPillarAt === 'function') {
      var origP = spawnPillarAt;
      window.spawnPillarAt = function (a, d) {
        var o = origP.apply(this, arguments);
        try { mergeChildrenForObstacle(o, 'pillar'); } catch (e) { window.__NS_OB_ERR__ = String(e && e.stack || e); }
        return o;
      };
    }
    window.__NS_OB_STATS__ = function () {
      var meshes = 0;
      for (var i = 0; i < obstacles.length; i++) {
        obstacles[i].traverse(function (c) { if (c.isMesh) meshes++; });
      }
      return { obstacles: obstacles.length, totalObstacleMeshes: meshes, cacheWall: Object.keys(mergedGeoCache.wall).length, cachePillar: Object.keys(mergedGeoCache.pillar).length, err: window.__NS_OB_ERR__ || null };
    };
  }

  if (typeof scene !== 'undefined' && scene && typeof spawnWall === 'function') install();
  else window.addEventListener('DOMContentLoaded', install);
})();
