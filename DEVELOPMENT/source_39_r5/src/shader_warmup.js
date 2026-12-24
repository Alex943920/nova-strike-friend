/* =====================================================================
   NOVA STRIKE — INTERNAL ONLY · WebGL 着色器预热（消除战斗中首次渲染编译卡顿）
   ---------------------------------------------------------------------
   用 compile(warmGroup, cam, scene) 第三参数复用真实主场景的光源环境（Three
   program 缓存键包含点/方向光数量，必须光源环境一致才命中缓存）。
   warmGroup 从不加入主 scene，零视觉污染；材质只做引用或一次性小样本不重复创建。
   ===================================================================== */
(function () {
  'use strict';
  if (window.__NS_SHADER_WARM__) return;
  window.__NS_SHADER_WARM__ = true;

  var warmGroup = null, tinyGeo = null, baseMats = [];
  var built = false, warming = false, lastWarmMs = 0, warmCount = 0;

  function ensureGroup() {
    if (built) return;
    built = true;
    tinyGeo = new THREE.PlaneGeometry(0.2, 0.2);
    tinyGeo.userData = { b65shared: true };
    warmGroup = new THREE.Group();
    warmGroup.matrixAutoUpdate = false;

    var seen = Object.create(null);
    function addMat(m) {
      if (!m || !m.isMaterial || seen[m.uuid]) return;
      seen[m.uuid] = 1;
      var mm = new THREE.Mesh(tinyGeo, m);
      mm.frustumCulled = false;
      warmGroup.add(mm);
    }

    try {
      if (typeof mat !== 'undefined' && mat) for (var k in mat) { if (mat[k] && mat[k].isMaterial) addMat(mat[k]); }
    } catch (e) {}
    try { if (typeof SHADOW_MAT !== 'undefined') addMat(SHADOW_MAT); } catch (e) {}
    try { if (typeof BAR_BACK_MAT !== 'undefined') addMat(BAR_BACK_MAT); } catch (e) {}
    try { if (typeof BAR_FILL !== 'undefined') { for (var bk in BAR_FILL) addMat(BAR_FILL[bk]); } } catch (e) {}

    /* Boss 原版非实例化 armor/glow 材质变体（与 b58BuildModel 参数一致） */
    try {
      if (typeof EK !== 'undefined') {
        var col = new THREE.Color(0xffffff);
        var am = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: col.clone().multiplyScalar(0.12), emissiveIntensity: 0.55, roughness: 0.22, metalness: 0.86, flatShading: true });
        var gm = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: col.clone(), emissiveIntensity: 1.8, roughness: 0.25, metalness: 0.35, flatShading: true });
        addMat(am); addMat(gm);
      }
    } catch (e) {}

    /* 地面危险圆盘与炸弹圆环（复用真实材质生成器，预热后样本材质不 dispose 以免影响共享，量仅 2 个） */
    try { if (typeof makeHazardMaterial === 'function') addMat(makeHazardMaterial()); } catch (e) {}
    try { if (typeof b60NewWarnMat === 'function') {
      var wm = b60NewWarnMat(B60_FS_CIRCLE); addMat(wm);
    } } catch (e) {}

    /* 我们的 InstancedMesh 材质（含 instanceColor 与 aEmis 属性，确保 USE_INSTANCING_COLOR 等变体一致） */
    try {
      if (typeof window.__NS_INST_WARM_SAMPLES__ === 'function') {
        var samples = window.__NS_INST_WARM_SAMPLES__();
        for (var i = 0; i < samples.length; i++) if (samples[i]) warmGroup.add(samples[i]);
      }
    } catch (e) {}
  }

  window.nsWarmShaders = function (useAsync) {
    if (typeof renderer === 'undefined' || !renderer || typeof cam === 'undefined' || !cam || typeof scene === 'undefined') return Promise.resolve(0);
    ensureGroup();
    var t0 = performance.now();
    var prevRT = null;
    try { prevRT = renderer.getRenderTarget(); } catch (e) {}
    var targets = [];
    try {
      if (typeof POST !== 'undefined' && POST.enabled && (typeof QUALITY === 'undefined' || !QUALITY.low) && typeof postEnsure === 'function' && postEnsure() && POST.rtScene) {
        targets.push(POST.rtScene);
      }
    } catch (e) {}
    /* 同时预热一次直出屏幕变体（万一后处理降档或菜单直出）；只补一次避免重复 */
    if (!window.__NS_WARM_SCREEN_DONE__) { targets.push(null); window.__NS_WARM_SCREEN_DONE__ = true; }
    if (!targets.length) targets.push(null);

    var t0 = performance.now();
    var tasks = [];
    for (var i = 0; i < targets.length; i++) {
      try {
        renderer.setRenderTarget(targets[i]);
        if (useAsync && typeof renderer.compileAsync === 'function') {
          /* compileAsync 第一行同步执行 compile 创建 program（以当前 renderTarget 决定色彩空间），恢复后立即异步等待链接 */
          var pr = renderer.compileAsync(warmGroup, cam, scene);
          tasks.push(pr);
        } else {
          renderer.compile(warmGroup, cam, scene);
        }
      } catch (e) {
        window.__NS_WARM_STATS__ = { error: String(e && e.message || e) };
      }
    }
    try { renderer.setRenderTarget(prevRT); } catch (e) {}
    lastWarmMs = performance.now() - t0; warmCount++;
    if (tasks.length) {
      return Promise.all(tasks).then(function () {
        window.__NS_WARM_STATS__ = { count: warmCount, kickMs: Math.round(lastWarmMs), programs: renderer.info.programs ? renderer.info.programs.length : 0 };
        return 1;
      }).catch(function () { return 0; });
    }
    window.__NS_WARM_STATS__ = { count: warmCount, lastMs: Math.round(lastWarmMs), parallel: false, programs: renderer.info.programs ? renderer.info.programs.length : 0 };
    return Promise.resolve(1);
  };

  function install() {
    if (typeof renderer === 'undefined' || !renderer) { setTimeout(install, 200); return; }
    /* 菜单空闲异步预热（不阻塞首次交互） */
    setTimeout(function () { try { window.nsWarmShaders(false); } catch (e) {} }, 900);
    /* newRun 后（转场期间、玩家可行动前）同步补齐本幕主题与武器材质 */
    if (typeof newRun === 'function') {
      var origNR = newRun;
      window.newRun = function (a, b) {
        var r = origNR.apply(this, arguments);
        try { window.nsWarmShaders(false); } catch (e) {}
        return r;
      };
    }
    if (typeof nextRoom === 'function') {
      var origNext = nextRoom;
      window.nextRoom = function () {
        var r = origNext.apply(this, arguments);
        try { window.nsWarmShaders(false); } catch (e) {}
        return r;
      };
    }

  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else setTimeout(install, 100);
})();
