/* __NS_NEW5_CORE__
   NOVA STRIKE · NEW 5 核心战斗视觉/节奏补丁模块
   - nsIsFixedSurvival(g)：识别固定场地生存模式（独立生存页 g.fixedArena 或托管生存 __NS_SURVIVAL__.state.screen==='play'），
     仅用于跳过战役「清房收尾 / 90s 拉人」逻辑；不触碰普通战役/无尽/合作/对战的清房与传送门规则。
   - nsNew5RenderBullets(t)：敌方红色子弹专用「白热芯 + 鲜红体 + 暗色描边环 + 柔和外晕」标记层。
     全部敌弹共用 1 个 InstancedMesh（最多 160 颗，仅 1 个额外 draw call），NormalBlending 保证暗色描边在
     爆炸火光、红色预警圈或亮色地板上也能压住背景；HDR instanceColor 让红环触发 Bloom 辉光。
   本模块不读写存档字段、不注册新的事件监听器、不创建额外计时器。
*/
const NS_EB_HALO = { init: false, mesh: null, dummy: null, max: 160 };

function nsIsFixedSurvival(g) {
  try {
    if (g && g.fixedArena) return true;
    const w = (typeof window !== 'undefined') ? window.__NS_SURVIVAL__ : null;
    return !!(w && w.state && w.state.screen === 'play');
  } catch (_e) { return false; }
}

function nsEbHaloTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const x = cv.getContext('2d');
  const cx = 64, cy = 64;
  // 1) 外层柔和红晕（alpha 渐隐）
  const gGlow = x.createRadialGradient(cx, cy, 40, cx, cy, 64);
  gGlow.addColorStop(0, 'rgba(255,26,64,0.44)');
  gGlow.addColorStop(0.45, 'rgba(255,24,58,0.20)');
  gGlow.addColorStop(1, 'rgba(255,24,58,0)');
  x.fillStyle = gGlow;
  x.beginPath(); x.arc(cx, cy, 64, 0, Math.PI * 2); x.fill();
  // 2) 深色描边外环（普通混合可遮挡后方高亮爆炸/预警圈，形成强对比轮廓）
  x.fillStyle = 'rgba(30,3,11,0.95)';
  x.beginPath(); x.arc(cx, cy, 44, 0, Math.PI * 2); x.fill();
  // 3) 饱和鲜红主体
  const gBody = x.createRadialGradient(cx, cy, 4, cx, cy, 35);
  gBody.addColorStop(0, '#fff0f5');
  gBody.addColorStop(0.36, '#ff4d70');
  gBody.addColorStop(0.80, '#ff143c');
  gBody.addColorStop(1, '#ff0b30');
  x.fillStyle = gBody;
  x.beginPath(); x.arc(cx, cy, 35, 0, Math.PI * 2); x.fill();
  // 4) 白热中心点
  x.fillStyle = '#ffffff';
  x.beginPath(); x.arc(cx, cy, 10.5, 0, Math.PI * 2); x.fill();

  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  return t;
}

function nsEbHaloEnsure() {
  if (NS_EB_HALO.init) return !!NS_EB_HALO.mesh;
  NS_EB_HALO.init = true;
  try {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      map: nsEbHaloTexture(), transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.NormalBlending, opacity: 0.97
    });
    const im = new THREE.InstancedMesh(geo, mat, NS_EB_HALO.max);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.renderOrder = 5;
    im.count = 0;
    const c = new THREE.Color().setRGB(1.42, 0.97, 1.0);
    for (let i = 0; i < NS_EB_HALO.max; i++) im.setColorAt(i, c);
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    NS_EB_HALO.dummy = new THREE.Object3D();
    NS_EB_HALO.mesh = im;
  } catch (_e) { NS_EB_HALO.mesh = null; }
  return !!NS_EB_HALO.mesh;
}

function nsNew5RenderBullets(t) {
  if (!nsEbHaloEnsure()) return;
  const im = NS_EB_HALO.mesh, d = NS_EB_HALO.dummy;
  try {
    if (typeof scene === 'undefined' || !scene) return;
    if (im.parent !== scene) scene.add(im);
    if (typeof state === 'undefined' || state !== 'play' || typeof ebullets === 'undefined' || !ebullets || !ebullets.length || typeof cam === 'undefined' || !cam) {
      if (im.count !== 0) { im.count = 0; im.instanceMatrix.needsUpdate = true; }
      return;
    }
    const n = Math.min(NS_EB_HALO.max, ebullets.length);
    const q = cam.quaternion;
    for (let i = 0; i < n; i++) {
      const b = ebullets[i];
      if (!b) { d.position.set(0, -50, 0); d.scale.setScalar(0.001); }
      else {
        d.position.set(b.x, 1.02, b.z);
        const bs = (b.m && b.m.scale && b.m.scale.x > 0.01) ? b.m.scale.x : 1;
        const s = (bs >= 1 ? bs : 1.0) * 1.56;
        d.scale.set(s, s, s);
      }
      d.quaternion.copy(q);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    }
    im.count = n;
    im.instanceMatrix.needsUpdate = true;
  } catch (_e) {}
}
