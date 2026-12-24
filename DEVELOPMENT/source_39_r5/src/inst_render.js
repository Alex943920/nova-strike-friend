/* =====================================================================
   NOVA STRIKE — INTERNAL ONLY · GPU 批处理模块（敌人分段实例化 + 血条实例化）
   ---------------------------------------------------------------------
   目标：把每个敌人 4–8 个独立子网格 + 3 个双面血条（每帧双 pass）合并为
   InstancedMesh 批次。完全不减少敌人数量、不删减装甲几何、不改变骨骼分组动画。
   逐只受击闪白/警戒发光/词缀染色通过 InstancedBufferAttribute(aEmis) 与
   instanceColor 精确传递（总辐射率 = emissive * emissiveIntensity，与原版一致）。
   ===================================================================== */
(function () {
  'use strict';
  if (window.__NS_INST_RENDER__) return;
  window.__NS_INST_RENDER__ = true;

  var CAP = 256;
  var BAR_CAP = 320;
  var buckets = Object.create(null);
  var bucketList = [];
  var eyeIM = null, blobIM = null, barBgIM = null, barFillIM = null;
  var sharedArmorMat = null, sharedGlowMat = null;
  var installed = false;

  var _q = null, _pos = null, _scl = null, _off = null, _mat4 = null;

  function ensureScratch() {
    if (_q) return;
    _q = new THREE.Quaternion(); _pos = new THREE.Vector3();
    _scl = new THREE.Vector3(); _off = new THREE.Vector3();
    _mat4 = new THREE.Matrix4();
  }

  function uploadRange(attr, countFloats) {
    if (attr.clearUpdateRanges && attr.addUpdateRange) {
      attr.clearUpdateRanges();
      if (countFloats > 0) attr.addUpdateRange(0, countFloats);
    }
    attr.needsUpdate = true;
  }

  function injectInstEmissive(shader) {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aEmis;\nvarying vec3 vInstEmis;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstEmis = aEmis;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vInstEmis;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = vInstEmis;');
  }

  function ensureMaterials() {
    if (sharedArmorMat) return;
    sharedArmorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, emissive: 0xffffff, emissiveIntensity: 1,
      roughness: 0.22, metalness: 0.86, flatShading: true
    });
    sharedArmorMat.onBeforeCompile = injectInstEmissive;
    sharedArmorMat.customProgramCacheKey = function () { return 'nsInstEmisArmor1'; };
    sharedGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, emissive: 0xffffff, emissiveIntensity: 1,
      roughness: 0.25, metalness: 0.35, flatShading: true
    });
    sharedGlowMat.onBeforeCompile = injectInstEmissive;
    sharedGlowMat.customProgramCacheKey = function () { return 'nsInstEmisGlow1'; };
  }

  function getBucket(key, baseGeo, matType) {
    var b = buckets[key];
    if (b) return b;
    ensureMaterials();
    /* 独立 geometry 实例避免与常规 Mesh 共享 VAO 时的实例属性串扰；
       只在首次出现某兵种某分段时克隆一次，跨局永久复用。 */
    var geo = baseGeo.clone();
    geo.userData = geo.userData || {};
    geo.userData.b65shared = true;
    var mat = matType === 'glow' ? sharedGlowMat : sharedArmorMat;
    var im = new THREE.InstancedMesh(geo, mat, CAP);
    im.frustumCulled = false;
    im.castShadow = false; im.receiveShadow = false;
    im.matrixAutoUpdate = false; im.matrix.identity();
    im.count = 0;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3).fill(1), 3);
    im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    var emisAttr = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    emisAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aEmis', emisAttr);
    scene.add(im);
    b = { key: key, im: im, geo: geo, emisArr: emisAttr.array, mArr: im.instanceMatrix.array, cArr: im.instanceColor.array, n: 0 };
    buckets[key] = b; bucketList.push(b);
    return b;
  }

  function makeAuxIM(geo, mat, cap, order) {
    var g = geo.clone();
    g.userData = g.userData || {}; g.userData.b65shared = true;
    var im = new THREE.InstancedMesh(g, mat, cap);
    im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false;
    im.matrixAutoUpdate = false; im.matrix.identity();
    im.count = 0; im.renderOrder = order || 0;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(im);
    return im;
  }

  function ensureAux() {
    ensureScratch();
    if (eyeIM) return;
    /* eye & blob shadow materials are shared globally in base game */
    eyeIM = makeAuxIM(PROP.core, PMAT.ice, BAR_CAP, 0);
    blobIM = makeAuxIM(SHADOW_GEO, SHADOW_MAT, BAR_CAP, 0);
    var bgMat = new THREE.MeshBasicMaterial({ color: 0x030a12, transparent: true, opacity: 0.88, depthTest: false, forceSinglePass: true });
    var fillMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthTest: false, forceSinglePass: true });
    barBgIM = makeAuxIM(new THREE.PlaneGeometry(1, 1), bgMat, BAR_CAP, 5);
    barFillIM = makeAuxIM(new THREE.PlaneGeometry(1, 1), fillMat, BAR_CAP, 6);
    barBgIM.renderOrder = 5; barFillIM.renderOrder = 6;
    barFillIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BAR_CAP * 3).fill(1), 3);
    barFillIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }

  function prepareEnemy(e) {
    if (!e || !e.m || e._instPrepared) return;
    e._instPrepared = true;
    /* 血条不再作为独立 Mesh 加入场景，改由统一 2 个 InstancedMesh 绘制；
       e.bar/barBack/barEdge 仍保留在 e 上供原逻辑读写兼容。 */
    if (e.bar) scene.remove(e.bar);
    if (e.barBack) scene.remove(e.barBack);
    if (e.barEdge) scene.remove(e.barEdge);

    if (e.kind === 'boss' || e.kind === 'core') return; /* Boss 完整独立模型与小核心保留原路径 */
    var ud = e.m.userData || {}, rig = ud.rig;
    if (!rig || !rig.segs) return;

    ensureAux();
    var items = [];
    for (var segName in rig.segs) {
      var grp = rig.segs[segName];
      if (!grp || !grp.children) continue;
      var kids = grp.children.slice();
      for (var i = 0; i < kids.length; i++) {
        var c = kids[i];
        if (!c.isMesh || !c.geometry) continue;
        var mType = (c.material === rig.glow) ? 'glow' : 'armor';
        var key = e.kind + '|' + segName + '|' + mType;
        var b = getBucket(key, c.geometry, mType);
        c.visible = false; /* 隐藏单体网格，由 bucket InstancedMesh 绘制；矩阵仍随骨骼 Group 更新 */
        items.push({ b: b, cm: c, mat: c.material });
      }
    }
    /* 眼部与脚下软阴影同样合批 */
    e._instEye = ud.eye || null;
    if (e._instEye) e._instEye.visible = false;
    e._instBlob = null;
    for (var k = 0; k < e.m.children.length; k++) {
      var ch = e.m.children[k];
      if (ch.isMesh && ch.material === SHADOW_MAT) { e._instBlob = ch; ch.visible = false; break; }
    }
    e._instItems = items;
    e._instRig = true;
  }

  function enemyVisibleNow(e) {
    return e && !e.dead && !e.gone && e.m && e.m.parent === scene;
  }

  function syncBatches() {
    var i, j, b, n;
    for (i = 0; i < bucketList.length; i++) bucketList[i].n = 0;
    var eyeN = 0, blobN = 0, barN = 0;

    var en = enemies;
    var len = en.length;
    for (i = 0; i < len; i++) {
      var e = en[i];
      if (!enemyVisibleNow(e)) continue;
      if (e._instRig && e._instItems) {
        var it = e._instItems;
        for (j = 0; j < it.length; j++) {
          var item = it[j];
          b = item.b;
          if (b.n >= CAP) continue;
          var cm = item.cm;
          /* 若分段 Group 本身被隐藏（特殊状态），该分段不画 */
          var vis = true, p = cm.parent;
          while (p && p !== e.m) { if (!p.visible) { vis = false; break; } p = p.parent; }
          if (!vis) continue;
          var idx = b.n;
          cm.matrixWorld.toArray(b.mArr, idx * 16);
          var m = item.mat;
          var ei = (typeof m.emissiveIntensity === 'number') ? m.emissiveIntensity : 1;
          var ec = m.emissive || _whiteCol();
          var ep = idx * 3;
          b.emisArr[ep] = ec.r * ei; b.emisArr[ep + 1] = ec.g * ei; b.emisArr[ep + 2] = ec.b * ei;
          var dc = m.color || _whiteCol();
          b.cArr[ep] = dc.r; b.cArr[ep + 1] = dc.g; b.cArr[ep + 2] = dc.b;
          b.n++;
        }
        if (e._instEye && eyeN < BAR_CAP) {
          e._instEye.matrixWorld.toArray(eyeIM.instanceMatrix.array, eyeN * 16);
          eyeN++;
        }
        if (e._instBlob && blobN < BAR_CAP) {
          e._instBlob.matrixWorld.toArray(blobIM.instanceMatrix.array, blobN * 16);
          blobN++;
        }
      }

      /* 精简血条：Boss 已有顶部专属血条不叠浮条；满血普通小怪不显条，受损/精英/词缀显条 */
      if (e.deployT <= 0 && e.kind !== 'boss' && barN < BAR_CAP &&
          (e.hp < e.maxhp - 0.001 || e.elite || e.affix || e.bounty)) {
        var ratio = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxhp)));
        var bw = Math.min(1.75, Math.max(1.05, (e.barW || 2) * 0.66)), bh = 0.15;
        var cx = e.m.position.x, cy = e.r + 1.42, cz = e.m.position.z;
        _q.copy(cam.quaternion);
        /* 背景框 */
        _pos.set(cx, cy, cz); _scl.set(bw + 0.07, bh + 0.05, 1);
        _mat4.compose(_pos, _q, _scl);
        _mat4.toArray(barBgIM.instanceMatrix.array, barN * 16);
        /* 填充条（左端对齐，按血条比例缩短，沿屏幕右向量偏移） */
        var fw = Math.max(0.02, bw * ratio);
        _off.set(-(bw - fw) * 0.5, 0, 0).applyQuaternion(_q);
        _pos.set(cx + _off.x, cy + _off.y, cz + _off.z); _scl.set(fw, bh, 1);
        _mat4.compose(_pos, _q, _scl);
        _mat4.toArray(barFillIM.instanceMatrix.array, barN * 16);
        var hex = e.hit > 0 ? 0xffffff : (e.elite ? 0xffd33d : (ratio > 0.5 ? 0x39ff88 : (ratio > 0.25 ? 0xffd33d : 0xff4d6d)));
        _col.setHex(hex);
        var fp = barN * 3;
        barFillIM.instanceColor.array[fp] = _col.r; barFillIM.instanceColor.array[fp + 1] = _col.g; barFillIM.instanceColor.array[fp + 2] = _col.b;
        barN++;
      }
    }

    var activeBuckets = 0, totalInst = 0;
    for (i = 0; i < bucketList.length; i++) {
      b = bucketList[i];
      b.im.count = b.n;
      if (b.n > 0) {
        activeBuckets++; totalInst += b.n;
        uploadRange(b.im.instanceMatrix, b.n * 16);
        uploadRange(b.im.instanceColor, b.n * 3);
        uploadRange(b.geo.attributes.aEmis, b.n * 3);
      }
    }
    eyeIM.count = eyeN; if (eyeN > 0) uploadRange(eyeIM.instanceMatrix, eyeN * 16);
    blobIM.count = blobN; if (blobN > 0) uploadRange(blobIM.instanceMatrix, blobN * 16);
    barBgIM.count = barN; barFillIM.count = barN;
    if (barN > 0) { uploadRange(barBgIM.instanceMatrix, barN * 16); uploadRange(barFillIM.instanceMatrix, barN * 16); uploadRange(barFillIM.instanceColor, barN * 3); }
    window.__NS_INST_ACTIVE__ = { buckets: activeBuckets, instances: totalInst, bars: barN, eyes: eyeN, blobs: blobN };
  }

  var _col = null;
  function _whiteCol() { if (!_whiteCol._c) _whiteCol._c = new THREE.Color(0xffffff); return _whiteCol._c; }

  function install() {
    if (installed || typeof scene === 'undefined' || !scene) return false;
    installed = true;
    ensureScratch();
    _col = new THREE.Color();
    ensureAux();

    /* 启动预创建全部兵种实例化批次（固定目录有界缓存）：
       避免运行中途首次遇到新兵种时才克隆批次几何，消除 b63_leak 可见的懒分配增长与首刷烘焙尖峰。 */
    try {
      if (typeof b58EnsureDef === 'function' && typeof EK !== 'undefined') {
        for (var pk in EK) {
          if (pk === 'boss' || pk === 'core') continue;
          var def = b58EnsureDef(pk);
          if (!def || !def.segs) continue;
          for (var sn in def.segs) {
            var sd = def.segs[sn];
            if (sd.a) getBucket(pk + '|' + sn + '|armor', sd.a, 'armor');
            if (sd.g) getBucket(pk + '|' + sn + '|glow', sd.g, 'glow');
          }
        }
      }
    } catch (e) { window.__NS_INST_PRE_ERR__ = String(e && e.message || e); }
    var prevSpawn = window.spawnEnemy;
    if (typeof prevSpawn === 'function') {
      window.spawnEnemy = function (kind, x, z, deployOverride, noAffix) {
        var e = prevSpawn.apply(this, arguments);
        try { prepareEnemy(e); } catch (err) {}
        return e;
      };
    }
    /* 兼容运行时直接以变量名调用 spawnEnemy 的脚本作用域：
       classic script function 声明与 window 属性同一绑定，上面已同步替换。 */

    var prevOnBefore = scene.onBeforeRender;
    scene.onBeforeRender = function (rendererArg, sceneArg, cameraArg, renderTargetArg) {
      try { if (prevOnBefore) prevOnBefore.call(scene, rendererArg, sceneArg, cameraArg, renderTargetArg); } catch (e) {}
      try { syncBatches(); } catch (err) { try { window.__NS_INST_ERR__ = String(err && err.stack || err); } catch (e2) {} }
    };
    window.__NS_INST_WARM_SAMPLES__ = function () {
      ensureMaterials(); ensureScratch();
      var mk = function (mat) {
        var g = new THREE.PlaneGeometry(0.2, 0.2);
        var arr = new Float32Array(16 * 3).fill(1);
        g.setAttribute('aEmis', new THREE.InstancedBufferAttribute(new Float32Array(16 * 3).fill(0.5), 3));
        var im = new THREE.InstancedMesh(g, mat, 16);
        im.instanceColor = new THREE.InstancedBufferAttribute(arr, 3);
        im.count = 1; im.frustumCulled = false;
        return im;
      };
      return [mk(sharedArmorMat), mk(sharedGlowMat)];
    };
    window.__NS_INST_STATS__ = function () {
      return { bucketTotal: bucketList.length, active: window.__NS_INST_ACTIVE__ || null, err: window.__NS_INST_ERR__ || null };
    };
    return true;
  }

  if (typeof scene !== 'undefined' && scene) install();
  else window.addEventListener('DOMContentLoaded', install);
})();
