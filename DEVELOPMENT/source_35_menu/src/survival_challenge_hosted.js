/* =====================================================================
   NOVA STRIKE B67 · 生存挑战（HOSTED 版：供 B67 主菜单重制接入）
   ---------------------------------------------------------------------
   来源：34_B67_生存挑战/survival_challenge.js（玩法/曲线/数值/存档键完全不变）。
   仅新增 host 模式分支（window.NSM_HOST_SURVIVAL === true 时启用）：
     - 启动后不自动弹出 #nsvStart 选武器界面，保持 idle 等待主菜单调用；
     - 暴露 __NS_SURVIVAL__.hostLaunch(ids, diff, aim) 由主菜单的
       DEPLOYMENT CONFIGURATION 驱动真实的 launch() 进场；
     - 结算 / 暂停 ABORT / 更换武器回到主菜单的生存部署页，而不是内置 overlay；
     - 暂停菜单 ABORT 按钮在生存局中走生存退出，在其它模式中保持原版结算行为。
   原有独立页面 34_B67_生存挑战/nova_strike_survival.html 不受影响。
   ===================================================================== */
/* =====================================================================
   NOVA STRIKE B67 · 生存挑战（原始独立页面注释保留）

   用法：build_survival.py 把本脚本追加到 B67 BUILD 4.3 副本的正文结束标签前，
   生成 nova_strike_survival.html；源文件 nova_strike_B67.html 只读不动。

   内容：
   - 固定使用压力测试同款地图：极限难度第 1 关环形场地，无传送门、无房间
     推进、无升级卡；怪潮到达速率 λ(t)=base+ramp×t 无上限增长，先进待入场
     队列，场上过密（≥hot）时每 crowdgap 秒只放一只，位置不够就等。
   - 开局前由玩家自选 3 件武器（8 选 3，不可重复）：点卡片加入/移出，选择
     顺序即 1/2/3 槽位，第一件为开局武器；Q / 1-3 在局内切换。
   - 玩家用局内真实操作与真实数值（与 B67 单人完全一致，无任何 AI 增益）。
   - 难度 NORMAL / MEDIUM / EXTREME 与瞄准 AUTO-LOCK / MOUSE AIM 可在开局
     前切换；难度默认 EXTREME（与地图/压力测试一致）。
   - 记录本难度最佳存活时间、击杀与出战组合（localStorage）。
   ===================================================================== */
