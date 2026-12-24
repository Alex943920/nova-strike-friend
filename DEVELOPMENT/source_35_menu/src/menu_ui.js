/* =====================================================================
   NOVA STRIKE B67 · 主菜单重制 — UI COMPONENT（视图 / 交互 / 导航 / 动效）
   ---------------------------------------------------------------------
   独立菜单组件，三级结构：
     MAIN MENU  →  MODE SELECT (5)  →  DEPLOYMENT CONFIGURATION
     + RECORDS / CONTROLS / 现有 SETTINGS / OUTPOST 桥接
   只读写 #nsMenu 内部 DOM，复用现有 #settings、#panel (OUTPOST) 与
   隐藏的旧 #menu 状态层；不重复初始化游戏、音频或事件。
   ===================================================================== */
(function () {
  'use strict';
  if (window.NSM_UI || !window.NSM) return;
  window.NSM_UI = true;

  var NSM = window.NSM;
  var root, view, hintsEl, toastEl, toastT = 0;
  var fx = { raf: 0, cv: null, ctx: null, w: 0, h: 0, dots: [], t: 0 };
  var mqReduce = null;
  var ui = {
    visible: false, screen: 'main', mode: null, busy: false, kb: false,
    reduced: false, lastMainFocus: 'cta-main', backTo: {}, tipT: 0
  };
  var SCREEN_LABEL = { main: 'MAIN MENU', modes: 'MODE SELECT', deploy: 'DEPLOYMENT', records: 'RECORDS', controls: 'CONTROLS' };

  function esc(s) { return NSM.esc(s); }
  function byId(id) { return document.getElementById(id); }
  function qsa(sel, el) { return Array.prototype.slice.call((el || root).querySelectorAll(sel)); }
  function inRoot(el) { return !!(el && root && root.contains(el)); }
  function focusEl(sel) {
    try {
      var el = (typeof sel === 'string') ? view.querySelector(sel) : sel;
      if (el && !el.disabled && el.focus) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } return true; }
    } catch (e) {}
    return false;
  }
  function fkeySel(k) { return '[data-fkey="' + String(k).replace(/"/g, '') + '"]'; }
  function setFocusKey(k) { if (!k) return false; return focusEl(fkeySel(k)); }

  /* ------------------------------------------------------------------ */
  /*  DOM chrome                                                          */
  /* ------------------------------------------------------------------ */
  function chromeHtml() {
    return '' +
      '<svg class="nsm-sprite" aria-hidden="true" focusable="false"><defs>' +
        '<symbol id="nsm-i-logo" viewBox="0 0 48 48"><path d="M24 3.5 29.2 18.8 44.5 24 29.2 29.2 24 44.5 18.8 29.2 3.5 24 18.8 18.8Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M24 13.2 27 21 34.8 24 27 27 24 34.8 21 27 13.2 24 21 21Z" fill="currentColor"/><circle cx="24" cy="24" r="21.5" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="2.5 5.5" opacity=".55"/></symbol>' +
        '<symbol id="nsm-i-arrow" viewBox="0 0 24 24"><path d="M4.5 12h14M12.5 6l6 6-6 6"/></symbol>' +
        '<symbol id="nsm-i-outpost" viewBox="0 0 24 24"><path d="M12 2.6 20.2 7.3v9.4L12 21.4 3.8 16.7V7.3Z"/><path d="M12 7.4l4.6 2.6v5.2L12 17.8l-4.6-2.6V10Z"/></symbol>' +
        '<symbol id="nsm-i-records" viewBox="0 0 24 24"><path d="M4 20h16M6.5 20v-6M11 20V8.5M15.5 20v-9.5M20 20V5"/></symbol>' +
        '<symbol id="nsm-i-controls" viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2.2"/><path d="M6 10.2h1M9.2 10.2h1M12.4 10.2h1M15.6 10.2h1M18.2 10.2h.2M7 14.2h10"/></symbol>' +
        '<symbol id="nsm-i-settings" viewBox="0 0 24 24"><path d="M4 7.2h8.5M18 7.2h2M4 12h3.5M12.8 12h7.2M4 16.8h10.5M19.5 16.8h.5"/><circle cx="15.2" cy="7.2" r="2.1"/><circle cx="10" cy="12" r="2.1"/><circle cx="17.3" cy="16.8" r="2.1"/></symbol>' +
        '<symbol id="nsm-i-lock" viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="9.5" rx="1.8"/><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7"/></symbol>' +
        '<symbol id="nsm-i-star" viewBox="0 0 24 24"><path d="M12 3.2 14.7 9l6.3.8-4.6 4.3 1.2 6.2L12 17.3 6.4 20.3 7.6 14.1 3 9.8 9.3 9Z"/></symbol>' +
        '<symbol id="nsm-i-key" viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="3.6"/><path d="M10.2 13 20 3.4M15.8 7.6l2.6 2.4M18.4 5l2.4 2.3"/></symbol>' +
      '</defs></svg>' +
      '<div class="nsm-bg" aria-hidden="true"><div class="nsm-bg-grid"></div><div class="nsm-bg-beam"></div><canvas id="nsmFx"></canvas><div class="nsm-bg-vig"></div><div class="nsm-bg-scan"></div></div>' +
      '<div class="nsm-top">' +
        '<div class="nsm-brand" aria-label="NOVA STRIKE">' +
          '<svg class="nsm-brand-mark" aria-hidden="true"><use href="#nsm-i-logo"/></svg>' +
          '<span class="nsm-brand-tx"><b>NOVA STRIKE</b><small>TACTICAL COMBAT SYSTEM</small></span>' +
        '</div>' +
        '<div class="nsm-top-r">' +
          '<span class="nsm-online"><i></i>SYSTEMS ONLINE</span>' +
          '<span class="nsm-build">' + NSM.BUILD + '</span>' +
          '<button type="button" class="nsm-icon-btn" data-act="open-settings" data-fkey="top-settings" title="SETTINGS · 设置" aria-label="Settings">' +
            '<svg class="nsm-svg" aria-hidden="true"><use href="#nsm-i-settings"/></svg>' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<main class="nsm-view" id="nsmView" role="main"></main>' +
      '<footer class="nsm-foot">' +
        '<div class="nsm-hints" id="nsmHints"></div>' +
        '<div class="nsm-foot-r"><span class="nsm-foot-sys">NOVA STRIKE // B67</span><span class="nsm-foot-sep"></span><span class="nsm-foot-cur" id="nsmCur">MAIN MENU</span></div>' +
      '</footer>' +
      '<div class="nsm-toast" id="nsmToast" role="status" aria-live="polite"></div>';
  }

  function hintHtml(items) {
    return items.map(function (it) { return '<span class="nsm-hint"><kbd>' + it[0] + '</kbd>' + it[1] + '</span>'; }).join('');
  }
  var HINTS = {
    main: hintHtml([['↑ ↓ ← →', '导航'], ['ENTER', '确认'], ['ESC', '返回']]),
    modes: hintHtml([['↑ ↓ ← →', '选择模式'], ['ENTER', '进入配置'], ['1–5', '快速选择'], ['ESC', '返回']]),
    deploy: hintHtml([['← →', '切换选项'], ['1–8', '生存武器'], ['ENTER', '确认 / 部署'], ['ESC', '返回']]),
    records: hintHtml([['↑ ↓', '滚动'], ['ESC', '返回']]),
    controls: hintHtml([['↑ ↓', '滚动'], ['ESC', '返回']])
  };

  /* ------------------------------------------------------------------ */
  /*  partial builders                                                    */
  /* ------------------------------------------------------------------ */
  function colHex(n) { return ('000000' + ((+n || 0) >>> 0).toString(16)).slice(-6); }
  function colRgb(n) { n = +n || 0; return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255); }
  function svgIcon(name, cls) { return '<svg class="nsm-svg' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#nsm-i-' + name + '"/></svg>'; }
  function artImg(m, cls) {
    var src = (window.NSM.ART && NSM.ART[m.id]) || '';
    return src ? '<img class="' + (cls || 'nsm-art-img') + '" alt="" draggable="false" decoding="async" src="' + src + '">' : '';
  }
  function shortStat(W) {
    var s = String(W.stat || '');
    var parts = s.split('·');
    return parts.slice(0, 2).join('·').trim();
  }
  function patternSvg(kind) {
    if (kind === 'route') {
      return '<svg class="nsm-pat nsm-pat--route" viewBox="0 0 600 300" preserveAspectRatio="none" aria-hidden="true">' +
        '<path class="nsm-pat-dash" d="M25 258 C 130 236, 168 148, 286 158 S 452 116, 575 42" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 9"/>' +
        '<g fill="currentColor"><circle cx="25" cy="258" r="4"/><circle cx="286" cy="158" r="4"/><circle cx="452" cy="116" r="4"/><circle cx="575" cy="42" r="5"/></g>' +
        '<g fill="none" stroke="currentColor" stroke-width="1" opacity=".55"><circle cx="575" cy="42" r="13"/><circle cx="575" cy="42" r="24"/></g></svg>';
    }
    if (kind === 'horde') {
      return '<svg class="nsm-pat nsm-pat--horde" viewBox="0 0 600 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
        '<g fill="none" stroke="currentColor"><circle class="nsm-ring r1" cx="452" cy="158" r="38"/><circle class="nsm-ring r2" cx="452" cy="158" r="76"/><circle class="nsm-ring r3" cx="452" cy="158" r="116"/><circle class="nsm-ring r4" cx="452" cy="158" r="160"/></g>' +
        '<g fill="currentColor" opacity=".9"><circle cx="452" cy="120" r="2.4"/><circle cx="488" cy="150" r="2"/><circle cx="430" cy="184" r="2.2"/><circle cx="476" cy="196" r="1.8"/><circle cx="508" cy="112" r="2"/><circle cx="410" cy="128" r="1.7"/><circle cx="524" cy="176" r="1.8"/><circle cx="388" cy="170" r="1.6"/></g>' +
        '<g stroke="currentColor" stroke-width="1" opacity=".45"><path d="M452 158 L452 62M452 158 L530 98M452 158 L530 218M452 158 L452 260M452 158 L372 218M452 158 L374 98"/></g></svg>';
    }
    if (kind === 'loop') {
      return '<svg class="nsm-pat nsm-pat--loop" viewBox="0 0 600 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
        '<path class="nsm-pat-dash" d="M150 150 C 150 84, 250 84, 300 150 S 450 216, 450 150 S 350 84, 300 150 S 150 216, 150 150Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="2 10"/>' +
        '<g fill="none" stroke="currentColor" stroke-width="1" opacity=".35"><path d="M40 150h84M476 150h84"/><path d="M56 132v36M544 132v36"/></g></svg>';
    }
    if (kind === 'split') {
      return '<svg class="nsm-pat nsm-pat--split" viewBox="0 0 600 300" preserveAspectRatio="none" aria-hidden="true">' +
        '<path d="M330 0 250 300" stroke="currentColor" stroke-width="1.6" opacity=".7"/>' +
        '<path d="M300 0 220 300" stroke="currentColor" stroke-width="1" opacity=".3" stroke-dasharray="6 8"/>' +
        '<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" opacity=".8"><path d="M104 92l52 58-52 58M152 92l52 58-52 58"/><path d="M496 92l-52 58 52 58M448 92l-52 58 52 58"/></g></svg>';
    }
    /* wing */
    return '<svg class="nsm-pat nsm-pat--wing" viewBox="0 0 600 300" preserveAspectRatio="none" aria-hidden="true">' +
      '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" opacity=".7"><path d="M52 210 128 132l76 78"/><path d="M110 210 186 132l76 78"/></g>' +
      '<path class="nsm-pat-dash" d="M84 222 C 190 262, 410 262, 520 222" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2 8"/>' +
      '<g fill="none" stroke="currentColor" stroke-width="1" opacity=".4"><circle cx="300" cy="150" r="120"/><circle cx="300" cy="150" r="92"/></g></svg>';
  }
  function screenHead(backAct, backKey, bc, titleHtml, sub, asideHtml) {
    return '<div class="nsm-head">' +
      '<button type="button" class="nsm-back" data-act="' + backAct + '" data-fkey="back"><span class="nsm-back-arr">◀</span> BACK <small>' + esc(backKey) + '</small></button>' +
      '<div class="nsm-head-t"><span class="nsm-bc">' + bc + '</span><h2>' + titleHtml + '</h2>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' +
      '<div class="nsm-head-aside">' + (asideHtml || '') + '</div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------ */
  /*  MAIN MENU                                                           */
  /* ------------------------------------------------------------------ */
  function railBtn(act, fkey, idx, icon, en, cn, meta) {
    return '<button type="button" class="nsm-rail-btn" data-act="' + act + '" data-fkey="' + fkey + '">' +
      '<span class="nsm-rail-idx">' + idx + '</span>' +
      '<span class="nsm-rail-ic">' + svgIcon(icon) + '</span>' +
      '<span class="nsm-rail-tx"><b>' + en + '<em>' + cn + '</em></b><small>' + meta + '</small></span>' +
      svgIcon('arrow', 'nsm-rail-arr') +
    '</button>';
  }
  function renderMain() {
    var c = NSM.career();
    var recN = NSM.recordModeCount();
    var actN = 26;
    try { if (typeof B66Input !== 'undefined' && B66Input.ACT) actN = B66Input.ACT.length; } catch (e) {}
    var ach = c.achGot + '/' + c.achTotal;
    var careerLine = c.runs > 0 ? ('SORTIES ' + c.runs + ' · BEST SECTOR ' + c.bestRoom + '/20') : 'NO SORTIES LOGGED · 尚未出动';
    return '<section class="nsm-main" data-screen="main">' +
      '<div class="nsm-hero">' +
        '<div class="nsm-kicker"><i></i><span>TACTICAL ROGUELITE</span><em>5 DEPLOYMENT MODES</em></div>' +
        '<h1 class="nsm-wordmark" aria-label="NOVA STRIKE"><span class="nsm-wm-a">NOVA</span><span class="nsm-wm-b">STRIKE<i></i></span></h1>' +
        '<p class="nsm-tagline">二十个扇区，五种战场。独自深入、双人协同，或把怪潮撑到最后一秒。</p>' +
        '<div class="nsm-cta-row">' +
          '<button type="button" class="nsm-cta" data-act="open-modes" data-fkey="cta-main" aria-label="Deploy: select game mode">' +
            '<span class="nsm-cta-ico">▶</span>' +
            '<span class="nsm-cta-tx"><b>部署任务</b><small>SELECT MODE · 选择作战模式</small></span>' +
            svgIcon('arrow', 'nsm-cta-arr') +
          '</button>' +
          '<div class="nsm-cta-side"><span class="nsm-cta-side-k">CAREER STATUS</span><span class="nsm-cta-side-v">' + esc(careerLine) + '</span></div>' +
        '</div>' +
        '<dl class="nsm-telemetry">' +
          '<div><dt>BEST SECTOR</dt><dd>' + c.bestRoom + '<small>/20</small></dd></div>' +
          '<div><dt>BEST SCORE</dt><dd>' + esc(NSM.fmtNum(c.bestScore)) + '</dd></div>' +
          '<div><dt>CREDITS</dt><dd class="is-gold">◈ ' + esc(NSM.fmtNum(c.coins)) + '</dd></div>' +
          '<div><dt>ACHIEVEMENTS</dt><dd>' + ach + '</dd></div>' +
        '</dl>' +
      '</div>' +
      '<aside class="nsm-rail" aria-label="Terminal services">' +
        '<div class="nsm-rail-head"><span>TERMINAL</span><em>终端服务</em><i></i></div>' +
        '<nav class="nsm-rail-nav">' +
          railBtn('open-outpost', 'nav-outpost', '02', 'outpost', 'OUTPOST', '军械库', '武器 ' + c.unlocked + '/8 · 涂装 · 永久强化') +
          railBtn('open-records', 'nav-records', '03', 'records', 'RECORDS', '战绩档案', recN > 0 ? (recN + ' 个模式有记录 · 成就 ' + ach) : 'EMPTY · 尚无记录') +
          railBtn('open-controls', 'nav-controls', '04', 'controls', 'CONTROLS', '操作说明', actN + ' 个动作按键实时映射') +
          railBtn('open-settings', 'nav-settings', '05', 'settings', 'SETTINGS', '设置', '音量 · 震屏 · 完整按键自定义') +
        '</nav>' +
        '<div class="nsm-rail-foot"><span class="nsm-rail-dot"></span><span>PILOT TERMINAL READY</span><em>' + esc(NSM.BUILD) + '</em></div>' +
      '</aside>' +
    '</section>';
  }

  /* ------------------------------------------------------------------ */
  /*  MODE SELECT                                                         */
  /* ------------------------------------------------------------------ */
  function modeCard(m, i) {
    var r = NSM.recordFor(m.id);
    var tags = m.tags.map(function (t) { return '<i>' + esc(t) + '</i>'; }).join('');
    return '<button type="button" class="nsm-mcard nsm-mcard--' + m.id + '" data-mode="' + m.id + '" data-fkey="mode:' + m.id + '" style="--acc:' + m.accent + ';--acc2:' + m.accent2 + ';--i:' + i + '" aria-label="' + m.en + ' · ' + m.cn + '">' +
      '<span class="nsm-mcard-art" aria-hidden="true">' + artImg(m) + '<span class="nsm-mcard-shade"></span>' + patternSvg(m.pattern) + '</span>' +
      '<span class="nsm-mcard-top"><span class="nsm-mcard-no">' + m.no + '</span><span class="nsm-mcard-live"><i></i>ONLINE</span></span>' +
      '<span class="nsm-mcard-body">' +
        '<span class="nsm-mcard-kick">' + esc(m.kicker) + '</span>' +
        '<span class="nsm-mcard-name"><b>' + m.en + '</b><em>' + m.cn + '</em></span>' +
        '<span class="nsm-mcard-desc">' + esc(m.desc) + '</span>' +
        '<span class="nsm-mtags">' + tags + '</span>' +
      '</span>' +
      '<span class="nsm-mcard-foot">' +
        '<span class="nsm-mrec' + (r.has ? '' : ' is-empty') + '"><i>' + (r.has ? 'BEST' : 'RECORD') + '</i><b>' + esc(r.value) + '</b><small>' + esc(r.sub) + '</small></span>' +
        '<span class="nsm-mgo">SELECT ' + svgIcon('arrow') + '</span>' +
      '</span>' +
    '</button>';
  }
  function renderModes() {
    var c = NSM.career();
    var cards = NSM.MODES.map(modeCard).join('');
    return '<section class="nsm-modes" data-screen="modes">' +
      screenHead('to-main', 'MAIN MENU', '01 / MODE SELECT', '选择作战模式<em>MODE SELECT</em>',
        '五条作战线路均可直接部署。选择一项进入部署配置。',
        '<span class="nsm-aside-k">CAREER CREDITS</span><span class="nsm-aside-v is-gold">◈ ' + esc(NSM.fmtNum(c.coins)) + '</span>') +
      '<div class="nsm-modegrid" role="list" aria-label="Game modes">' + cards + '</div>' +
    '</section>';
  }

  /* ------------------------------------------------------------------ */
  /*  DEPLOYMENT CONFIGURATION                                            */
  /* ------------------------------------------------------------------ */
  var OPT = {
    difficulty: { label: 'DIFFICULTY', cn: '战役难度', hint: '仅作用于 CAMPAIGN', opts: [
      { v: 'normal', t: 'NORMAL', s: '标准', note: 'NORMAL：标准敌人数量与血量，推荐首次部署。' },
      { v: 'medium', t: 'MEDIUM', s: '进阶', note: 'MEDIUM：敌人数量与血量提升，得分权重更高。' },
      { v: 'extreme', t: 'EXTREME', s: '极限', note: 'EXTREME：敌人更多更硬、Boss 额外强化，结算展示 ☠ EXTREME。' }
    ] },
    ai: { label: 'AI PARTNER', cn: 'AI 队友', opts: [
      { v: 'off', t: 'OFF', s: '单独作战', note: 'OFF：独自出战，不召唤 AI 队友。' },
      { v: 'std', t: 'STANDARD', s: '强人类搭档', note: 'STANDARD：强人类水平驾驶 —— 真实 P2 数值、伤害 ×0.95、不自动选卡。' },
      { v: 'over', t: 'OVERKILL', s: '最优驾驶', note: 'OVERKILL：最优走位与翻滚 —— 真实 P2 数值、伤害 ×0.95、卡牌由你选择。' }
    ] },
    aim: { label: 'AIM', cn: '瞄准方式', opts: [
      { v: 'auto', t: 'AUTO-LOCK', s: '自动锁定', note: 'AUTO-LOCK：自动锁定视野内最近目标。' },
      { v: 'manual', t: 'MANUAL', s: '手动瞄准', note: 'MANUAL：鼠标手动瞄准 · 空格 / 点击开火（触屏自动回退 AUTO-LOCK）。' }
    ] },
    team: { label: 'TEAM', cn: '队友来源', opts: [
      { v: 'local', t: 'LOCAL 2P', s: '本地双人', note: 'LOCAL 2P：P1 键鼠，P2 使用 ↑ ↓ ← → 移动 · ENTER 开火 · 右 SHIFT 翻滚 · , . / M 换枪。' },
      { v: 'std', t: 'AI · STANDARD', s: '强人类搭档', note: 'AI STANDARD：强人类水平驾驶 —— 真实 P2 数值、伤害 ×0.95、不自动选卡。' },
      { v: 'over', t: 'AI · OVERKILL', s: '最优驾驶', note: 'AI OVERKILL：最优走位与翻滚 —— 真实 P2 数值、伤害 ×0.95、卡牌由你选择。' }
    ] },
    survDiff: { label: 'SURVIVAL TIER', cn: '生存难度', hint: '生存自有档位 · 独立存档', opts: [
      { v: 'normal', t: 'NORMAL', s: '标准', note: '生存 NORMAL 档：与 MEDIUM / EXTREME 分档记录最佳存活。' },
      { v: 'medium', t: 'MEDIUM', s: '进阶', note: '生存 MEDIUM 档：与 NORMAL / EXTREME 分档记录最佳存活。' },
      { v: 'extreme', t: 'EXTREME', s: '默认', note: '生存 EXTREME 档（默认）：与压力测试同档位，记录独立保存。' }
    ] },
    survAim: { label: 'AIM', cn: '瞄准方式', opts: [
      { v: 'auto', t: 'AUTO-LOCK', s: '自动锁定', note: 'AUTO-LOCK：自动锁定视野内最近目标（生存挑战单独保存）。' },
      { v: 'manual', t: 'MOUSE AIM', s: '鼠标瞄准', note: 'MOUSE AIM：移动鼠标手动瞄准 · 空格 / 点击开火（生存挑战单独保存，不影响战役设置）。' }
    ] }
  };
  function optDef(group) { return OPT[group] || null; }
  function optValue(group) {
    var p = NSM.prefs;
    if (group === 'difficulty') return p.campaignDiff;
    if (group === 'ai') return p.ai;
    if (group === 'aim') return p.aim;
    if (group === 'team') return p.coopTeam;
    if (group === 'survDiff') return p.surv.diff;
    if (group === 'survAim') return p.surv.aim;
    return '';
  }
  function optFind(group, v) {
    var g = optDef(group); if (!g) return null;
    for (var i = 0; i < g.opts.length; i++) if (g.opts[i].v === v) return g.opts[i];
    return null;
  }
  function optLabel(group, v) { var o = optFind(group, v); return o ? o.t : ''; }
  function optNote(group, v) { var o = optFind(group, v); return o ? o.note : ''; }

  function optGroupHtml(group) {
    var g = optDef(group); if (!g) return '';
    var cur = optValue(group);
    var seg = g.opts.map(function (o) {
      var on = o.v === cur;
      return '<button type="button" class="nsm-opt' + (on ? ' is-on' : '') + '" role="radio" aria-checked="' + (on ? 'true' : 'false') + '" tabindex="' + (on ? '0' : '-1') + '" data-opt="' + group + ':' + o.v + '" data-fkey="opt:' + group + ':' + o.v + '">' +
        '<b>' + o.t + '</b><small>' + o.s + '</small></button>';
    }).join('');
    return '<div class="nsm-grp" data-grp="' + group + '">' +
      '<div class="nsm-grp-h"><span class="nsm-grp-lbl">' + g.label + '<em>' + g.cn + '</em>' + (g.hint ? '<i>' + g.hint + '</i>' : '') + '</span><span class="nsm-grp-val" data-val="' + group + '">' + optLabel(group, cur) + '</span></div>' +
      '<div class="nsm-seg" role="radiogroup" aria-label="' + g.label + '" data-radiogrp>' + seg + '</div>' +
      '<p class="nsm-grp-note" data-note="' + group + '">' + optNote(group, cur) + '</p>' +
    '</div>';
  }

  function loadoutSlotsHtml() {
    var lo = NSM.prefs.surv.loadout, html = '';
    for (var s = 0; s < 3; s++) {
      var w = lo[s];
      if (w) {
        var W = NSM.weapon(w), col = '#' + colHex(W.col);
        html += '<button type="button" class="nsm-slot is-full" data-act="surv-remove" data-slot="' + s + '" data-fkey="slot:' + s + '" title="点击移除 ' + esc(W.n) + '">' +
          '<span class="nsm-slot-n">' + (s + 1) + '</span>' +
          '<span class="nsm-slot-ic">' + iconSvg('w_' + w, col, 'rgba(0,0,0,0)', 22) + '</span>' +
          '<b>' + esc(W.n) + '</b><span class="nsm-slot-x">✕</span></button>';
      } else {
        html += '<div class="nsm-slot"><span class="nsm-slot-n">' + (s + 1) + '</span><span class="nsm-slot-empty">未选择</span></div>';
      }
    }
    return html;
  }
  function loadoutGridHtml() {
    var lo = NSM.prefs.surv.loadout;
    return NSM.WIDS.map(function (id) {
      var W = NSM.weapon(id), idx = lo.indexOf(id), col = '#' + colHex(W.col), on = idx >= 0;
      return '<button type="button" class="nsm-wcard' + (on ? ' is-on' : '') + '" data-wid="' + id + '" data-fkey="w:' + id + '" aria-pressed="' + (on ? 'true' : 'false') + '" style="--wc:' + col + ';--wcs:rgba(' + colRgb(W.col) + ',.16)">' +
        '<span class="nsm-wcard-ord">' + (on ? (idx + 1) : '') + '</span>' +
        '<span class="nsm-wcard-ic">' + iconSvg('w_' + id, col, 'rgba(0,0,0,0)', 24) + '</span>' +
        '<span class="nsm-wcard-tx"><b>' + esc(W.n) + '</b><small>' + esc(NSM.weaponRole(id)) + '</small></span>' +
        '<span class="nsm-wcard-stat">' + esc(shortStat(W)) + '</span>' +
      '</button>';
    }).join('');
  }
  function loadoutGroupHtml() {
    var n = NSM.prefs.surv.loadout.length;
    return '<div class="nsm-grp nsm-grp--loadout" data-grp="loadout">' +
      '<div class="nsm-grp-h"><span class="nsm-grp-lbl">LOADOUT<em>出战武器</em><i>8 选 3 · 顺序即槽位</i></span><span class="nsm-grp-val"><b data-val="loadoutN">' + n + '</b> / 3</span></div>' +
      '<div class="nsm-slots" id="nsmSlots" aria-label="Selected loadout">' + loadoutSlotsHtml() + '</div>' +
      '<div class="nsm-wgrid" id="nsmWGrid">' + loadoutGridHtml() + '</div>' +
      '<div class="nsm-loadctl">' +
        '<button type="button" class="nsm-mini" data-act="surv-random" data-fkey="load:random">✦ 随机组合</button>' +
        '<button type="button" class="nsm-mini" data-act="surv-clear" data-fkey="load:clear">清空</button>' +
        '<span class="nsm-loadtip" id="nsmLoadTip">按选择顺序对应槽位 1 · 2 · 3，首件为开局武器；点卡片加入 / 移出</span>' +
      '</div>' +
    '</div>';
  }

  function briefRecordHtml(modeId) {
    var m = NSM.getMode(modeId), mta = NSM.career();
    if (modeId === 'campaign') {
      var r0 = NSM.recordFor('campaign');
      return '<div class="nsm-brec-main"><span>CAMPAIGN BEST</span><b>' + (mta.bestRoom > 0 ? 'SECTOR ' + mta.bestRoom : '—') + '</b><small>' + esc(mta.bestRoom > 0 ? '最佳得分 ' + NSM.fmtNum(mta.bestScore) : '尚未完成战役部署') + '</small></div>' +
        '<div class="nsm-brec-grid"><div><i>RUNS</i><b>' + mta.runs + '</b></div><div><i>ENDLESS</i><b>' + (mta.endlessBest > 0 ? 'W' + mta.endlessBest : '—') + '</b></div><div><i>ACHIEVEMENTS</i><b>' + mta.achGot + '/' + mta.achTotal + '</b></div></div>';
    }
    if (modeId === 'survival') {
      var diff = NSM.prefs.surv.diff, bests = NSM.survivalBests(), one = bests[diff], all = NSM.survivalBestAny();
      var cur = '<div class="nsm-brec-main"><span>' + diff.toUpperCase() + ' BEST TIME</span><b>' + (one ? esc(NSM.fmtTime(one.t)) : '—') + '</b><small>' + esc(one ? ('击杀 ' + one.kills + (one.loadout ? ' · ' + one.loadout.map(function (w) { return NSM.weapon(w).n; }).join(' / ') : '')) : '本难度尚无存活记录') + '</small></div>';
      var grid = '<div class="nsm-brec-grid nsm-brec-grid--3">' + NSM.DIFFS.map(function (d) {
        var b = bests[d];
        return '<div class="' + (d === diff ? 'is-on' : '') + '"><i>' + d.toUpperCase() + '</i><b>' + (b ? esc(NSM.fmtTime(b.t)) : '—') + '</b></div>';
      }).join('') + '</div>';
      var any = all ? '<div class="nsm-brec-line">全难度最佳：<b>' + esc(NSM.fmtTime(all.t)) + '</b> · ' + all.diff.toUpperCase() + '</div>' : '';
      return cur + grid + any;
    }
    if (modeId === 'endless') {
      var eb = mta.endlessBest;
      return '<div class="nsm-brec-main"><span>ENDLESS BEST</span><b>' + (eb > 0 ? 'WAVE ' + eb : '—') + '</b><small>' + (eb > 0 ? '已到达扇区 ' + eb : '尚无无尽推进记录') + '</small></div>' +
        '<div class="nsm-brec-grid"><div><i>BEST SCORE</i><b>' + (mta.bestScore > 0 ? esc(NSM.fmtNum(mta.bestScore)) : '—') + '</b></div><div><i>TOTAL RUNS</i><b>' + mta.runs + '</b></div><div><i>ACHIEVEMENTS</i><b>' + mta.achGot + '/' + mta.achTotal + '</b></div></div>';
    }
    if (modeId === 'versus') {
      var x = NSM.extra(), tot = x.pvp.p1 + x.pvp.p2;
      return '<div class="nsm-brec-main"><span>LOCAL DUELS</span><b>' + (tot > 0 ? tot + ' 场' : '—') + '</b><small>' + (tot > 0 ? '本机累计 1V1 对战' : '尚无本地对战记录') + '</small></div>' +
        '<div class="nsm-brec-grid"><div class="is-p1"><i>P1 WINS</i><b>' + x.pvp.p1 + '</b></div><div class="is-p2"><i>P2 WINS</i><b>' + x.pvp.p2 + '</b></div><div><i>FORMAT</i><b>BO1</b></div></div>';
    }
    var cx = NSM.extra().coop;
    return '<div class="nsm-brec-main"><span>LOCAL CO-OP BEST</span><b>' + (cx.runs > 0 ? 'SECTOR ' + cx.bestRoom : '—') + '</b><small>' + (cx.runs > 0 ? '本地双人完成 ' + cx.runs + ' 局' : '尚无本地双人合作记录') + '</small></div>' +
      '<div class="nsm-brec-grid"><div><i>LOCAL RUNS</i><b>' + cx.runs + '</b></div><div><i>CAREER BEST</i><b>' + (mta.bestRoom > 0 ? 'S' + mta.bestRoom : '—') + '</b></div><div><i>ACHIEVEMENTS</i><b>' + mta.achGot + '/' + mta.achTotal + '</b></div></div>';
  }

  function versusProtocolHtml() {
    return '<div class="nsm-grp" data-grp="fixed">' +
      '<div class="nsm-grp-h"><span class="nsm-grp-lbl">FIXED PROTOCOL<em>对战规则</em><i>无难度 / 无 AI / 无瞄准选项</i></span><span class="nsm-grp-val">LOCKED</span></div>' +
      '<div class="nsm-fixedgrid">' + (NSM.getMode('versus').fixed || []).map(function (p) {
        return '<div class="nsm-fixedcell"><i>' + p[0] + '</i><b>' + p[1] + '</b></div>';
      }).join('') + '</div>' +
      '<div class="nsm-versus-keys">' +
        '<div class="nsm-vkey is-p1"><span class="nsm-vkey-tag">PLAYER 1</span><div class="nsm-vkey-rows"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动</span><span><kbd>SPACE</kbd> 开火 · <kbd>L-SHIFT</kbd> 翻滚</span><span><kbd>Q</kbd> 切换武器</span></div></div>' +
        '<div class="nsm-vkey-vs">VS</div>' +
        '<div class="nsm-vkey is-p2"><span class="nsm-vkey-tag">PLAYER 2</span><div class="nsm-vkey-rows"><span><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> 移动</span><span><kbd>ENTER</kbd> 开火 · <kbd>R-SHIFT</kbd> 翻滚</span><span><kbd>,</kbd> <kbd>.</kbd> / <kbd>M</kbd> 切换武器</span></div></div>' +
      '</div>' +
      '<p class="nsm-grp-note">双方数值完全对称：16 HP · 移速 8.2 · 固定伤害 9 · 不吃局外成长。一局定胜负。</p>' +
    '</div>';
  }

  function cfgSummaryHtml(m) {
    var p = NSM.prefs, cells = [];
    if (m.id === 'campaign') {
      cells = [['THREAT', optLabel('difficulty', p.campaignDiff)], ['PARTNER', optLabel('ai', p.ai)], ['AIM', optLabel('aim', p.aim)], ['PROTOCOL', '20 SECTORS · 4 BOSSES']];
    } else if (m.id === 'endless') {
      cells = [['BASELINE', 'STANDARD'], ['PARTNER', optLabel('ai', p.ai)], ['AIM', optLabel('aim', p.aim)], ['PROTOCOL', '∞ · 5-WAVE LOOP']];
    } else if (m.id === 'coop') {
      cells = [['TEAM', optLabel('team', p.coopTeam)], ['BASELINE', 'STANDARD'], ['AIM', optLabel('aim', p.aim)], ['PROTOCOL', '20 SECTORS · 2P']];
    } else if (m.id === 'survival') {
      var lo = p.surv.loadout;
      var names = lo.length ? lo.map(function (w) { return NSM.weapon(w).n.split(' ')[0]; }).join(' / ') : '—';
      cells = [['LOADOUT', names], ['TIER', optLabel('survDiff', p.surv.diff)], ['AIM', optLabel('survAim', p.surv.aim)], ['PROTOCOL', 'FIXED ARENA · NO UPGRADES']];
    } else return '';
    return '<div class="nsm-cfg-sum" id="nsmCfgSum" aria-live="polite">' + cells.map(function (c) {
      return '<div><i>' + c[0] + '</i><b title="' + esc(c[1]) + '">' + esc(c[1]) + '</b></div>';
    }).join('') + '</div>';
  }

  var FIELD_NOTES = {
    campaign: [
      '每 5 个扇区一名守关 Boss；穿越 4 幕战区后迎来最终结算。',
      'AI 队友与真实 P2 共用数值：伤害 ×0.95，不自动选卡。',
      '难度选择只作用于本模式，并写入战役存档。'
    ],
    endless: [
      '扇区无终点：每 5 关循环 战斗 → 补给 → 宝箱 → 战斗 → Boss。',
      '敌人强度随扇区持续放大，最佳扇区单独记入战绩。',
      '本模式以标准基准运行，不读取战役难度设置。'
    ],
    coop: [
      '本地双人：P1 使用键鼠，P2 使用方向键 + ENTER + 右 SHIFT。',
      'AI 搭档与本机 P2 共用数值规则：×0.95 伤害，不自动选卡。',
      'P2 倒下后暂时退场，进入下一扇区自动归队。'
    ]
  };
  function fieldNotesHtml(m) {
    var list = FIELD_NOTES[m.id];
    if (!list) return '';
    return '<div class="nsm-tips"><div class="nsm-tips-h"><span>FIELD NOTES</span><em>行动提示</em><i></i></div><ul>' +
      list.map(function (t, i) { return '<li><b>0' + (i + 1) + '</b><span>' + esc(t) + '</span></li>'; }).join('') + '</ul></div>';
  }

  function renderDeploy() {
    var m = NSM.getMode(ui.mode);
    if (!m) return renderModes();
    var g = m.config || [];
    var configHtml = '';
    g.forEach(function (grp) {
      if (grp === 'loadout') configHtml += loadoutGroupHtml();
      else configHtml += optGroupHtml(grp);
    });
    if (!g.length) configHtml = versusProtocolHtml();
    if (m.baseline) {
      configHtml += '<div class="nsm-baseline"><span class="nsm-baseline-dot"></span><b>' + esc(m.baseline) + '</b><em>战役难度设置不会影响本模式</em></div>';
    }
    var nLoad = NSM.prefs.surv.loadout.length;
    var canGo = !(m.id === 'survival' && nLoad !== 3);
    var brief = {
      objective: m.objective.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join(''),
      rules: m.rules.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('')
    };
    return '<section class="nsm-deploy nsm-deploy--' + m.id + '" data-screen="deploy" style="--acc:' + m.accent + ';--acc2:' + m.accent2 + '">' +
      screenHead('to-modes', 'MODE SELECT', '02 / DEPLOYMENT / ' + m.en, m.cn + '<em>' + m.en + '</em>',
        m.kicker, '<span class="nsm-aside-k">MODE STATUS</span><span class="nsm-aside-v is-online"><i></i>READY</span>') +
      '<div class="nsm-deploy-grid">' +
        '<aside class="nsm-brief">' +
          '<div class="nsm-brief-art" aria-hidden="true">' + artImg(m, 'nsm-art-img nsm-brief-img') + '<span class="nsm-brief-art-shade"></span>' + patternSvg(m.pattern) + '<span class="nsm-brief-tag">' + m.no + ' · ' + m.en + '</span></div>' +
          '<div class="nsm-brief-k">OPERATION BRIEF <span>任务简报</span></div>' +
          '<p class="nsm-brief-lead">' + esc(m.overview) + '</p>' +
          '<div class="nsm-brief-sec"><h3><span>OBJECTIVE</span><em>任务目标</em><i></i></h3><ul class="nsm-obj">' + brief.objective + '</ul></div>' +
          '<div class="nsm-brief-sec"><h3><span>RULES</span><em>规则</em><i></i></h3><ul class="nsm-rules">' + brief.rules + '</ul></div>' +
          '<div class="nsm-brief-rec"><h3><span>RECORDS</span><em>历史成绩</em><i></i></h3><div class="nsm-brec" data-brief-rec>' + briefRecordHtml(m.id) + '</div></div>' +
        '</aside>' +
        '<div class="nsm-config">' +
          '<div class="nsm-config-h"><span>DEPLOYMENT CONFIGURATION</span><em>部署配置</em><i></i></div>' +
          '<div class="nsm-config-body" id="nsmConfigBody">' + configHtml + fieldNotesHtml(m) + cfgSummaryHtml(m) + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="nsm-deploy-foot">' +
        '<button type="button" class="nsm-btn-ghost" data-act="to-modes" data-fkey="deploy-back"><span>◀</span> BACK <small>MODE SELECT</small></button>' +
        '<div class="nsm-deploy-note" id="nsmDeployNote">' + esc(m.briefNote || '配置仅作用于当前模式；返回不会丢失其它模式设置。') + '</div>' +
        '<button type="button" class="nsm-btn-go' + (canGo ? '' : ' is-disabled') + '" data-act="deploy" data-fkey="deploy-go"' + (canGo ? '' : ' disabled') + '>' +
          '<span class="nsm-go-ico">▶</span><span class="nsm-go-tx"><b>' + (canGo ? 'DEPLOY' : '选择 3 件武器') + '</b><small>' + (canGo ? '开始部署' : ('还需 ' + (3 - nLoad) + ' 件')) + '</small></span>' +
        '</button>' +
      '</div>' +
    '</section>';
  }

  /* ------------------------------------------------------------------ */
  /*  RECORDS                                                             */
  /* ------------------------------------------------------------------ */
  function statCard(label, value, sub, cls) {
    return '<div class="nsm-stat' + (cls ? ' ' + cls : '') + '"><span class="nsm-stat-k">' + esc(label) + '</span><b class="nsm-stat-v">' + value + '</b><small>' + esc(sub) + '</small></div>';
  }
  function renderRecords() {
    var c = NSM.career(), bests = NSM.survivalBests(), extra = NSM.extra();
    var achs = NSM.achievements();
    var modeRows = NSM.MODES.map(function (m) {
      var r = NSM.recordFor(m.id);
      return '<div class="nsm-recrow" style="--acc:' + m.accent + '">' +
        '<span class="nsm-recdot"></span><span class="nsm-recname"><b>' + m.en + '</b><em>' + m.cn + '</em></span>' +
        '<span class="nsm-recval' + (r.has ? '' : ' is-empty') + '">' + esc(r.value) + '</span><span class="nsm-recsub">' + esc(r.sub) + '</span></div>';
    }).join('');
    var surv = NSM.DIFFS.map(function (d) {
      var b = bests[d];
      return '<div class="nsm-survcol' + (b ? ' has' : '') + '"><span class="nsm-surv-d">' + d.toUpperCase() + '</span><b>' + (b ? esc(NSM.fmtTime(b.t)) : '—') + '</b>' +
        '<small>' + (b ? ('击杀 ' + b.kills + ' · 承伤 ' + (Math.round(b.dmg * 10) / 10) + ' · 到达 ' + b.arrivals) : '尚无记录') + '</small>' +
        '<span class="nsm-surv-lo">' + (b && b.loadout ? esc(b.loadout.map(function (w) { return NSM.weapon(w).n; }).join(' / ')) : '—') + '</span></div>';
    }).join('');
    var achHtml = achs.length ? achs.map(function (a) {
      return '<div class="nsm-ach' + (a.got ? ' is-got' : '') + '"><span class="nsm-ach-ic">' + (a.got ? '★' : '☆') + '</span><span class="nsm-ach-tx"><b>' + esc(a.n) + '</b><small>' + esc(a.d) + '</small></span></div>';
    }).join('') : '<div class="nsm-empty">NO ACHIEVEMENT DATA</div>';
    var totalCoop = extra.coop.runs;
    return '<section class="nsm-sub nsm-records" data-screen="records">' +
      screenHead('to-main', 'MAIN MENU', 'ARCHIVE / RECORDS', '战绩档案<em>RECORDS</em>',
        '以下数字全部读取自真实存档与本地战绩，未完成的项目不会伪造。', '<span class="nsm-aside-k">ACHIEVEMENTS</span><span class="nsm-aside-v">' + c.achGot + ' / ' + c.achTotal + '</span>') +
      '<div class="nsm-scroll" tabindex="-1">' +
        '<div class="nsm-sec"><h3 class="nsm-sec-h"><span>CAREER</span><em>战役生涯</em><i></i></h3><div class="nsm-statgrid">' +
          statCard('BEST SECTOR', (c.bestRoom > 0 ? c.bestRoom + ' <small>/ 20</small>' : '—'), '战役最佳扇区') +
          statCard('BEST SCORE', (c.bestScore > 0 ? esc(NSM.fmtNum(c.bestScore)) : '—'), '战役最高得分') +
          statCard('ENDLESS BEST', (c.endlessBest > 0 ? 'WAVE ' + c.endlessBest : '—'), '无尽最佳扇区') +
          statCard('CREDITS', '◈ ' + esc(NSM.fmtNum(c.coins)), '可用信用点', 'is-gold') +
          statCard('POINTS', esc(NSM.fmtNum(c.points)), '可用积分') +
          statCard('TOTAL RUNS', String(c.runs), '已结算局数') +
          statCard('WEAPONS', c.unlocked + ' <small>/ 8</small>', '军械库已解锁') +
          statCard('SURVIVAL BEST', (NSM.survivalBestAny() ? esc(NSM.fmtTime(NSM.survivalBestAny().t)) : '—'), '全难度最佳存活') +
        '</div></div>' +
        '<div class="nsm-sec"><h3 class="nsm-sec-h"><span>MODE RECORDS</span><em>各模式纪录</em><i></i></h3><div class="nsm-reclist">' + modeRows + '</div></div>' +
        '<div class="nsm-sec"><h3 class="nsm-sec-h"><span>SURVIVAL BEST TIMES</span><em>生存挑战 · 分档纪录</em><i></i></h3><div class="nsm-survtable">' + surv + '</div></div>' +
        '<div class="nsm-sec"><h3 class="nsm-sec-h"><span>LOCAL VERSUS</span><em>本地对战</em><i></i></h3><div class="nsm-statgrid nsm-statgrid--3">' +
          statCard('PLAYER 1 WINS', String(extra.pvp.p1), 'P1 胜场', 'is-p1') +
          statCard('PLAYER 2 WINS', String(extra.pvp.p2), 'P2 胜场', 'is-p2') +
          statCard('DUELS PLAYED', String(extra.pvp.p1 + extra.pvp.p2), '本机 1V1 总场次') +
        '</div></div>' +
        '<div class="nsm-sec"><h3 class="nsm-sec-h"><span>ACHIEVEMENTS</span><em>成就 ' + c.achGot + ' / ' + c.achTotal + '</em><i></i></h3><div class="nsm-achgrid">' + achHtml + '</div></div>' +
        '<div class="nsm-scroll-end">' + (c.runs === 0 && NSM.recordModeCount() === 0 ? '尚无出战记录。完成任意模式后，这里会记录真实成绩。' : ('本地双人合作已结算 ' + totalCoop + ' 局 · 记录仅保存在当前设备。')) + '</div>' +
      '</div>' +
    '</section>';
  }

  /* ------------------------------------------------------------------ */
  /*  CONTROLS / HELP                                                     */
  /* ------------------------------------------------------------------ */
  function renderControls() {
    var groups = [], html = '';
    try {
      if (typeof B66Input !== 'undefined' && B66Input.ACT && B66Input.mapping) {
        var labels = ['P1 / SHARED', 'P2 (CO-OP / VERSUS)', 'SYSTEM', 'WEAPON SLOTS'];
        var map = B66Input.mapping, ACT = B66Input.ACT;
        for (var gi = 0; gi < labels.length; gi++) {
          var rows = '';
          for (var i = 0; i < ACT.length; i++) {
            var a = ACT[i]; if (a.g !== gi) continue;
            var m = map[a.id] || [];
            rows += '<div class="nsm-keyrow"><span class="nm">' + esc(a.n) + '</span><span class="ks"><kbd>' + esc(B66Input.label(m[0])) + '</kbd>' + (m[1] ? '<kbd>' + esc(B66Input.label(m[1])) + '</kbd>' : '') + '</span></div>';
          }
          groups.push('<div class="nsm-keygrp"><h3><span>' + labels[gi] + '</span><i></i></h3><div class="nsm-keyrows">' + rows + '</div></div>');
        }
      }
    } catch (e) { groups = []; }
    if (!groups.length) {
      groups.push('<div class="nsm-keygrp"><h3><span>DEFAULT CONTROLS</span><i></i></h3><div class="nsm-keyrows">' +
        '<div class="nsm-keyrow"><span class="nm">MOVE</span><span class="ks"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span></div>' +
        '<div class="nsm-keyrow"><span class="nm">FIRE</span><span class="ks"><kbd>SPACE</kbd><kbd>J</kbd></span></div>' +
        '<div class="nsm-keyrow"><span class="nm">DASH / ROLL</span><span class="ks"><kbd>L-SHIFT</kbd></span></div>' +
        '<div class="nsm-keyrow"><span class="nm">CYCLE WEAPON</span><span class="ks"><kbd>Q</kbd></span></div>' +
        '<div class="nsm-keyrow"><span class="nm">PAUSE</span><span class="ks"><kbd>ESC</kbd></span></div>' +
        '<div class="nsm-keyrow"><span class="nm">P2 MOVE / FIRE</span><span class="ks"><kbd>↑↓←→</kbd><kbd>ENTER</kbd></span></div>' +
        '</div></div>');
    }
    html = groups.join('');
    return '<section class="nsm-sub nsm-controls" data-screen="controls">' +
      screenHead('to-main', 'MAIN MENU', 'MANUAL / CONTROLS', '操作说明<em>CONTROLS &amp; HELP</em>',
        '键位列表实时读取当前自定义映射；修改请打开按键自定义。', '<span class="nsm-aside-k">ACTIONS</span><span class="nsm-aside-v">' + (function () { try { return B66Input.ACT.length; } catch (e) { return 26; } })() + '</span>') +
      '<div class="nsm-scroll" tabindex="-1">' +
        '<div class="nsm-ctl-top">' +
          '<div class="nsm-ctl-tips">' +
            '<div class="nsm-ctl-tip"><span>SOLO / P1</span><p><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动 · <kbd>SPACE</kbd> 开火 · <kbd>L-SHIFT</kbd> 翻滚 · <kbd>Q</kbd> 换枪 · <kbd>1–8</kbd> 武器槽 · <kbd>E</kbd> 传送门 · <kbd>ESC</kbd> 暂停</p></div>' +
            '<div class="nsm-ctl-tip"><span>P2 · LOCAL 2P</span><p><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> 移动 · <kbd>ENTER</kbd> 开火 · <kbd>R-SHIFT</kbd> 翻滚 · <kbd>,</kbd> <kbd>.</kbd> / <kbd>M</kbd> 换枪</p></div>' +
            '<div class="nsm-ctl-tip"><span>TOUCH</span><p>左下方方向键移动 · 右下 ROLL 翻滚 · 自动开火并锁定最近目标；瞄准方式为 MANUAL 时触屏自动回退 AUTO-LOCK。</p></div>' +
          '</div>' +
          '<button type="button" class="nsm-btn-ghost nsm-ctl-custom" data-act="open-settings" data-fkey="ctl-custom">' + svgIcon('key') + '<span>自定义按键</span><small>OPEN KEY BINDINGS</small></button>' +
        '</div>' +
        '<div class="nsm-keygrid">' + html + '</div>' +
        '<div class="nsm-ctl-note">CAMPAIGN / ENDLESS / SURVIVAL / VERSUS / CO-OP 共用同一套输入系统；在 SETTINGS 中修改后立即生效并自动保存。生存挑战的 8 件武器可用数字键 1–8 在部署页快速勾选，局内用 Q 或 1–3 切换已选武器。</div>' +
      '</div>' +
    '</section>';
  }

  /* ------------------------------------------------------------------ */
  /*  render / focus                                                      */
  /* ------------------------------------------------------------------ */
  function renderScreen(opts) {
    opts = opts || {};
    if (!view) return;
    var html = '';
    if (ui.screen === 'modes') html = renderModes();
    else if (ui.screen === 'deploy') html = renderDeploy();
    else if (ui.screen === 'records') html = renderRecords();
    else if (ui.screen === 'controls') html = renderControls();
    else html = renderMain();
    view.innerHTML = html;
    root.setAttribute('data-screen', ui.screen);
    if (hintsEl) hintsEl.innerHTML = HINTS[ui.screen] || HINTS.main;
    var curEl = byId('nsmCur'); if (curEl) curEl.textContent = SCREEN_LABEL[ui.screen] || 'MAIN MENU';
    view.classList.remove('is-enter');
    if (!ui.reduced) { void view.offsetWidth; view.classList.add('is-enter'); }
    if (opts.focus) setFocusKey(opts.focus);
    if (ui.screen === 'deploy' && ui.mode === 'survival') fixDeployForSurvival();
  }

  function fixDeployForSurvival() {
    /* nothing extra yet: state is already in DOM; keeps hooks for future */
  }

  /* sync option states in place (no re-render → no focus loss) */
  function updateCfgSummary() {
    var m = NSM.getMode(ui.mode); var sum = byId('nsmCfgSum');
    if (!m || !sum) return;
    var html = cfgSummaryHtml(m);
    if (html) sum.innerHTML = html.replace(/^<div[^>]*>/, '').replace(/<\/div>$/, '');
  }

  function syncDeployUI() {
    if (ui.screen !== 'deploy') return;
    var m = NSM.getMode(ui.mode); if (!m) return;
    ['difficulty', 'ai', 'aim', 'team', 'survDiff', 'survAim'].forEach(function (grp) {
      var wrap = view.querySelector('[data-grp="' + grp + '"]'); if (!wrap) return;
      var cur = optValue(grp);
      qsa('[data-opt]', wrap).forEach(function (b) {
        var tok = b.getAttribute('data-opt'), v = tok.slice(tok.indexOf(':') + 1);
        var on = v === cur;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.setAttribute('tabindex', on ? '0' : '-1');
      });
      var val = wrap.querySelector('[data-val="' + grp + '"]'); if (val) val.textContent = optLabel(grp, cur);
      var note = wrap.querySelector('[data-note="' + grp + '"]'); if (note) note.textContent = optNote(grp, cur);
    });
    if (m.id === 'survival') {
      var brec = view.querySelector('[data-brief-rec]'); if (brec) brec.innerHTML = briefRecordHtml('survival');
      syncLoadoutUI();
    }
    updateCfgSummary();
  }

  function syncLoadoutUI() {
    if (ui.screen !== 'deploy' || ui.mode !== 'survival') return;
    var lo = NSM.prefs.surv.loadout;
    var grid = byId('nsmWGrid');
    if (grid) {
      Array.prototype.forEach.call(grid.querySelectorAll('[data-wid]'), function (b) {
        var id = b.getAttribute('data-wid'), i = lo.indexOf(id), on = i >= 0;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        var o = b.querySelector('.nsm-wcard-ord'); if (o) o.textContent = on ? String(i + 1) : '';
      });
    }
    var slots = byId('nsmSlots'); if (slots) slots.innerHTML = loadoutSlotsHtml();
    var nc = view.querySelector('[data-val="loadoutN"]'); if (nc) nc.textContent = String(lo.length);
    var go = view.querySelector('[data-act="deploy"]');
    if (go) {
      var ok = lo.length === 3;
      go.disabled = !ok; go.classList.toggle('is-disabled', !ok);
      var b = go.querySelector('b'), sm = go.querySelector('small');
      if (b) b.textContent = ok ? 'DEPLOY' : '选择 3 件武器';
      if (sm) sm.textContent = ok ? '开始部署' : ('还需 ' + (3 - lo.length) + ' 件');
    }
    updateCfgSummary();
  }

  function flashTip(msg, warn) {
    var el = byId('nsmLoadTip'); if (!el) { toast(msg); return; }
    el.textContent = msg; el.classList.toggle('is-warn', !!warn);
    try { clearTimeout(ui.tipT); } catch (e) {}
    ui.tipT = setTimeout(function () {
      if (el) { el.textContent = '按选择顺序对应槽位 1 · 2 · 3，首件为开局武器；点卡片加入 / 移出'; el.classList.remove('is-warn'); }
    }, 2600);
  }
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg; toastEl.classList.add('is-on');
    try { clearTimeout(toastT); } catch (e) {}
    toastT = setTimeout(function () { toastEl.classList.remove('is-on'); }, 2600);
  }

  /* ------------------------------------------------------------------ */
  /*  navigation                                                          */
  /* ------------------------------------------------------------------ */
  function currentFocusKey() {
    var a = document.activeElement;
    if (inRoot(a) && a.getAttribute) return a.getAttribute('data-fkey') || null;
    return null;
  }
  function go(screen, modeId, focusKey) {
    if (ui.busy) return;
    if (screen === 'main') { ui.screen = 'main'; ui.mode = null; }
    else if (screen === 'modes') { ui.screen = 'modes'; ui.mode = null; }
    else if (screen === 'deploy') {
      if (!modeId) modeId = ui.mode;
      if (!modeId || !NSM.getMode(modeId)) return;
      ui.screen = 'deploy'; ui.mode = modeId;
    } else if (screen === 'records' || screen === 'controls') { ui.screen = screen; }
    else return;
    renderScreen({ focus: focusKey || null });
    try { if (window.S && S.ui && ui.kb) S.ui(); } catch (e) {}
  }
  function goBack() {
    if (ui.busy) return;
    if (ui.screen === 'deploy') { var m = ui.mode; go('modes', null, 'mode:' + m); }
    else if (ui.screen === 'modes') { go('main', null, ui.lastMainFocus || 'cta-main'); }
    else if (ui.screen === 'records' || ui.screen === 'controls') { go('main', null, ui.lastMainFocus || 'cta-main'); }
    try { if (window.S && S.uiBack) S.uiBack(); } catch (e) {}
  }
  function openSettingsFromMenu() {
    try { if (typeof initAudio === 'function') initAudio(); } catch (e) {}
    try { if (typeof openSettings === 'function') openSettings(); } catch (e) {}
  }
  function openOutpost() {
    try { if (typeof initAudio === 'function') initAudio(); } catch (e) {}
    try { if (typeof showShop === 'function') showShop(); else toast('OUTPOST 暂不可用'); } catch (e) { toast('OUTPOST 打开失败'); }
  }

  function doDeploy() {
    if (ui.busy) return;
    var modeId = ui.mode, m = NSM.getMode(modeId);
    if (!m) return;
    if (modeId === 'survival' && NSM.prefs.surv.loadout.length !== 3) {
      flashTip('需要选满 3 件武器才能部署', true); return;
    }
    ui.busy = true;
    try { if (typeof initAudio === 'function') initAudio(); } catch (e) {}
    var fade = byId('fade');
    if (fade) { fade.style.transition = 'opacity .18s ease'; fade.style.pointerEvents = 'none'; fade.style.opacity = '1'; }
    var wait = ui.reduced ? 20 : 190;
    setTimeout(function () {
      var res = NSM.startMode(modeId);
      if (!res || !res.ok) {
        ui.busy = false;
        if (fade) fade.style.opacity = '0';
        toast('部署失败：' + ((res && res.error) || '未知错误'));
        return;
      }
      try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
      setTimeout(function () {
        if (fade) fade.style.opacity = '0';
        ui.busy = false;
        syncVisibility();
      }, 60);
    }, wait);
  }

  function selectMode(id) {
    if (!NSM.getMode(id)) return;
    go('deploy', id, ui.kb ? 'deploy-go' : null);
  }

  /* ------------------------------------------------------------------ */
  /*  actions                                                             */
  /* ------------------------------------------------------------------ */
  function handleAct(act, el) {
    switch (act) {
      case 'open-modes': ui.lastMainFocus = 'cta-main'; go('modes', null, ui.kb ? 'mode:campaign' : null); break;
      case 'open-records': ui.lastMainFocus = 'nav-records'; go('records', null, ui.kb ? 'back' : null); break;
      case 'open-controls': ui.lastMainFocus = 'nav-controls'; go('controls', null, ui.kb ? 'back' : null); break;
      case 'open-outpost': openOutpost(); break;
      case 'open-settings': openSettingsFromMenu(); break;
      case 'to-main': goBack(); break;
      case 'to-modes': go('modes', null, ui.mode ? ('mode:' + ui.mode) : 'mode:campaign'); break;
      case 'deploy': doDeploy(); break;
      case 'surv-random': {
        var msg = NSM.randomSurvLoadout(); syncLoadoutUI(); flashTip(msg); break;
      }
      case 'surv-clear': {
        var cmsg = NSM.clearSurvLoadout(); syncLoadoutUI(); flashTip(cmsg, true); break;
      }
      case 'surv-remove': {
        var s = +el.getAttribute('data-slot');
        var removed = NSM.prefs.surv.loadout[s];
        if (removed) { NSM.prefs.surv.loadout.splice(s, 1); syncLoadoutUI(); flashTip('已移出 ' + NSM.weapon(removed).n); if (ui.kb) setFocusKey('w:' + removed); }
        break;
      }
      default: break;
    }
  }
  function applyOption(token) {
    var i = token.indexOf(':'); if (i < 0) return;
    var grp = token.slice(0, i), val = token.slice(i + 1);
    if (grp === 'difficulty') NSM.setCampaignDifficulty(val);
    else if (grp === 'ai') NSM.setAI(val);
    else if (grp === 'aim') NSM.setAim(val);
    else if (grp === 'team') NSM.setCoopTeam(val);
    else if (grp === 'survDiff') NSM.setSurvDifficulty(val);
    else if (grp === 'survAim') NSM.setSurvAim(val);
    else return;
    syncDeployUI();
  }
  function toggleWeaponUI(id) {
    var r = NSM.toggleSurvWeapon(id);
    syncLoadoutUI();
    flashTip(r.msg, !r.ok);
  }

  function onRootClick(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-act],[data-mode],[data-opt],[data-wid]') : null;
    if (!t || !root.contains(t) || t.disabled) return;
    if (t.hasAttribute('data-act')) { handleAct(t.getAttribute('data-act'), t); return; }
    if (t.hasAttribute('data-mode')) { selectMode(t.getAttribute('data-mode')); return; }
    if (t.hasAttribute('data-opt')) { applyOption(t.getAttribute('data-opt')); return; }
    if (t.hasAttribute('data-wid')) { toggleWeaponUI(t.getAttribute('data-wid')); return; }
  }

  /* ------------------------------------------------------------------ */
  /*  keyboard / focus                                                    */
  /* ------------------------------------------------------------------ */
  function settingsOpenNow() {
    try { if (typeof settingsOpen === 'function') return settingsOpen(); } catch (e) {}
    var s = byId('settings'); return !!(s && s.classList.contains('on'));
  }
  function focusableInView() {
    if (!view) return [];
    return Array.prototype.slice.call(view.querySelectorAll('button:not([disabled]), [tabindex="0"]')).filter(function (el) {
      if (el.getAttribute('tabindex') === '-1') return false;
      var r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    });
  }
  function spatialMove(code) {
    var list = focusableInView(); if (!list.length) return;
    var cur = document.activeElement;
    if (!inRoot(cur)) { try { list[0].focus(); } catch (e) {} return; }
    var r0 = cur.getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
    var best = null, bs = 1e9;
    for (var i = 0; i < list.length; i++) {
      var el = list[i]; if (el === cur) continue;
      var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, dx = x - cx, dy = y - cy;
      var primary = 0, other = 0, ok = false;
      if (code === 'ArrowRight') { ok = dx > 10; primary = dx; other = Math.abs(dy); }
      else if (code === 'ArrowLeft') { ok = dx < -10; primary = -dx; other = Math.abs(dy); }
      else if (code === 'ArrowDown') { ok = dy > 10; primary = dy; other = Math.abs(dx); }
      else if (code === 'ArrowUp') { ok = dy < -10; primary = -dy; other = Math.abs(dx); }
      if (!ok) continue;
      var score = primary + other * 2.4;
      if (score < bs) { bs = score; best = el; }
    }
    if (best) {
      try { best.focus({ preventScroll: true }); } catch (e) { try { best.focus(); } catch (e2) {} }
      try { best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e3) {}
    }
  }
  function onKeyDown(e) {
    if (!ui.visible) return;
    if (settingsOpenNow()) return;              /* let the existing settings / key-capture handle keys */
    if (e.defaultPrevented) return;
    var code = e.code || '';
    var t = e.target;
    var modal = t && t.closest ? t.closest('[data-nsm-modal], #settings') : null;
    if (modal) return;
    var handled = false;

    if (code === 'Escape') {
      handled = true; e.preventDefault(); e.stopPropagation();
      goBack();
    } else if (code === 'Tab') {
      /* keep focus inside the overlay while it is visible */
      var list = focusableInView(); if (list.length) {
        var first = list[0], last = list[list.length - 1];
        if (!inRoot(document.activeElement)) { e.preventDefault(); try { (e.shiftKey ? last : first).focus(); } catch (er) {} }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); try { first.focus(); } catch (er2) {} }
        else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); try { last.focus(); } catch (er3) {} }
      }
      return;
    } else if (ui.screen === 'deploy' && ui.mode === 'survival' && /^Digit[1-8]$/.test(code) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      var wi = +code.slice(5) - 1; if (wi >= 0 && wi < 8) { handled = true; e.preventDefault(); e.stopPropagation(); toggleWeaponUI(NSM.WIDS[wi]); }
    } else if (ui.screen === 'modes' && /^Digit[1-5]$/.test(code) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      var mi = +code.slice(5) - 1; if (mi >= 0 && mi < NSM.MODES.length) { handled = true; e.preventDefault(); e.stopPropagation(); selectMode(NSM.MODES[mi].id); }
    } else if (ui.screen === 'deploy' && (code === 'ArrowLeft' || code === 'ArrowRight') && t && t.closest && t.closest('[data-radiogrp]')) {
      var grpEl = t.closest('[data-radiogrp]');
      var opts = Array.prototype.slice.call(grpEl.querySelectorAll('[data-opt]'));
      var curI = opts.indexOf(t.closest('[data-opt]'));
      if (curI < 0) curI = opts.findIndex(function (b) { return b.getAttribute('aria-checked') === 'true'; });
      if (opts.length) {
        var nI = (curI + (code === 'ArrowRight' ? 1 : -1) + opts.length) % opts.length;
        var next = opts[nI];
        handled = true; e.preventDefault(); e.stopPropagation();
        try { next.click(); } catch (er) {}
        try { next.focus({ preventScroll: true }); } catch (er2) {}
        try { if (window.S && S.ui) S.ui(); } catch (er3) {}
      }
    } else if (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight') {
      handled = true; e.preventDefault(); e.stopPropagation(); spatialMove(code);
    } else if (code === 'Home' || code === 'End') {
      var fl = focusableInView(); if (fl.length) { handled = true; e.preventDefault(); e.stopPropagation(); try { (code === 'Home' ? fl[0] : fl[fl.length - 1]).focus(); } catch (er) {} }
    } else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      /* activate the focused overlay button ourselves (works for real + synthetic keys and keeps
         the stock game handler from swallowing Space/Enter while the menu is up) */
      var f = document.activeElement;
      if (f && f.tagName === 'BUTTON' && inRoot(f) && !f.disabled) {
        handled = true; e.preventDefault(); e.stopPropagation();
        if (!e.repeat) { try { f.click(); } catch (er) {} }
      } else {
        e.stopPropagation(); return;
      }
    } else {
      /* swallow all other gameplay keys while the overlay is up (Tab handled above) */
      if (code !== 'F3' && code !== 'F5' && code !== 'F11' && code !== 'F12' && code !== 'KeyR' && !e.metaKey && !e.ctrlKey) {
        e.stopPropagation();
      }
    }
    if (handled) return;
  }

  function onKeyUp(e) {
    if (!ui.visible || settingsOpenNow()) return;
    /* keep released keys from leaking into the game while in the menu */
    e.stopPropagation();
  }

  /* ------------------------------------------------------------------ */
  /*  FX canvas (lightweight dust + scan)                                 */
  /* ------------------------------------------------------------------ */
  function fxResize() {
    if (!fx.cv) return;
    var r = fx.cv.getBoundingClientRect();
    var dpr = Math.min(1.5, window.devicePixelRatio || 1);
    fx.w = Math.max(1, Math.round(r.width * dpr)); fx.h = Math.max(1, Math.round(r.height * dpr));
    fx.cv.width = fx.w; fx.cv.height = fx.h;
  }
  function fxInit() {
    fx.cv = byId('nsmFx'); if (!fx.cv) return;
    fx.ctx = fx.cv.getContext('2d');
    fx.dots = [];
    for (var i = 0; i < 34; i++) {
      fx.dots.push({
        x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.6,
        s: 0.006 + Math.random() * 0.018, d: (Math.random() - 0.5) * 0.012, a: 0.12 + Math.random() * 0.3
      });
    }
    fxResize();
    window.addEventListener('resize', fxResize, { passive: true });
  }
  function fxLoop(ts) {
    if (!fx.ctx || !ui.visible || ui.reduced) { fx.raf = 0; return; }
    var w = fx.w, h = fx.h, ctx = fx.ctx;
    var now = ts || 0, dt = Math.min(50, now - (fx.t || now)); fx.t = now;
    ctx.clearRect(0, 0, w, h);
    for (var i = 0; i < fx.dots.length; i++) {
      var p = fx.dots[i];
      p.y -= p.s * dt * 0.06; p.x += p.d * dt * 0.06;
      if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
      if (p.x < -0.02) p.x = 1.02; if (p.x > 1.02) p.x = -0.02;
      var tw = 0.65 + 0.35 * Math.sin(now * 0.0012 + i * 1.7);
      ctx.beginPath();
      ctx.fillStyle = 'rgba(150,215,255,' + (p.a * tw).toFixed(3) + ')';
      ctx.arc(p.x * w, p.y * h, p.r * (w / 1440 + 0.35), 0, 6.2832);
      ctx.fill();
    }
    fx.raf = requestAnimationFrame(fxLoop);
  }
  function fxStart() {
    if (ui.reduced || !fx.ctx || fx.raf) return;
    fx.t = 0; fx.raf = requestAnimationFrame(fxLoop);
  }
  function fxStop() { if (fx.raf) { cancelAnimationFrame(fx.raf); fx.raf = 0; } if (fx.ctx) fx.ctx.clearRect(0, 0, fx.w, fx.h); }

  /* ------------------------------------------------------------------ */
  /*  visibility bridge with existing #menu / state                       */
  /* ------------------------------------------------------------------ */
  function menuShouldShow() {
    var menu = byId('menu');
    if (!menu || menu.classList.contains('hidden')) return false;
    try { if (typeof state !== 'undefined' && state !== 'menu') return false; } catch (e) {}
    return true;
  }
  function showOverlay() {
    if (!root) return;
    var menu = byId('menu');
    NSM.refreshSurvFromStore();
    NSM.restoreCampaignRuntime();
    var pend = NSM.pendingReturn; NSM.pendingReturn = null;
    ui.visible = true;
    root.classList.remove('nsm-hidden');
    root.removeAttribute('aria-hidden');
    document.body.classList.add('nsm-on');
    if (menu) {
      try { menu.setAttribute('aria-hidden', 'true'); } catch (e) {}
      try { menu.inert = true; } catch (e2) {}
    }
    if (pend === 'survival-deploy') { ui.mode = 'survival'; ui.screen = 'deploy'; renderScreen({ focus: null }); }
    else { ui.screen = 'main'; ui.mode = null; renderScreen({ focus: null }); }
    fxResize(); fxStart();
  }
  function hideOverlay() {
    if (!root) return;
    ui.visible = false; ui.busy = false;
    root.classList.add('nsm-hidden');
    root.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('nsm-on');
    var menu = byId('menu');
    if (menu) { try { menu.removeAttribute('aria-hidden'); menu.inert = false; } catch (e) {} }
    fxStop();
    try { if (toastEl) toastEl.classList.remove('is-on'); } catch (e) {}
  }
  var visT = 0;
  function syncVisibility() {
    if (!root) return;
    var show = menuShouldShow();
    if (show && !ui.visible) showOverlay();
    else if (show && ui.visible) {
      /* already visible: if the user returned to the menu via backMenu while overlay stayed,
         refresh current screen data without losing screen */
      if (ui.screen === 'deploy' && ui.mode === 'survival') syncDeployUI();
    } else if (!show && ui.visible) hideOverlay();
  }

  /* ------------------------------------------------------------------ */
  /*  boot                                                                */
  /* ------------------------------------------------------------------ */
  function bootUI() {
    root = byId('nsMenu');
    if (!root) return;
    root.innerHTML = chromeHtml();
    view = byId('nsmView'); hintsEl = byId('nsmHints'); toastEl = byId('nsmToast');
    try { mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)'); ui.reduced = !!mqReduce.matches; } catch (e) { ui.reduced = false; }
    if (mqReduce) {
      var onMq = function () {
        ui.reduced = !!mqReduce.matches;
        if (ui.reduced) fxStop(); else if (ui.visible) fxStart();
      };
      try { if (mqReduce.addEventListener) mqReduce.addEventListener('change', onMq); else if (mqReduce.addListener) mqReduce.addListener(onMq); } catch (e) {}
    }
    fxInit();

    root.addEventListener('click', onRootClick);
    root.addEventListener('pointerdown', function () { ui.kb = false; }, true);
    root.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      /* hover sound on cards / rail, throttled */
      var t = e.target && e.target.closest ? e.target.closest('.nsm-mcard,.nsm-rail-btn,.nsm-cta,.nsm-wcard,.nsm-opt') : null;
      if (!t || t === onRootClick._lastH) return;
      var now = performance.now(); if (now - (onRootClick._lastHT || 0) < 60) return;
      onRootClick._lastH = t; onRootClick._lastHT = now;
      try { if (window.S && S.uiHover) S.uiHover(); } catch (er) {}
    });
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('pointerdown', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('.nsm-mcard,.nsm-rail-btn,.nsm-cta') : null;
      if (t) ui.kb = false;
    }, true);

    /* watch the existing menu's hidden class: every entry/exit path (newRun / backMenu /
       gameOver→MENU / showShop→BACK / programmatic) flows through this one observer. */
    var menu = byId('menu');
    if (menu) {
      try {
        var mo = new MutationObserver(function () { syncVisibility(); });
        mo.observe(menu, { attributes: true, attributeFilter: ['class', 'style'] });
      } catch (e) {}
    }
    /* initial state */
    syncVisibility();
    /* in case core boot finishes a tick later */
    setTimeout(syncVisibility, 60);
    setTimeout(syncVisibility, 900);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootUI);
  else bootUI();

  /* test / automation hooks */
  NSM.ui = {
    get visible() { return ui.visible; },
    get screen() { return ui.screen; },
    get mode() { return ui.mode; },
    get busy() { return ui.busy; },
    get reduced() { return ui.reduced; },
    go: function (screen, modeId) { ui.kb = true; go(screen, modeId); },
    back: function () { ui.kb = true; goBack(); },
    deploy: doDeploy,
    root: function () { return root; },
    view: function () { return view; }
  };
})();