(function () {
  'use strict';
  if (window.__NS_SURVIVAL__) return;

  /* ------------------------------------------------------------------ */
  var WIDS = ['pulse', 'scatter', 'rail', 'arc', 'phantom', 'singularity', 'flamer', 'seeker'];
  var ROLES = {
    pulse: '均衡自动步枪',
    scatter: '近距霰弹 · 5 弹丸',
    rail: '贯穿直线 · 4 穿透',
    arc: '连锁闪电 · 2 连锁',
    phantom: '超高射速 · 持续压制',
    singularity: '单发重炮 · 范围爆破',
    flamer: '扇形烈焰 · 点燃',
    seeker: '追踪微型导弹 · 2 连发'
  };
  var DIFFS = ['normal', 'medium', 'extreme'];
  var DIFF_LABEL = { normal: 'NORMAL', medium: 'MEDIUM', extreme: 'EXTREME' };
  var DEFAULT_LOADOUT = ['pulse', 'rail', 'scatter'];
  var LS_LOADOUT = 'nsSurvLoadout67_v1';
  var LS_DIFF = 'nsSurvDiff67_v1';
  var LS_BEST = 'nsSurvBest67_v1';
  var LS_AIM = 'nsSurvAim67_v1';

  /* same arrival curve / entry pacing as the AI stress test page */
  var CFG = {
    base: 1.20, ramp: 0.020, hot: 16, gap: 0.07, crowdgap: 0.70,
    sep: 2.2, relax: 1.2, pd: 7
  };

  var H = {
    booted: false, screen: 'loadout', running: false, ended: false,
    t: 0, lastT: 0, arriveAcc: 0, entryT: 0,
    queue: 0, arrivals: 0, spawned: 0,
    alive: 0, kills: 0, kills0: 0, rolls: 0, roll0: 0,
    peakAlive: 0, peakQueue: 0, dmg: 0, hits: 0, rate: CFG.base, peakRate: 0,
    bySrc: {}, fps: 60, err: null,
    loadout: DEFAULT_LOADOUT.slice(), diff: 'extreme'
  };
  var Sel = { loadout: DEFAULT_LOADOUT.slice(), diff: 'extreme' };
  var ui = {}, lastUi = 0, lastRaf = 0, tipTimer = 0, errShown = false;

  var HUD_DEFAULT_TIP = '点武器卡加入或移出 · 3 件不可重复 · 键盘 1–8 可快速切换';

  /* ------------------------------------------------------------------ */
  function $(id) { return document.getElementById(id); }
  function fmtT(s) {
    s = Math.max(0, +s || 0);
    var m = Math.floor(s / 60), ss = s - m * 60;
    return m + ':' + (ss < 10 ? '0' : '') + ss.toFixed(1);
  }
  function f1(n) { return (Math.round((+n || 0) * 10) / 10).toFixed(1); }
  function hex6(c) { return ('000000' + (c | 0).toString(16)).slice(-6); }
  function rgb3(c) { c = c | 0; return ((c >> 16) & 255) + ',' + ((c >> 8) & 255) + ',' + (c & 255); }

  function readJSON(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return (v === null || v === undefined) ? fallback : v; }
    catch (e) { return fallback; }
  }
  function writeJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }

  function cleanList(arr) {
    var out = [];
    if (!Array.isArray(arr)) return out;
    for (var i = 0; i < arr.length; i++) {
      var w = arr[i];
      if (typeof w === 'string' && WIDS.indexOf(w) >= 0 && out.indexOf(w) < 0) out.push(w);
    }
    return out;
  }
  function readSavedLoadout() {
    var a = cleanList(readJSON(LS_LOADOUT, null));
    return a.length === 3 ? a : DEFAULT_LOADOUT.slice();
  }
  function readSavedDiff() {
    var d = readJSON(LS_DIFF, 'extreme');
    return DIFFS.indexOf(d) >= 0 ? d : 'extreme';
  }
  function readBests() {
    var raw = readJSON(LS_BEST, {}), out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (var i = 0; i < DIFFS.length; i++) {
      var k = DIFFS[i], b = raw[k];
      if (!b || typeof b !== 'object' || !isFinite(+b.t)) continue;
      out[k] = {
        t: Math.max(0, +b.t), kills: Math.max(0, b.kills | 0), dmg: Math.max(0, +b.dmg || 0),
        loadout: cleanList(b.loadout).length === 3 ? cleanList(b.loadout) : null
      };
    }
    return out;
  }
  function writeBests(b) { writeJSON(LS_BEST, b); }

  function weaponIcon(id, size) {
    var W = WEAPONS[id];
    if (!W) return '';
    try { return iconSvg('w_' + id, '#' + hex6(W.col), 'rgba(0,150,220,.18)', size); }
    catch (e) { return '<b style="font-size:' + Math.round(size * 0.82) + 'px;line-height:1;color:#' + hex6(W.col) + '">' + W.i + '</b>'; }
  }
  function loadoutNames(ids) {
    return (ids || []).map(function (id) { return (WEAPONS[id] && WEAPONS[id].n) || id; }).join(' / ');
  }

  /* ------------------------------------------------------------------ */
  function buildUI() {
    var css = document.createElement('style');
    css.id = 'nsvCss';
    css.textContent = [
      '#nsvHud{position:fixed;left:12px;bottom:12px;z-index:99970;pointer-events:none;font:12px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;color:#d9f6ff;',
      ' background:rgba(5,10,18,.82);border:1px solid rgba(0,229,255,.38);border-radius:12px;padding:10px 13px 9px;min-width:262px;box-shadow:0 4px 24px rgba(0,0,0,.45),0 0 18px rgba(0,229,255,.12);',
      ' user-select:none;-webkit-user-select:none;backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px)}',
      '#nsvHud .hh{font-size:12.5px;font-weight:700;letter-spacing:.6px;color:#7dffe6;margin-bottom:6px;display:flex;justify-content:space-between;gap:10px;align-items:center}',
      '#nsvHud .hh small{font-weight:500;color:#8fb8d0;letter-spacing:0}',
      '#nsvHud .gg{display:grid;grid-template-columns:1fr 1fr;gap:1px 14px;font-size:12px}',
      '#nsvHud .gg div{display:flex;justify-content:space-between;gap:8px;white-space:nowrap}',
      '#nsvHud .gg span{color:#8fb8d0}',
      '#nsvHud .gg b{color:#fff;font-variant-numeric:tabular-nums;font-weight:600}',
      '#nsvHud .gg b.hot{color:#ff6b8f}',
      '#nsvHud .gg b.gold{color:#ffd45a}',
      '#nsvHud .nn{margin-top:6px;font-size:10.5px;color:#7fa2b8;border-top:1px solid rgba(125,255,230,.16);padding-top:5px}',

      '#nsvStart,#nsvEnd{position:fixed;inset:0;z-index:99980;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;display:flex;justify-content:center;color:#e8f7ff}',
      '#nsvStart *,#nsvEnd *,#nsvHud *{box-sizing:border-box}',
      '#nsvStart.hidden,#nsvEnd.hidden{display:none!important}',
      '#nsvStart{align-items:flex-start;overflow-y:auto;padding:22px 22px 26px;background:radial-gradient(ellipse at 50% 30%,rgba(6,16,28,.74) 0%,rgba(2,5,11,.93) 70%,rgba(1,3,7,.97) 100%);backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px)}',
      '#nsvStart .wrap{width:min(1280px,100%);margin:auto}',
      '#nsvStart .head{display:flex;justify-content:space-between;align-items:flex-end;gap:18px;margin-bottom:10px}',
      '#nsvStart .kick{font-size:10.5px;font-weight:800;letter-spacing:2.6px;color:#52e8ff;margin-bottom:5px}',
      '#nsvStart h1{font-size:clamp(28px,3.2vw,42px);font-weight:900;line-height:1.05;margin:0 0 7px;letter-spacing:.5px;color:#f2fbff;text-shadow:0 0 26px rgba(0,229,255,.35);display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}',
      '#nsvStart h1 em{font-style:normal;font-size:.38em;letter-spacing:5px;color:#ffd45a;font-weight:800;text-shadow:0 0 14px rgba(255,200,70,.3)}',
      '#nsvStart .lead{font-size:12px;line-height:1.55;color:#92b4cc;margin:0;max-width:760px}',
      '#nsvStart .best{flex:none;text-align:right;font-size:10.5px;line-height:1.5;color:#8fb8d0;padding:8px 12px;border:1px solid rgba(255,212,90,.25);border-radius:10px;background:rgba(20,16,6,.42);min-width:206px;max-width:300px}',
      '#nsvStart .best b{display:block;font:800 20px/1.15 "SF Mono",ui-monospace,Menlo,Consolas,monospace;color:#ffd45a;letter-spacing:.5px}',
      '#nsvStart .best small{display:block;color:#9fb3c4;font-size:10px;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '#nsvStart .loadbar{display:flex;align-items:center;gap:12px;margin:10px 0 10px;padding:8px 10px;border:1px solid rgba(92,200,255,.2);border-radius:12px;background:rgba(8,18,32,.72)}',
      '#nsvStart .lbl{font-size:12px;font-weight:700;color:#cfe9f8;white-space:nowrap;flex:none}',
      '#nsvStart .lbl b{color:#7dffe6;font-size:15px}',
      '#nsvStart .lbl small{display:block;font-weight:500;font-size:10px;color:#7e9ab0;margin-top:2px;white-space:normal}',
      '#nsvStart .slots{display:flex;gap:8px;flex:1;min-width:0;justify-content:flex-end}',
      '#nsvStart .slot{flex:0 1 190px;min-width:0;height:42px;border-radius:9px;border:1px dashed rgba(120,170,200,.32);display:flex;align-items:center;gap:7px;padding:0 9px;font-size:11px;color:#6d8ba2;background:rgba(4,10,18,.45);font-family:inherit}',
      '#nsvStart button.slot{cursor:pointer}',
      '#nsvStart button.slot.full{width:auto;border-style:solid;border-color:var(--wc);background:linear-gradient(180deg,var(--wcs),rgba(5,12,22,.85));color:#fff}',
      '#nsvStart button.slot.full:hover{filter:brightness(1.18)}',
      '#nsvStart .slot .n{flex:none;width:18px;height:18px;border-radius:5px;display:inline-flex;align-items:center;justify-content:center;font:800 10px/1 ui-monospace,Menlo,monospace;background:rgba(0,0,0,.4);color:var(--wc,#7dffe6);border:1px solid var(--wc,#3a5a70)}',
      '#nsvStart .slot b{font-weight:800;font-size:10.5px;letter-spacing:.4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
      '#nsvStart .slot .rm{margin-left:auto;flex:none;color:#8fa8bb;font-size:11px}',
      '#nsvStart .slot svg{flex:none}',
      '#nsvStart .grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}',
      '#nsvStart .card{position:relative;text-align:left;padding:10px 11px 8px;border-radius:12px;border:1.5px solid rgba(100,150,190,.25);background:linear-gradient(160deg,rgba(19,37,60,.93),rgba(7,15,28,.96));color:#e8f7ff;cursor:pointer;font-family:inherit;display:flex;flex-direction:column;gap:5px;min-height:124px;transition:transform .12s ease,border-color .15s,box-shadow .15s,background .15s}',
      '#nsvStart .card:hover{transform:translateY(-2px);border-color:var(--wc);box-shadow:0 8px 22px rgba(0,0,0,.4)}',
      '#nsvStart .card.on{border-color:var(--wc);background:linear-gradient(160deg,var(--wcs),rgba(7,15,28,.96) 76%);box-shadow:inset 0 0 0 1px var(--wc),0 8px 24px rgba(0,0,0,.4),0 0 18px var(--wcs)}',
      '#nsvStart .card .ctop{display:flex;align-items:center;gap:8px;padding-right:26px}',
      '#nsvStart .card .ic{flex:none;width:38px;height:38px;display:flex;align-items:center;justify-content:center;border-radius:9px;background:rgba(3,10,20,.55);border:1px solid rgba(255,255,255,.07)}',
      '#nsvStart .card .nm{font-size:12.5px;font-weight:900;letter-spacing:.6px;line-height:1.2;color:#f2fbff;min-width:0}',
      '#nsvStart .card .nm small{display:block;font-size:10px;font-weight:700;letter-spacing:.1px;color:var(--wc);margin-top:3px;white-space:normal}',
      '#nsvStart .card .ord{position:absolute;right:8px;top:8px;width:22px;height:22px;border-radius:50%;display:none;align-items:center;justify-content:center;font:900 12px/1 ui-monospace,Menlo,monospace;color:#031018;background:var(--wc);box-shadow:0 0 12px var(--wc)}',
      '#nsvStart .card.on .ord{display:flex}',
      '#nsvStart .card .stat{font:600 9.5px/1.4 "SF Mono",ui-monospace,Menlo,Consolas,monospace;color:#84a8bf;letter-spacing:.1px;margin-top:auto;padding-top:4px;border-top:1px solid rgba(130,180,220,.12)}',
      '#nsvStart .card.on .stat{color:#b9d6e8}',
      '#nsvStart .tip{font-size:10.5px;color:#7f9fb5;margin:7px 2px 0;min-height:15px}',
      '#nsvStart .tip.warn{color:#ffb86b}',
      '#nsvStart .opts{display:flex;align-items:center;flex-wrap:wrap;gap:8px 18px;margin-top:8px;padding-top:10px;border-top:1px solid rgba(100,170,210,.16)}',
      '#nsvStart .opt{display:flex;align-items:center;gap:8px}',
      '#nsvStart .opt>span{font-size:10px;font-weight:800;letter-spacing:1.3px;color:#7e9fb6}',
      '#nsvStart .seg{display:inline-flex;border:1px solid rgba(100,160,200,.26);border-radius:8px;overflow:hidden;background:rgba(4,10,18,.5)}',
      '#nsvStart .seg button{border:0;border-right:1px solid rgba(100,160,200,.16);background:transparent;color:#8fb0c6;font:700 10.5px/1 inherit;padding:7px 10px;cursor:pointer;letter-spacing:.5px}',
      '#nsvStart .seg button:last-child{border-right:0}',
      '#nsvStart .seg button:hover{color:#fff}',
      '#nsvStart .seg button.on{color:#04201b;background:linear-gradient(180deg,#9fffe0,#12d6b0)}',
      '#nsvStart .seg button[data-diff="extreme"].on{color:#2a0410;background:linear-gradient(180deg,#ffb0c6,#ff5a86)}',
      '#nsvStart .keys{margin-left:auto;font-size:10px;color:#7693a9;letter-spacing:.2px;text-align:right}',
      '#nsvStart .foot{display:flex;align-items:center;gap:10px;margin-top:11px;flex-wrap:wrap}',
      '#nsvStart .mini{border:1px solid rgba(110,170,210,.3);background:rgba(8,18,30,.6);color:#a9c9dc;font:700 11px/1 inherit;padding:8px 12px;border-radius:8px;cursor:pointer}',
      '#nsvStart .mini:hover{border-color:#5ce9ff;color:#fff}',
      '#nsvStart .go{margin-left:auto;border:0;cursor:pointer;padding:12px 26px;border-radius:10px;font:900 14px/1 inherit;letter-spacing:1px;color:#031c19;background:linear-gradient(180deg,#b9ffe9,#18e0b8 55%,#0aa18e);box-shadow:0 8px 24px rgba(0,220,180,.25),inset 0 1px 0 rgba(255,255,255,.4)}',
      '#nsvStart .go:hover{filter:brightness(1.08)}',
      '#nsvStart .go:disabled{cursor:not-allowed;filter:grayscale(.75) brightness(.62);box-shadow:none}',
      '#nsvStart .fnote{font-size:10.5px;color:#7f9fb5;max-width:560px}',

      '#nsvEnd{align-items:center;padding:24px;background:radial-gradient(ellipse at center,rgba(24,6,12,.8),rgba(2,4,9,.96));backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px)}',
      '#nsvEnd .card2{width:min(590px,100%);max-height:94vh;overflow-y:auto;background:rgba(8,15,26,.97);border:1px solid rgba(255,110,150,.5);border-radius:18px;padding:22px 26px 18px;text-align:center;box-shadow:0 12px 60px rgba(0,0,0,.65),0 0 36px rgba(255,80,130,.15)}',
      '#nsvEnd h2{margin:0;font-size:22px;letter-spacing:2px;color:#ff7a9d;font-weight:900}',
      '#nsvEnd .endsub{font-size:11.5px;color:#8faec3;margin-top:5px;line-height:1.65}',
      '#nsvEnd .endt{font:800 54px/1.1 "SF Mono",ui-monospace,Menlo,Consolas,monospace;color:#7dffe6;margin:10px 0 2px;letter-spacing:1px;text-shadow:0 0 24px rgba(0,229,255,.35)}',
      '#nsvEnd .endlbl{font-size:10.5px;color:#8fb8d0;letter-spacing:2.4px}',
      '#nsvEnd .endstats{display:grid;grid-template-columns:1fr 1fr;gap:0 18px;margin:14px 0 6px;text-align:left;font-size:12.5px}',
      '#nsvEnd .endstats div{display:flex;justify-content:space-between;gap:12px;border-bottom:1px dashed rgba(125,255,230,.14);padding:4px 0 5px}',
      '#nsvEnd .endstats span{color:#8fb8d0}',
      '#nsvEnd .endstats b{color:#fff;font-variant-numeric:tabular-nums;white-space:nowrap}',
      '#nsvEnd .endhit{font-size:11px;color:#8faec3;min-height:16px;margin-top:6px}',
      '#nsvEnd .endbest{font-size:12px;color:#ffd45a;margin-top:7px;min-height:18px;font-weight:700}',
      '#nsvEnd .endbtns{display:flex;justify-content:center;gap:10px;margin-top:14px;flex-wrap:wrap}',
      '#nsvEnd .go{margin-left:0;border:0;cursor:pointer;padding:12px 24px;border-radius:10px;font:900 13.5px/1 inherit;letter-spacing:.8px;color:#031c19;background:linear-gradient(180deg,#b9ffe9,#18e0b8 55%,#0aa18e);box-shadow:0 8px 24px rgba(0,220,180,.25),inset 0 1px 0 rgba(255,255,255,.4)}',
      '#nsvEnd .go:hover{filter:brightness(1.08)}',
      '#nsvEnd .ghost{border:1px solid rgba(120,180,220,.35);background:rgba(8,18,30,.65);color:#cfe9f8;font:800 13.5px/1 inherit;padding:12px 20px;border-radius:10px;cursor:pointer;letter-spacing:.8px}',
      '#nsvEnd .ghost:hover{border-color:#5ce9ff;color:#fff}',

      '@media (max-width:900px){#nsvStart .grid{grid-template-columns:repeat(3,minmax(0,1fr))}#nsvStart .best{display:none}#nsvStart .keys{margin-left:0;text-align:left;width:100%}}',
      '@media (max-width:780px){#nsvStart{padding:16px 14px 22px}#nsvStart .grid{grid-template-columns:repeat(2,minmax(0,1fr))}#nsvStart .loadbar{align-items:flex-start;flex-wrap:wrap}#nsvStart .slots{justify-content:flex-start;width:100%;flex-wrap:wrap}#nsvStart .slot{flex:1 1 140px}#nsvStart .foot .go{width:100%;order:5}#nsvEnd .endstats{grid-template-columns:1fr}#nsvHud{transform:scale(.86);transform-origin:left bottom}}',
      '@media (pointer:coarse){#nsvHud{left:50%;right:auto;top:10px;bottom:auto;transform:translateX(-50%) scale(.8);transform-origin:top center}}'
    ].join('\n');
    document.head.appendChild(css);

    /* ---- in-run HUD box ---- */
    var box = document.createElement('div');
    box.id = 'nsvHud';
    box.style.display = 'none';
    box.innerHTML = [
      '<div class="hh"><span>◆ 生存挑战 <small>SURVIVAL</small></span><small id="nsvDiffTag">EXTREME</small></div>',
      '<div class="gg">',
      '  <div><span>存活时间</span><b id="nsvT">0:00.0</b></div>',
      '  <div><span>击杀</span><b id="nsvK">0</b></div>',
      '  <div><span>在场敌人</span><b id="nsvAlive">0</b></div>',
      '  <div><span>排队待入场</span><b id="nsvQ">0</b></div>',
      '  <div><span>累计到达</span><b id="nsvSp">0</b></div>',
      '  <div><span>峰值在场</span><b id="nsvPeak">0</b></div>',
      '  <div><span>本局承伤</span><b id="nsvDmg">0</b></div>',
      '  <div><span>翻滚</span><b id="nsvRoll">0</b></div>',
      '  <div><span>到达速率</span><b id="nsvRate">0.0/s</b></div>',
      '  <div><span>帧率</span><b id="nsvFps">60</b></div>',
      '</div>',
      '<div class="nn" id="nsvNote"></div>'
    ].join('');
    document.body.appendChild(box);

    /* ---- start / loadout overlay ---- */
    var start = document.createElement('div');
    start.id = 'nsvStart';
    var diffBtns = DIFFS.map(function (d) {
      return '<button type="button" data-diff="' + d + '">' + DIFF_LABEL[d] + '</button>';
    }).join('');
    start.innerHTML = [
      '<div class="wrap" role="dialog" aria-modal="true" aria-label="生存挑战 · 选择三件武器">',
      '  <div class="head">',
      '    <div>',
      '      <div class="kick">NOVA STRIKE · BUILD 4.3 · 固定场地 ENDLESS ARENA</div>',
      '      <h1>生存挑战 <em>SURVIVAL</em></h1>',
      '      <p class="lead">怪潮没有上限：到达速率随时间持续上升，场上过密时排队逐个入场。自选 3 件武器带进这片场地，无卡牌成长，用局内真实数值撑得越久越好。</p>',
      '    </div>',
      '    <div class="best" id="nsvBest"><span>本难度最佳</span><b>—</b><small>还没有挑战记录</small></div>',
      '  </div>',
      '  <div class="loadbar">',
      '    <div class="lbl">出战武器 <b id="nsvCount">0</b> / 3<small>按选择顺序对应 1 · 2 · 3（第一件为开局武器；点槽位可移除）</small></div>',
      '    <div class="slots" id="nsvSlots"></div>',
      '  </div>',
      '  <div class="grid" id="nsvGrid"></div>',
      '  <div class="tip" id="nsvTip">' + HUD_DEFAULT_TIP + '</div>',
      '  <div class="opts">',
      '    <div class="opt"><span>难度</span><div class="seg" id="nsvDiffSeg">' + diffBtns + '</div></div>',
      '    <div class="opt"><span>瞄准</span><div class="seg" id="nsvAimSeg"><button type="button" data-aim="auto">AUTO-LOCK</button><button type="button" data-aim="manual">MOUSE AIM</button></div></div>',
      '    <div class="keys">WASD 移动 · 空格 / 点击 开火 · Shift 翻滚 · Q / 1-3 换枪 · ESC 暂停</div>',
      '  </div>',
      '  <div class="foot">',
      '    <button type="button" class="mini" id="nsvRandom">✦ 随机组合</button>',
      '    <button type="button" class="mini" id="nsvClear">清空</button>',
      '    <button type="button" class="go" id="nsvStartBtn">▶ 进入生存挑战</button>',
      '  </div>',
      '</div>'
    ].join('');
    document.body.appendChild(start);

    /* ---- end overlay ---- */
    var end = document.createElement('div');
    end.id = 'nsvEnd';
    end.className = 'hidden';
    end.innerHTML = [
      '<div class="card2">',
      '  <h2>挑战结束</h2>',
      '  <div class="endsub" id="nsvEndSub"></div>',
      '  <div class="endt" id="nsvEndT">0:00.0</div>',
      '  <div class="endlbl">存活时间</div>',
      '  <div class="endstats" id="nsvEndStats"></div>',
      '  <div class="endhit" id="nsvEndHit"></div>',
      '  <div class="endbest" id="nsvEndBest"></div>',
      '  <div class="endbtns">',
      '    <button type="button" class="go" id="nsvAgain">↻ 再来一局 (R)</button>',
      '    <button type="button" class="ghost" id="nsvChange">◈ 更换武器</button>',
      '  </div>',
      '</div>'
    ].join('');
    document.body.appendChild(end);

    var err = document.createElement('div');
    err.id = 'nsvErr';
    err.style.cssText = 'position:fixed;left:12px;top:12px;z-index:99999;display:none;max-width:60vw;background:#3a0a12;color:#ffc8d4;font:11px/1.4 monospace;padding:8px 10px;border-radius:8px;white-space:pre-wrap';
    document.body.appendChild(err);

    ui = {
      box: box, start: start, end: end, err: err,
      grid: $('nsvGrid'), slots: $('nsvSlots'), tip: $('nsvTip'), count: $('nsvCount'),
      best: $('nsvBest'), startBtn: $('nsvStartBtn'), randomBtn: $('nsvRandom'), clearBtn: $('nsvClear'),
      diffSeg: $('nsvDiffSeg'), aimSeg: $('nsvAimSeg'),
      endSub: $('nsvEndSub'), endT: $('nsvEndT'), endStats: $('nsvEndStats'), endHit: $('nsvEndHit'),
      endBest: $('nsvEndBest'), again: $('nsvAgain'), change: $('nsvChange'),
      diffTag: $('nsvDiffTag'), t: $('nsvT'), k: $('nsvK'), alive: $('nsvAlive'), q: $('nsvQ'),
      sp: $('nsvSp'), peak: $('nsvPeak'), dmg: $('nsvDmg'), roll: $('nsvRoll'),
      rate: $('nsvRate'), fps: $('nsvFps'), note: $('nsvNote')
    };

    /* weapon cards */
    ui.grid.innerHTML = WIDS.map(function (id) {
      var W = WEAPONS[id];
      return '<button type="button" class="card" data-wid="' + id + '" aria-pressed="false" ' +
        'style="--wc:#' + hex6(W.col) + ';--wcs:rgba(' + rgb3(W.col) + ',.17)">' +
        '<span class="ord"></span>' +
        '<span class="ctop"><span class="ic">' + weaponIcon(id, 28) + '</span>' +
        '<span class="nm">' + W.n + '<small>' + (ROLES[id] || W.desc || '') + '</small></span></span>' +
        '<span class="stat">' + W.stat + '</span>' +
        '</button>';
    }).join('');

    /* events */
    ui.grid.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-wid]') : null;
      if (el) toggleWeapon(el.getAttribute('data-wid'));
    });
    ui.slots.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-slot]') : null;
      if (!el) return;
      var i = +el.getAttribute('data-slot');
      if (Sel.loadout[i]) { Sel.loadout.splice(i, 1); saveLoadoutIfValid(); syncStartUI(); }
    });
    ui.diffSeg.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-diff]') : null;
      if (!el) return;
      var d = el.getAttribute('data-diff');
      if (DIFFS.indexOf(d) < 0) return;
      Sel.diff = d; H.diff = d; writeJSON(LS_DIFF, d);
      syncStartUI();
    });
    ui.aimSeg.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-aim]') : null;
      if (!el) return;
      var m = el.getAttribute('data-aim') === 'manual' ? 'manual' : 'auto';
      applyAimModeOnly(m);
      writeJSON(LS_AIM, m);
      syncAimUI();
      flashTip(m === 'manual' ? 'MOUSE AIM：移动鼠标手动瞄准 · 空格 / 点击开火（触屏自动回退 AUTO-LOCK）' : 'AUTO-LOCK：自动锁定视野内最近的目标');
    });
    ui.randomBtn.addEventListener('click', randomizeLoadout);
    ui.clearBtn.addEventListener('click', function () {
      Sel.loadout = [];
      syncStartUI();
      flashTip('已清空：从 8 件武器里选 3 件（不可重复）');
    });
    ui.startBtn.addEventListener('click', function () {
      if (Sel.loadout.length !== 3) { flashTip('需要选满 3 件武器才能开始', true); return; }
      launch(Sel.loadout.slice());
    });
    ui.again.addEventListener('click', function () { launch((H.loadout && H.loadout.length === 3) ? H.loadout.slice() : Sel.loadout.slice()); });
    ui.change.addEventListener('click', function () { showLoadout(); });
  }

  function flashTip(msg, warn) {
    if (!ui.tip) return;
    ui.tip.textContent = msg;
    ui.tip.className = 'tip' + (warn ? ' warn' : '');
    try { clearTimeout(tipTimer); } catch (e) {}
    tipTimer = setTimeout(function () {
      if (ui.tip) { ui.tip.textContent = HUD_DEFAULT_TIP; ui.tip.className = 'tip'; }
    }, 2400);
  }

  /* ------------------------------------------------------------------ */
  function saveLoadoutIfValid() {
    if (Sel.loadout.length === 3) writeJSON(LS_LOADOUT, Sel.loadout.slice());
  }
  function toggleWeapon(id) {
    if (WIDS.indexOf(id) < 0) return;
    var i = Sel.loadout.indexOf(id);
    if (i >= 0) {
      Sel.loadout.splice(i, 1);
    } else if (Sel.loadout.length >= 3) {
      flashTip('已选满 3 件：先点已选中的武器或槽位移除一件', true);
      return;
    } else {
      Sel.loadout.push(id);
    }
    saveLoadoutIfValid();
    syncStartUI();
  }
  function randomizeLoadout() {
    var pool = WIDS.slice();
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = pool[i];
      pool[i] = pool[j]; pool[j] = t;
    }
    Sel.loadout = pool.slice(0, 3);
    saveLoadoutIfValid();
    syncStartUI();
    flashTip('随机组合：' + loadoutNames(Sel.loadout));
  }

  /* local-only switches: never overwrite the main game's saved B67 difficulty / aim choice
     (this page keeps its own selection in the nsSurv* localStorage keys) */
  function applyDifficultyOnly(d) {
    if (DIFFS.indexOf(d) < 0) d = 'extreme';
    var ok = false;
    try { difficulty = d; extremeMode = (d === 'extreme'); ok = true; } catch (e) {}
    if (!ok) { try { setDifficulty(d); } catch (e2) {} return; }
    try { if (typeof updateDiffBtn === 'function') updateDiffBtn(); } catch (e) {}
    try { if (typeof updateMenuStats === 'function') updateMenuStats(); } catch (e) {}
    try { if (typeof updateAimBtn === 'function') updateAimBtn(); } catch (e) {}
  }
  function applyAimModeOnly(m) {
    try { aimMode = (m === 'manual') ? 'manual' : 'auto'; } catch (e) {}
    try { if (typeof updateAimBtn === 'function') updateAimBtn(); } catch (e) {}
  }

  function syncAimUI() {
    var cur = 'auto';
    try { cur = (typeof aimMode !== 'undefined' && aimMode === 'manual') ? 'manual' : 'auto'; } catch (e) {}
    var bs = ui.aimSeg ? ui.aimSeg.querySelectorAll('button') : [];
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('on', bs[i].getAttribute('data-aim') === cur);
  }

  function refreshBestUI() {
    if (!ui.best) return;
    var b = readBests()[Sel.diff] || null;
    if (!b) {
      ui.best.innerHTML = '<span>本难度最佳 · ' + DIFF_LABEL[Sel.diff] + '</span><b>—</b><small>还没有挑战记录</small>';
      return;
    }
    var wl = b.loadout ? loadoutNames(b.loadout) : '自定义组合';
    ui.best.innerHTML = '<span>本难度最佳 · ' + DIFF_LABEL[Sel.diff] + '</span><b>' + fmtT(b.t) + '</b>' +
      '<small>击杀 ' + (b.kills | 0) + ' · ' + wl + '</small>';
  }

  function syncStartUI() {
    if (!ui.grid) return;
    var n = Sel.loadout.length;
    var cards = ui.grid.querySelectorAll('[data-wid]');
    for (var i = 0; i < cards.length; i++) {
      var id = cards[i].getAttribute('data-wid'), idx = Sel.loadout.indexOf(id);
      cards[i].classList.toggle('on', idx >= 0);
      cards[i].setAttribute('aria-pressed', idx >= 0 ? 'true' : 'false');
      var ord = cards[i].querySelector('.ord');
      if (ord) ord.textContent = idx >= 0 ? String(idx + 1) : '';
    }
    var slotsHtml = '';
    for (var s = 0; s < 3; s++) {
      var w = Sel.loadout[s];
      if (w && WEAPONS[w]) {
        var W = WEAPONS[w];
        slotsHtml += '<button type="button" class="slot full" data-slot="' + s + '" title="点击移除 ' + W.n + '" ' +
          'style="--wc:#' + hex6(W.col) + ';--wcs:rgba(' + rgb3(W.col) + ',.16)">' +
          '<span class="n">' + (s + 1) + '</span>' + weaponIcon(w, 24) + '<b>' + W.n + '</b><span class="rm">×</span></button>';
      } else {
        slotsHtml += '<div class="slot"><span class="n">' + (s + 1) + '</span><span>未选择</span></div>';
      }
    }
    ui.slots.innerHTML = slotsHtml;
    ui.count.textContent = String(n);
    ui.startBtn.disabled = n !== 3;
    ui.startBtn.textContent = n === 3 ? '▶ 进入生存挑战' : ('▶ 还需选择 ' + (3 - n) + ' 件武器');

    var dbs = ui.diffSeg ? ui.diffSeg.querySelectorAll('button') : [];
    for (var d = 0; d < dbs.length; d++) dbs[d].classList.toggle('on', dbs[d].getAttribute('data-diff') === Sel.diff);
    syncAimUI();
    refreshBestUI();
  }

  /* ------------------------------------------------------------------ */
  function showErr(msg) {
    H.err = String(msg);
    try {
      console.error('[survival] ' + H.err);
      if (ui.err) { ui.err.style.display = 'block'; ui.err.textContent = H.err.slice(0, 1400); }
    } catch (e) {}
  }

  function clearInput() {
    try { if (typeof B66Input !== 'undefined' && B66Input.clear) B66Input.clear(); } catch (e) {}
    try { if (typeof B65Keys !== 'undefined' && B65Keys.clear) B65Keys.clear(); } catch (e) {}
    try { keys = {}; } catch (e) {}
    try { mouseDown = false; } catch (e) {}
  }

  function quietUi() {
    try { if (typeof introStop === 'function') introStop(); } catch (e) {}
    try { INTRO.active = false; } catch (e) {}
    var ih = document.getElementById('introHints'); if (ih) { ih.classList.remove('on'); ih.innerHTML = ''; }
    var m = document.getElementById('msg'); if (m) { try { clearTimeout(m._t); } catch (e) {} m.style.opacity = '0'; m.textContent = ''; }
    var at = document.getElementById('actTag'); if (at) at.classList.remove('show');
    var bootEl = document.getElementById('boot'); if (bootEl) { bootEl.classList.add('off'); bootEl.style.display = 'none'; }
    var fade = document.getElementById('fade');
    if (fade) { fade.style.opacity = '0'; fade.style.pointerEvents = 'none'; fade._busy = false; try { clearTimeout(fade._t); } catch (e) {} }
    try { document.body.classList.remove('booting'); } catch (e) {}
    var pc = document.getElementById('pvpcount'); if (pc) { pc.classList.add('hidden'); try { clearTimeout(pc._t); } catch (e) {} }
    try { if (typeof floaters !== 'undefined' && floaters) { for (var i = 0; i < floaters.length; i++) { if (floaters[i] && floaters[i].el) floaters[i].el.remove(); } floaters.length = 0; } } catch (e) {}
  }

  function hideBuiltinPanels() {
    try { var p = document.getElementById('panel'); if (p) { p.classList.add('hidden'); p.classList.remove('res2', 'win', 'lose', 'shopmode'); } } catch (e) {}
    try { var pe = document.getElementById('paused'); if (pe) pe.style.display = 'none'; } catch (e) {}
    try { if (typeof hidePvpResult === 'function') hidePvpResult(); } catch (e) {}
    try { var pv = document.getElementById('pvpresult'); if (pv) pv.classList.add('hidden'); } catch (e) {}
  }

  function clearDynamicArena() {
    var g = game;
    for (var i = enemies.length - 1; i >= 0; i--) {
      var e = enemies[i]; if (!e) continue;
      e.dead = true; e.gone = true;
      try { disposeEnemyVisual(e); } catch (er) {}
    }
    enemies.length = 0;
    for (var b = 0; b < ebullets.length; b++) { try { scene.remove(ebullets[b].m); } catch (er) {} }
    ebullets.length = 0;
    for (var c = 0; c < bullets.length; c++) { try { scene.remove(bullets[c].m); if (bullets[c].glow) scene.remove(bullets[c].glow); } catch (er) {} }
    bullets.length = 0;
    for (var k = 0; k < coins.length; k++) { try { scene.remove(coins[k].m); if (coins[k].halo) scene.remove(coins[k].halo); } catch (er) {} }
    coins.length = 0;
    try { clearAoeWarns(); } catch (er) {}
    try { clearTelegraphs(); } catch (er) {}
    try { clearHazards(); } catch (er) {}
    try { clearShards(); } catch (er) {}
    try { if (typeof b61ClearRoom === 'function') b61ClearRoom(); } catch (er) {}

    g.waveQueue = []; g.waveT = 999;
    g.portal = null; g.portalHint = false; g.roomClearT = 0; g.clearFx = false;
    g.over = false; g.won = false; g.dying = false; g.bossWarn = 0; g.bossCine = 0;
    g.bountyAlive = 0; g.bountyDone = 0; g.hazardT = 0; g.actMechT = 0; g.actNext = 9;
    g.grace = 1.4;
    if (g.bossDeco) { try { disposeGroup(g.bossDeco); } catch (er) {} g.bossDeco = null; }
  }

  function applyLoadout(ids) {
    var g = game;
    g.arsenal = ids.slice();
    g.collectedWeapons = ids.slice();
    g.weapon = ids[0];
    g.weapon2 = ids[0];
    try { weaponVisual(player, ids[0]); } catch (e) {}
    try { updateHUD(); } catch (e) {}
  }

  /* Build a clean fixed-arena run for the chosen loadout, leaving the game
     paused so the caller decides whether to keep it as preview or start play. */
  function prepareArena(ids) {
    var g;
    /* remember the main game's shared settings so this page never overwrites them
       (AI MATE mode / co-op / tutorial / difficulty); the survival page keeps its own state */
    var _pAi = 'off', _pCoop = false, _pTut = false;
    try { _pAi = SV.get('aiMate', 'off'); _pCoop = !!SV.get('coop', false); _pTut = !!SV.get('tut', false); } catch (e) {}
    try { if (typeof B67AI !== 'undefined') B67AI.setMode('off'); } catch (e) {}
    try { SV.set('aiMate', _pAi); SV.set('coop', _pCoop); } catch (e) {}
    try { if (typeof B67AI !== 'undefined' && B67AI.pilot) B67AI.pilot('std', false); } catch (e) {}
    try { SV.set('tut', true); } catch (e) {}
    coopMode = false; pvpMode = false; endlessMode = false;
    applyDifficultyOnly(H.diff);
    clearInput();
    paused = true;
    newRun(false, false);
    try { SV.set('tut', _pTut); } catch (e) {}
    paused = true;
    state = 'play';
    g = game;
    g.inv = 0; g.grace = 1.4;
    clearDynamicArena();
    applyLoadout(ids);
    hideBuiltinPanels();
    quietUi();
  }

  function resetCounters() {
    var g = game;
    H.t = 0;
    H.lastT = (g.stats && g.stats.time) || 0;
    H.arriveAcc = 0; H.entryT = 0;
    H.queue = 0; H.arrivals = 0; H.spawned = 0; H.alive = 0;
    H.kills = 0; H.kills0 = g.kills || 0;
    H.rolls = 0; H.roll0 = (g.stats && g.stats.dodges) || 0;
    H.peakAlive = 0; H.peakQueue = 0;
    H.dmg = 0; H.hits = 0; H.rate = CFG.base; H.peakRate = 0;
    H.bySrc = {}; H.fps = 60; H.err = null;
  }

  /* ------------------------------------------------------------------ */
  function launch(ids) {
    var sel = cleanList(ids);
    if (sel.length !== 3) { if (!hostMode()) showLoadout(); return; }
    if (Sel.loadout.length !== 3 || Sel.loadout.join(',') !== sel.join(',')) Sel.loadout = sel.slice();
    saveLoadoutIfValid();
    H.diff = Sel.diff;
    H.loadout = sel.slice();
    try {
      prepareArena(sel);
      resetCounters();
      H.screen = 'play'; H.running = true; H.ended = false;
      if (ui.start) ui.start.classList.add('hidden');
      if (ui.end) ui.end.classList.add('hidden');
      if (ui.box) ui.box.style.display = '';
      hideBuiltinPanels();
      var hud = document.getElementById('hud'); if (hud) hud.classList.remove('hidden');
      try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
      clearInput();
      paused = false;
      renderHudBox(true);
      fixArenaHud();
    } catch (err) {
      showErr('start: ' + (err && err.stack || err));
    }
  }

  function showLoadout() {
    if (hostMode()) { hostReturnToMenu(); return; }
    try {
      clearInput();
      H.screen = 'loadout'; H.running = false; H.ended = false;
      hideBuiltinPanels();
      Sel.diff = (DIFFS.indexOf(Sel.diff) >= 0) ? Sel.diff : 'extreme';
      H.diff = Sel.diff;
      var ids = Sel.loadout.length === 3 ? Sel.loadout.slice() : ((H.loadout && H.loadout.length === 3) ? H.loadout.slice() : DEFAULT_LOADOUT.slice());
      prepareArena(ids);
      paused = true;
      if (ui.start) ui.start.classList.remove('hidden');
      if (ui.end) ui.end.classList.add('hidden');
      if (ui.box) ui.box.style.display = 'none';
      var hud = document.getElementById('hud'); if (hud) hud.classList.add('hidden');
      syncStartUI();
    } catch (err) {
      showErr('loadout: ' + (err && err.stack || err));
    }
  }

  function backToLoadoutFromPause() {
    try {
      clearInput();
      var pe = document.getElementById('paused'); if (pe) pe.style.display = 'none';
      H.running = false; H.ended = false;
      showLoadout();
    } catch (err) { showErr('abort: ' + (err && err.stack || err)); }
  }

  /* ------------------------------------------------------------------ */
  function countAlive() {
    var n = 0;
    for (var i = 0; i < enemies.length; i++) { var e = enemies[i]; if (e && !e.dead && !e.gone) n++; }
    return n;
  }

  function pickSpot(minSep, minPD) {
    var px = player ? player.position.x : 0, pz = player ? player.position.z : 0;
    for (var i = 0; i < 24; i++) {
      var a = Math.random() * Math.PI * 2;
      var ins = 0.95 + Math.random() * 3.6;
      var ep = arenaEdge(a, ins);
      var ok = true;
      if (minPD > 0 && Math.hypot(ep.x - px, ep.z - pz) < minPD) ok = false;
      if (ok) {
        for (var j = 0; j < enemies.length; j++) {
          var e = enemies[j];
          if (!e || e.dead || e.gone) continue;
          if (Math.hypot(e.x - ep.x, e.z - ep.z) < minSep) { ok = false; break; }
        }
      }
      if (ok) return ep;
    }
    return null;
  }

  /* identical to the stress harness: enemy pool widens with time */
  function pickKind(t) {
    var w = { drone: 6, swarm: 4 };
    function add(k, v) { w[k] = (w[k] || 0) + v; }
    if (t >= 15) { add('shooter', 4); add('charger', 4); add('bomber', 2); }
    if (t >= 35) { add('splitter', 3); add('sniper', 2.5); add('tank', 2); }
    if (t >= 60) { add('mortar', 2.5); add('weaver', 2.5); add('aegis', 2); }
    if (t >= 100) { add('tank', 2); add('shooter', 2); add('charger', 2); add('sniper', 2); add('splitter', 2); add('drone', 2); }
    if (t >= 160) { add('aegis', 1.5); add('mortar', 1.5); add('weaver', 1.5); add('bomber', 1.5); }
    var total = 0, k;
    for (k in w) total += w[k];
    var r = Math.random() * total;
    for (k in w) { r -= w[k]; if (r <= 0) return k; }
    return 'drone';
  }

  function tick() {
    if (!H.booted || H.screen !== 'play' || !H.running) return;
    if (typeof game === 'undefined' || !game) return;
    var g = game;

    /* fixed arena: never advance a sector */
    if (g.portal) {
      try { if (typeof disposeGroup === 'function') disposeGroup(g.portal); } catch (e) {}
      g.portal = null; g.portalHint = false;
    }
    if (g.roomClearT > 0) { g.roomClearT = 0; g.clearFx = false; }

    if (g.dying || g.over || state === 'result' || g.hp <= 0) { finish(g); return; }
    if (paused || state !== 'play') return;

    var alive = countAlive();
    H.alive = alive;
    var t = (g.stats && g.stats.time) || 0;
    var dt = t - H.lastT;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.5) dt = 0.5;
    H.lastT = t;
    H.t = t;

    if (dt > 0) {
      var rate = CFG.base + CFG.ramp * t;
      H.rate = rate;
      if (rate > H.peakRate) H.peakRate = rate;
      H.arriveAcc += rate * dt;
      while (H.arriveAcc >= 1) { H.arriveAcc -= 1; H.queue++; H.arrivals++; }
      if (H.queue > H.peakQueue) H.peakQueue = H.queue;

      H.entryT -= dt;
      while (H.queue > 0 && H.entryT <= 0) {
        var crowded = alive >= CFG.hot;
        var spot = crowded ? null : pickSpot(CFG.sep, CFG.pd);
        var relaxed = false;
        if (!spot) { spot = pickSpot(CFG.relax, Math.min(CFG.pd, 2.2)); relaxed = true; }
        if (!spot) { H.entryT = 0.08; break; }
        try {
          spawnEnemy(pickKind(t), spot.x, spot.z);
          H.spawned++; H.queue--;
          alive++;
          H.entryT = (crowded || relaxed) ? CFG.crowdgap : CFG.gap;
        } catch (err) { H.entryT = 0.3; break; }
        if (!crowded && !relaxed) break;   /* normal pace is one per frame tick */
      }

      var al2 = countAlive();
      H.alive = al2;
      if (al2 > H.peakAlive) H.peakAlive = al2;
      H.kills = (g.kills || 0) - H.kills0;
      H.rolls = ((g.stats && g.stats.dodges) || 0) - H.roll0;
    }
  }

  function finish(g) {
    if (!H.running || H.ended) return;
    H.t = Math.max(H.t, (g.stats && g.stats.time) || 0);
    H.alive = countAlive();
    H.kills = (g.kills || 0) - H.kills0;
    H.rolls = ((g.stats && g.stats.dodges) || 0) - H.roll0;
    H.running = false; H.ended = true; H.screen = 'end';
    try { paused = true; } catch (e) {}
    /* report the end as a real result state so B66State sees dying→result→playing/menu
       (R retry / change-loadout / back-to-menu) instead of an unmodelled dying→playing jump. */
    try { if (typeof state !== 'undefined' && state !== 'result') state = 'result'; } catch (e) {}
    clearInput();
    hideBuiltinPanels();

    var res = {
      t: +H.t.toFixed(1), kills: H.kills | 0, arrivals: H.arrivals | 0, spawned: H.spawned | 0,
      peakAlive: H.peakAlive | 0, peakQueue: H.peakQueue | 0, queue: H.queue | 0,
      dmg: +(H.dmg || 0).toFixed(1), hits: H.hits | 0, rolls: H.rolls | 0,
      finalRate: +(CFG.base + CFG.ramp * H.t).toFixed(2),
      hp: g ? Math.max(0, +g.hp || 0) : 0, maxHp: g ? (+g.maxHp || 0) : 0,
      loadout: H.loadout.slice(), diff: H.diff, bySrc: Object.assign({}, H.bySrc)
    };
    var bests = readBests(), prev = bests[H.diff] || null;
    var isBest = !prev || res.t > prev.t;
    if (isBest) { bests[H.diff] = res; writeBests(bests); }
    if (ui.box) ui.box.style.display = 'none';
    showEnd(res, prev, isBest);
  }

  function showEnd(res, prev, isBest) {
    if (!ui.end) return;
    if (ui.start) ui.start.classList.add('hidden');
    if (ui.box) ui.box.style.display = 'none';
    ui.endT.textContent = fmtT(res.t);
    ui.endSub.innerHTML = '<b style="color:#ffd45a">' + DIFF_LABEL[res.diff] + '</b> · 固定场地 · 无卡牌成长<br>出战：' + loadoutNames(res.loadout);
    var rows = [
      ['击杀', res.kills],
      ['累计到达（无上限）', res.arrivals],
      ['实际入场', res.spawned],
      ['峰值在场敌人', res.peakAlive],
      ['峰值排队待入场', res.peakQueue],
      ['本局承伤', res.dmg],
      ['翻滚次数', res.rolls],
      ['终局血量', Math.round(res.hp * 10) / 10 + ' / ' + (res.maxHp || '—')],
      ['终局到达速率', res.finalRate + ' /秒'],
      ['终局仍排队', res.queue]
    ];
    ui.endStats.innerHTML = rows.map(function (r) {
      return '<div><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
    }).join('');
    var srcs = Object.keys(res.bySrc || {}).map(function (k) { return [k, res.bySrc[k]]; })
      .sort(function (a, b) { return b[1] - a[1]; }).slice(0, 3)
      .map(function (k) { return k[0] + ' ' + (Math.round(k[1] * 10) / 10); }).join(' · ');
    ui.endHit.textContent = srcs ? ('致伤源 TOP3：' + srcs) : '全程无伤！';
    ui.endBest.textContent = isBest ? '★ 新纪录 · ' + DIFF_LABEL[res.diff] + ' 本难度最佳' :
      ('本难度最佳：' + fmtT(prev ? prev.t : res.t) + ' · 击杀 ' + ((prev && prev.kills) | 0));
    ui.end.classList.remove('hidden');
  }

  /* ------------------------------------------------------------------ */
  function renderHudBox(force) {
    if (!ui.box) return;
    var now = performance.now();
    if (!force && now - lastUi < 80) return;
    lastUi = now;
    ui.diffTag.textContent = DIFF_LABEL[H.diff];
    ui.diffTag.style.color = H.diff === 'extreme' ? '#ff8fa9' : '#7dffe6';
    ui.t.textContent = fmtT(H.t);
    ui.k.textContent = H.kills;
    ui.alive.textContent = H.alive;
    ui.alive.className = H.alive >= CFG.hot ? 'hot' : '';
    ui.q.textContent = H.queue;
    ui.q.className = H.queue > 30 ? 'gold' : '';
    ui.sp.textContent = H.spawned;
    ui.peak.textContent = H.peakAlive;
    ui.dmg.textContent = f1(H.dmg);
    ui.dmg.className = H.dmg > 0 ? 'hot' : '';
    ui.roll.textContent = H.rolls;
    ui.rate.textContent = f1(H.rate) + '/s';
    ui.fps.textContent = Math.round(H.fps);
    ui.note.textContent = DIFF_LABEL[H.diff] + ' · λ(t)=' + CFG.base.toFixed(2) + '+' + CFG.ramp.toFixed(3) + '×t · 过密逐个入场（≥' + CFG.hot + ' 在场）';
    if (H.err && ui.err && ui.err.style.display !== 'block') { ui.err.style.display = 'block'; ui.err.textContent = String(H.err).slice(0, 1400); }
  }

  function fixArenaHud() {
    try {
      var se = document.getElementById('sector'); if (se && se.textContent !== 'SURVIVAL') se.textContent = 'SURVIVAL';
      var pp = document.getElementById('sectorpips'); if (pp && pp.style.display !== 'none') pp.style.display = 'none';
      var rt = document.getElementById('roomtype'); if (rt && rt.textContent !== 'ARENA') rt.textContent = 'ARENA';
    } catch (e) {}
  }

  var lastRafCheck = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    try {
      var rdt = (now - lastRaf) / 1000;
      lastRaf = now;
      if (rdt > 0.001 && rdt < 1) H.fps += (1 / rdt - H.fps) * 0.06;
      if (H.booted) {
        tick();
        if (H.screen === 'play') {
          fixArenaHud();
          /* if the game itself left state 'result' (e.g. aborted elsewhere), mirror it */
          if (state === 'result' && H.running) finish(game);
          renderHudBox(false);
        }
      }
    } catch (err) {
      showErr('tick: ' + (err && err.stack || err));
    }
  }

  /* ------------------------------------------------------------------ */
  function installWrappers() {
    if (typeof window.hurtPlayer === 'function' && !window.hurtPlayer.__nsv) {
      var oh = window.hurtPlayer;
      var w = function (d, victim, src) {
        var g = (typeof game !== 'undefined') ? game : null;
        var onP1 = (typeof player !== 'undefined' && victim === player) || victim === undefined;
        var h0 = g ? g.hp : NaN;
        var r = oh.apply(this, arguments);
        try {
          if (H.screen === 'play' && H.running && g && g === game && onP1 && isFinite(h0) && g.hp < h0) {
            H.dmg += (h0 - g.hp);
            H.hits++;
            var k = String(src || '?');
            H.bySrc[k] = (H.bySrc[k] || 0) + (h0 - g.hp);
          }
        } catch (e) {}
        return r;
      };
      w.__nsv = true;
      window.hurtPlayer = w;
    }
    /* fixed arena never opens a portal — but only while a survival run is active.
       Hosted builds share this game instance with campaign / endless / co-op, so the
       original spawnPortal must stay intact outside survival (otherwise no portals
       would ever open in the other modes). */
    if (typeof window.spawnPortal === 'function' && !window.spawnPortal.__nsv) {
      var spOrig = window.spawnPortal;
      var sp = function () {
        if (H.screen === 'play' || H.running) return null;
        return spOrig.apply(this, arguments);
      };
      sp.__nsv = true;
      window.spawnPortal = sp;
    }
  }

  /* capture-phase keyboard handling while an overlay is up (keeps hidden game
     controls inert; Space/Tab still work for focused overlay buttons) */
  window.addEventListener('keydown', function (e) {
    if (!H.booted) return;
    if (H.screen === 'loadout') {
      if (e.code && e.code.indexOf('Digit') === 0) {
        var i = +e.code.slice(5) - 1;
        if (i >= 0 && i < WIDS.length) {
          e.preventDefault(); e.stopImmediatePropagation();
          toggleWeapon(WIDS[i]);
        }
        return;
      }
      if (e.code === 'Enter') {
        e.preventDefault(); e.stopImmediatePropagation();
        if (Sel.loadout.length === 3) launch(Sel.loadout.slice());
        else flashTip('需要选满 3 件武器才能开始', true);
        return;
      }
      if (e.code !== 'Tab') { try { e.preventDefault(); } catch (er) {} }
      e.stopImmediatePropagation();
      return;
    }
    if (H.screen === 'end') {
      if (e.code === 'KeyR') {
        e.preventDefault(); e.stopImmediatePropagation();
        launch((H.loadout && H.loadout.length === 3) ? H.loadout.slice() : Sel.loadout.slice());
        return;
      }
      if (e.code === 'Escape') {
        e.preventDefault(); e.stopImmediatePropagation(); showLoadout(); return;
      }
      if (e.code !== 'Tab' && e.code !== 'Enter' && e.code !== 'Space') { try { e.preventDefault(); } catch (er) {} }
      e.stopImmediatePropagation();
    }
  }, true);

  /* ------------------------------------------------------------------ */
  function ready() {
    return (typeof WEAPONS !== 'undefined' && typeof iconSvg === 'function' &&
      typeof newRun === 'function' && typeof spawnEnemy === 'function' &&
      typeof arenaEdge === 'function' && typeof B67AI !== 'undefined' &&
      typeof B66Input !== 'undefined' && document.getElementById('hud') &&
      document.getElementById('menu'));
  }

  function hostMode() { return window.NSM_HOST_SURVIVAL === true; }

  function hostIdleHide() {
    if (ui.start) ui.start.classList.add('hidden');
    if (ui.end) ui.end.classList.add('hidden');
    if (ui.box) ui.box.style.display = 'none';
    var hud0 = document.getElementById('hud'); if (hud0) hud0.classList.add('hidden');
  }

  /* hosted mode: leave the survival overlay behind the main menu and wait for
     NSM's DEPLOY button to call hostLaunch(ids, diff, aim). */
  function hostEnterIdle() {
    try {
      clearInput();
      H.screen = 'idle'; H.running = false; H.ended = false;
      hideBuiltinPanels();
      hostIdleHide();
      /* paused stays false like the stock menu boot state: legacy / stock newRun() calls
         launched straight from the hidden #menu must not inherit a paused flag. */
      try { paused = false; } catch (e) {}
    } catch (err) { showErr('idle: ' + (err && err.stack || err)); }
  }

  /* hosted mode: survival run finished / aborted / wants to change loadout.
     Hand control back to the menu (it re-opens SURVIVAL deployment config). */
  function hostReturnToMenu() {
    try {
      clearInput();
      var pe = document.getElementById('paused'); if (pe) pe.style.display = 'none';
      H.running = false; H.ended = false; H.screen = 'idle';
      hideBuiltinPanels();
      hostIdleHide();
      try { paused = false; } catch (e) {}
      if (window.NSM && typeof window.NSM.onSurvivalReturn === 'function') window.NSM.onSurvivalReturn();
      else if (typeof backMenu === 'function') backMenu();
    } catch (err) { showErr('return: ' + (err && err.stack || err)); }
  }

  function hostLaunch(ids, diff, aim) {
    if (diff && DIFFS.indexOf(diff) >= 0) Sel.diff = diff;
    if (aim === 'manual' || aim === 'auto') { applyAimModeOnly(aim); writeJSON(LS_AIM, aim); }
    var sel = cleanList(ids);
    Sel.loadout = (sel.length === 3) ? sel.slice() : readSavedLoadout();
    H.screen = 'loadout';
    launch(Sel.loadout.slice());
    return H.screen === 'play';
  }

  function onReady() {
    try {
      Sel.loadout = readSavedLoadout();
      Sel.diff = readSavedDiff();
      if (DIFFS.indexOf(Sel.diff) < 0) Sel.diff = 'extreme';
      H.diff = Sel.diff;
      var hosted = hostMode();
      var _savedAim = readJSON(LS_AIM, null);
      /* hosted: aim is applied by hostLaunch so the main game's saved aim is untouched at boot */
      if (!hosted && (_savedAim === 'manual' || _savedAim === 'auto')) applyAimModeOnly(_savedAim);
      buildUI();
      /* ABORT RUN in the built-in pause menu: survival runs return to loadout / menu,
         every other mode keeps the stock result-screen behaviour. */
      try {
        var qb = document.getElementById('quitBtn');
        if (qb) qb.onclick = function (e) {
          if (H.screen === 'play' || H.running) {
            if (e && e.preventDefault) e.preventDefault();
            backToLoadoutFromPause();
            return;
          }
          if (e && e.preventDefault) e.preventDefault();
          try { paused = false; } catch (er) {}
          var pe2 = document.getElementById('paused'); if (pe2) pe2.style.display = 'none';
          if (typeof gameOver === 'function') gameOver(false, 'quit');
        };
      } catch (e) {}
      H.booted = true;
      lastRaf = performance.now();
      requestAnimationFrame(frame);
      if (hosted) hostEnterIdle();
      else showLoadout();
    } catch (err) {
      showErr('init: ' + (err && err.stack || err));
    }
  }

  function boot() {
    installWrappers();
    var tries = 0;
    (function waitReady() {
      tries++;
      if (ready() || tries > 160) onReady();
      else setTimeout(waitReady, 40);
    })();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* small hook for automated checks */
  window.__NS_SURVIVAL__ = {
    cfg: CFG, state: H, sel: Sel,
    launch: launch, showLoadout: showLoadout, toggle: toggleWeapon, randomize: randomizeLoadout,
    hostLaunch: hostLaunch, hostReturn: hostReturnToMenu, hostEnterIdle: hostEnterIdle,
    isHost: hostMode, savedPrefs: function () {
      return { loadout: readSavedLoadout(), diff: readSavedDiff(), aim: (readJSON(LS_AIM, 'auto') === 'manual' ? 'manual' : 'auto'), bests: readBests() };
    },
    snap: function () {
      var g = (typeof game !== 'undefined') ? game : null;
      return {
        booted: H.booted, screen: H.screen, running: H.running, ended: H.ended, err: H.err,
        t: H.t, kills: H.kills, alive: H.alive, queue: H.queue, arrivals: H.arrivals, spawned: H.spawned,
        peakAlive: H.peakAlive, peakQueue: H.peakQueue, dmg: H.dmg, hits: H.hits, rolls: H.rolls,
        rate: H.rate, loadout: H.loadout.slice(), sel: Sel.loadout.slice(), diff: H.diff,
        arsenal: g ? (g.arsenal || []).slice() : null, weapon: g ? g.weapon : null,
        hp: g ? g.hp : null, maxHp: g ? g.maxHp : null, cooldown: g ? g.weapon2 : null,
        state: (typeof state !== 'undefined') ? state : null,
        paused: (typeof paused !== 'undefined') ? paused : null,
        aim: (typeof aimMode !== 'undefined') ? aimMode : null,
        aiMode: (typeof B67AI !== 'undefined') ? B67AI.mode : null,
        coop: (typeof coopMode !== 'undefined') ? coopMode : null,
        pvp: (typeof pvpMode !== 'undefined') ? pvpMode : null,
        room: g ? g.room : null, portal: g ? !!g.portal : null, extraEnemies: g ? enemies.length : 0,
        px: (typeof player !== 'undefined' && player) ? +player.position.x.toFixed(2) : null,
        pz: (typeof player !== 'undefined' && player) ? +player.position.z.toFixed(2) : null
      };
    },
    bests: readBests
  };
})();
