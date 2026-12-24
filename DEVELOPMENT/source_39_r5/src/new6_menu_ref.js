/* =====================================================================
   NOVA STRIKE B67 · NEW6 主菜单易用性重制 — 独立菜单 UI 组件
   ---------------------------------------------------------------------
   流程（两级半）：
     1. 主菜单 main（标志 + 一句话 + 大号「开始游戏」+ 军械库 / 战绩 / 操作说明 / 设置）
     2. 模式选择 modes（SOLO OPERATIONS / MULTIPLAYER 两组，点卡片选中）
        └─ 同页展开简易部署配置：桌面右侧配置区 / 移动下方抽屉 → 直接部署进游戏
     独立页面：records（战绩/成就/全部统计）、controls（操作说明与按键自定义）
     桥接复用：原生 #settings（设置）与 #panel OUTPOST（军械库，showShop）

   职责与工程边界：
     - 只读写 #nsMenu 内部 DOM；隐藏旧 #menu 视觉但保留其 DOM 与原生状态机；
     - menu_core.js（NSM 模式/配置/存档/startMode）与 survival_challenge_hosted.js
       完全不动；8 选 3、难度/瞄准独立存档键、各模式规则与数值 0 改动；
     - NEW 5 战斗补丁（红弹光晕、炸弹爆炸即清、生存固定场防僵直守卫）原样保留；
     - 事件只在 bootUI 注册一次（#nsMenu 单一 click 委托 + window keydown/keyup），
       不重复初始化游戏实例、不重复初始化 AudioContext、不注册定时器循环。
   ===================================================================== */
(function () {
  'use strict';
  if (window.NSM_UI || !window.NSM) return;
  window.NSM_UI = true;

  var NSM = window.NSM;
  var ONBOARD_KEY = 'nsMenu6Onboarded_v1';

  var root, view, hintsEl, toastEl, obEl;
  var toastT = 0;
  var mqReduce = null;
  var fx = { raf: 0, cv: null, ctx: null, w: 0, h: 0, dots: [], t: 0 };

  var ui = {
    visible: false, screen: 'main', mode: null, busy: false, kb: false,
    reduced: false, onboarding: false, launching: false,
    lastMainFocus: 'cta-main', resumeScreen: null, resumeMode: null,
    clearTimer: 0, focusAfterRender: null
  };

  /* ------------------------------------------------------------------ */
  /*  基础工具                                                            */
  /* ------------------------------------------------------------------ */
  function esc(s) { return NSM.esc(s); }
  function byId(id) { return document.getElementById(id); }
  function qsa(sel, el) { return Array.prototype.slice.call((el || root).querySelectorAll(sel)); }
  function inRoot(el) { return !!(el && root && root.contains(el)); }
  function colHex(n) { return ('000000' + ((+n || 0) >>> 0).toString(16)).slice(-6); }
  function colRgb(n) { n = +n || 0; return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255); }
  function svgIcon(name, cls) {
    return '<svg class="n6-svg' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#n6-i-' + name + '"/></svg>';
  }
  function isVis(el) {
    if (!el || !inRoot(el)) return false;
    try {
      if (el.disabled) return false;
      if (el.closest && el.closest('[inert]')) return false;
      var cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      var r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    } catch (e) { return false; }
  }
  function focusEl(elOrSel) {
    try {
      var el = (typeof elOrSel === 'string') ? root.querySelector(elOrSel) : elOrSel;
      if (el && el.focus && isVis(el)) {
        try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
        return true;
      }
    } catch (e) {}
    return false;
  }
  function setFocusKey(k) {
    if (!k) return false;
    return focusEl('[data-fkey="' + String(k).replace(/"/g, '') + '"]');
  }
  function artImg(m) {
    var src = (NSM.ART && NSM.ART[m.id]) || '';
    return src ? '<img alt="" draggable="false" decoding="async" src="' + src + '">' : '';
  }
  function sfx(name) {
    try { if (window.S && typeof S[name] === 'function') S[name](); } catch (e) {}
  }

  /* 首次引导标记只写入独立新键，绝不触碰任何游戏存档键 */
  function onboarded() {
    try { return localStorage.getItem(ONBOARD_KEY) === '1'; } catch (e) { return false; }
  }
  function markOnboarded() {
    try { localStorage.setItem(ONBOARD_KEY, '1'); } catch (e) {}
  }

  /* ------------------------------------------------------------------ */
  /*  模式卡片精简文案（中文一句话 + 最多 2 个辅助标签）                    */
  /* ------------------------------------------------------------------ */
  var SHORT = {
    campaign: { desc: '逐关推进 20 个扇区，构筑强化并击败守关 Boss。', tags: ['初次推荐', '20 关主线'] },
    survival: { desc: '自选 3 件武器，在不断增强的怪潮中挑战存活极限。', tags: ['8 选 3 武器', '独立纪录'] },
    endless: { desc: '没有终点的持续推关，看你能把战线推到第几扇区。', tags: ['无尽推进', '标准基准'] },
    versus: { desc: '本地同屏 1V1 对决，双方数值完全对称。', tags: ['本地 1V1', '对称数值'] },
    coop: { desc: '本地双人同屏或 AI 队友补位，并肩打通战役。', tags: ['双人 / AI', '协同作战'] }
  };
  var DEPLOY_LABEL = {
    campaign: ['开始战役', '进入扇区 1'],
    survival: ['开始生存挑战', '携带 3 件自选武器'],
    endless: ['开始无尽模式', '标准基准 · 无终点'],
    versus: ['开始对局', '本地 1V1 · 一局定胜负'],
    coop: ['开始合作', '共同推进扇区']
  };

  /* ------------------------------------------------------------------ */
  /*  图标 sprite 与页面骨架                                              */
  /* ------------------------------------------------------------------ */
  function chromeHtml() {
    return '' +
      '<svg class="n6-sprite" aria-hidden="true" focusable="false"><defs>' +
        '<symbol id="n6-i-logo" viewBox="0 0 48 48"><path d="M24 3.5 29.2 18.8 44.5 24 29.2 29.2 24 44.5 18.8 29.2 3.5 24 18.8 18.8Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M24 13.2 27 21 34.8 24 27 27 24 34.8 21 27 13.2 24 21 21Z" fill="currentColor"/><circle cx="24" cy="24" r="21.5" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="2.5 5.5" opacity=".55"/></symbol>' +
        '<symbol id="n6-i-arrow" viewBox="0 0 24 24"><path d="M4.5 12h14M12.5 6l6 6-6 6"/></symbol>' +
        '<symbol id="n6-i-outpost" viewBox="0 0 24 24"><path d="M12 2.6 20.2 7.3v9.4L12 21.4 3.8 16.7V7.3Z"/><path d="M12 7.4l4.6 2.6v5.2L12 17.8l-4.6-2.6V10Z"/></symbol>' +
        '<symbol id="n6-i-records" viewBox="0 0 24 24"><path d="M4 20h16M6.5 20v-6M11 20V8.5M15.5 20v-9.5M20 20V5"/></symbol>' +
        '<symbol id="n6-i-controls" viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2.2"/><path d="M6 10.2h1M9.2 10.2h1M12.4 10.2h1M15.6 10.2h1M18.2 10.2h.2M7 14.2h10"/></symbol>' +
        '<symbol id="n6-i-settings" viewBox="0 0 24 24"><path d="M4 7.2h8.5M18 7.2h2M4 12h3.5M12.8 12h7.2M4 16.8h10.5M19.5 16.8h.5"/><circle cx="15.2" cy="7.2" r="2.1"/><circle cx="10" cy="12" r="2.1"/><circle cx="17.3" cy="16.8" r="2.1"/></symbol>' +
        '<symbol id="n6-i-key" viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="3.6"/><path d="M10.2 13 20 3.4M15.8 7.6l2.6 2.4M18.4 5l2.4 2.3"/></symbol>' +
      '</defs></svg>' +
      '<div class="n6-bg" aria-hidden="true"><div class="n6-bg-grid"></div><div class="n6-bg-beam"></div><canvas id="n6Fx"></canvas><div class="n6-bg-scan"></div><div class="n6-bg-vig"></div></div>' +
      '<main class="n6-view" id="n6View" role="main"></main>' +
      '<footer class="n6-foot"><div class="n6-hints" id="n6Hints"></div><div class="n6-foot-r">NOVA STRIKE · B67</div></footer>' +
      '<div class="n6-toast" id="n6Toast" role="status" aria-live="polite"></div>' +
      '<div class="n6-ob" id="n6Onboard" hidden></div>';
  }

  function hintHtml(items) {
    return items.map(function (it) { return '<span class="n6-hint"><kbd>' + it[0] + '</kbd>' + it[1] + '</span>'; }).join('');
  }
  function updateHints() {
    var h;
    if (ui.screen === 'main') {
      h = hintHtml([['↑↓', '选择'], ['Enter', '确认']]);
    } else if (ui.screen === 'modes') {
      if (!ui.mode) h = hintHtml([['点击', '展开模式配置'], ['1–5', '快速选择'], ['ESC', '返回主菜单']]);
      else if (ui.mode === 'survival') h = hintHtml([['1–8', '勾选武器'], ['点击', '调整配置'], ['ESC', '收起配置']]);
      else h = hintHtml([['←→', '切换选项'], ['1–5', '切换模式'], ['ESC', '收起配置']]);
    } else {
      h = hintHtml([['↑↓', '滚动 / 导航'], ['ESC', '返回主菜单']]);
    }
    if (hintsEl) hintsEl.innerHTML = h;
  }

  /* ------------------------------------------------------------------ */
  /*  第一步：主菜单                                                      */
  /* ------------------------------------------------------------------ */
  function navBtn(act, fkey, icon, cn, sub) {
    return '<button type="button" class="n6-nav-btn" data-act="' + act + '" data-fkey="' + fkey + '">' +
      '<span class="n6-nav-ic">' + svgIcon(icon) + '</span>' +
      '<span class="n6-nav-tx"><b>' + cn + '</b><small>' + esc(sub) + '</small></span>' +
      '<span class="n6-nav-arr">›</span>' +
    '</button>';
  }
  function renderMain() {
    return '<section class="n6-main" data-screen="main">' +
      '<div class="n6-hero">' +
        '<div class="n6-hero-tag"><i></i>科幻机甲 · 动作射击</div>' +
        '<h1 class="n6-wm" aria-label="NOVA STRIKE"><span class="n6-wm-a">NOVA</span><span class="n6-wm-b">STRIKE<i></i></span></h1>' +
        '<p class="n6-tagline">深入二十个扇区，独自突击或并肩作战，在无尽怪潮中活下去。</p>' +
        '<div class="n6-cta-wrap">' +
          '<button type="button" class="n6-cta" data-act="open-modes" data-fkey="cta-main" aria-label="开始游戏">' +
            '<span class="n6-cta-play">▶</span>' +
            '<span class="n6-cta-tx"><b>开始游戏</b><small>选择模式 · 立即出击</small></span>' +
            '<span class="n6-cta-arr">→</span>' +
          '</button>' +
        '</div>' +
        '<p class="n6-hero-hint">初次游玩推荐 <b>战役行动</b>：普通难度 + 自动锁定即可轻松上手</p>' +
      '</div>' +
      '<nav class="n6-nav" aria-label="主菜单功能">' +
        navBtn('open-outpost', 'nav-outpost', 'outpost', '军械库', '武器解锁 · 涂装 · 永久强化') +
        navBtn('open-records', 'nav-records', 'records', '战绩', '模式纪录 · 生涯数据 · 成就') +
        navBtn('open-controls', 'nav-controls', 'controls', '操作说明', '玩法操作指南 · 键位自定义') +
        navBtn('open-settings', 'nav-settings', 'settings', '设置', '音量 · 震屏 · 画面与按键') +
      '</nav>' +
    '</section>';
  }

  /* ------------------------------------------------------------------ */
  /*  第二步：模式选择 + 内联简易部署配置                                   */
  /* ------------------------------------------------------------------ */
  function modeCard(m) {
    var s = SHORT[m.id] || { desc: m.desc, tags: [] };
    var sel = ui.mode === m.id;
    var tags = s.tags.slice(0, 2).map(function (t) { return '<i>' + esc(t) + '</i>'; }).join('');
    return '<button type="button" class="n6-mcard n6-mcard--' + m.id + (sel ? ' is-sel' : '') + '" data-mode="' + m.id + '" data-fkey="mode:' + m.id + '" ' +
        'aria-pressed="' + (sel ? 'true' : 'false') + '" style="--acc:' + m.accent + ';--acc2:' + m.accent2 + '" aria-label="' + esc(m.cn + ' ' + m.en) + '">' +
      '<span class="n6-mcard-art" aria-hidden="true">' + artImg(m) + '<span class="n6-mcard-shade"></span></span>' +
      '<span class="n6-mcard-body">' +
        '<span class="n6-mcard-names"><b>' + esc(m.cn) + '</b><em>' + esc(m.en) + '</em></span>' +
        '<span class="n6-mcard-desc">' + esc(s.desc) + '</span>' +
        (tags ? '<span class="n6-mcard-tags">' + tags + '</span>' : '') +
      '</span>' +
      '<span class="n6-mcard-go"><span class="n6-go-txt">选择</span><b>›</b></span>' +
      '<span class="n6-mcard-check" aria-hidden="true">✓</span>' +
    '</button>';
  }
  function modeGroup(titleEn, titleCn, ids) {
    var cards = ids.map(function (id) { return modeCard(NSM.getMode(id)); }).join('');
    return '<div class="n6-mgroup">' +
      '<div class="n6-ghead"><h3>' + titleEn + '</h3><span>' + titleCn + '</span><i></i></div>' +
      '<div class="n6-mcards">' + cards + '</div>' +
    '</div>';
  }
  function renderModes() {
    var has = ui.mode ? '1' : '0';
    return '<section class="n6-modes" data-screen="modes">' +
      '<div class="n6-mhead">' +
        '<button type="button" class="n6-back" data-act="to-main" data-fkey="m-back">◀ 返回</button>' +
        '<div class="n6-mhead-t"><h2>选择模式</h2><p>点击模式卡片，展开简易部署配置</p></div>' +
        '<div class="n6-mhead-r" id="n6MHeadR">' + (ui.mode ? ('当前选择：<b>' + esc(NSM.getMode(ui.mode).cn) + '</b>') : '') + '</div>' +
      '</div>' +
      '<div class="n6-mbody" id="n6MBody" data-mhas="' + has + '">' +
        '<div class="n6-modes-col" id="n6ModesCol">' +
          modeGroup('SOLO OPERATIONS', '单人行动', ['campaign', 'survival', 'endless']) +
          modeGroup('MULTIPLAYER', '多人对战', ['versus', 'coop']) +
        '</div>' +
        '<div class="n6-scrim" data-act="deselect" aria-hidden="true"></div>' +
        '<aside class="n6-cfg-col" id="n6CfgCol" aria-label="模式部署配置">' +
          (ui.mode ? renderCfgPanel(NSM.getMode(ui.mode)) : '') +
        '</aside>' +
      '</div>' +
    '</section>';
  }

  /* ---------------- 配置项定义与渲染 ---------------- */
  var OPT = {
    difficulty: { label: '战役难度', hint: '仅作用于战役', seg: 'n6-seg--3', opts: [
      { v: 'normal', t: '普通', s: 'NORMAL', note: '普通：标准敌人数量与强度，推荐首次部署。' },
      { v: 'medium', t: '进阶', s: 'MEDIUM', note: '进阶：敌人数量与血量提升，得分权重更高。' },
      { v: 'extreme', t: '极限', s: 'EXTREME', note: '极限：敌人更多更硬、Boss 强化，适合熟练玩家。' }
    ] },
    ai: { label: 'AI 队友', hint: '', seg: 'n6-seg--3', opts: [
      { v: 'off', t: '关闭 AI', s: '独自作战', note: '单人出战，没有 AI 队友。' },
      { v: 'std', t: '标准搭档', s: 'AI STANDARD', note: 'AI 搭档按真实玩家数值作战（无额外增益），升级卡牌由你选择。' },
      { v: 'over', t: '强力搭档', s: 'AI OVERKILL', note: '高机动 AI 驾驶搭档，同样遵循真实玩家数值规则，不自动替你选卡。' }
    ] },
    aim: { label: '瞄准方式', hint: '', seg: '', opts: [
      { v: 'auto', t: '自动锁定', s: 'AUTO-LOCK', note: '自动瞄准最近敌人，专注走位与翻滚（触屏推荐）。' },
      { v: 'manual', t: '手动瞄准', s: 'MANUAL', note: '朝鼠标方向手动瞄准射击（触屏设备自动回退自动锁定）。' }
    ] },
    survDiff: { label: '生存难度', hint: '独立保存 · 不影响战役', seg: 'n6-seg--3', noNote: true, opts: [
      { v: 'normal', t: '普通', s: 'NORMAL', note: '' },
      { v: 'medium', t: '中等', s: 'MEDIUM', note: '' },
      { v: 'extreme', t: '极限', s: 'EXTREME', note: '' }
    ] },
    survAim: { label: '瞄准方式', hint: '独立保存 · 不影响战役', seg: '', noNote: true, opts: [
      { v: 'auto', t: '自动锁定', s: 'AUTO-LOCK', note: '' },
      { v: 'manual', t: '手动瞄准', s: 'MANUAL', note: '' }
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
      return '<button type="button" class="n6-opt' + (on ? ' is-on' : '') + '" role="radio" aria-checked="' + (on ? 'true' : 'false') + '" data-opt="' + group + ':' + o.v + '" data-fkey="opt:' + group + ':' + o.v + '">' +
        '<b>' + o.t + '</b><small>' + esc(o.s) + '</small></button>';
    }).join('');
    return '<div class="n6-grp" data-grp="' + group + '">' +
      '<div class="n6-grp-h"><span class="n6-grp-lbl">' + g.label + (g.hint ? '<small>' + g.hint + '</small>' : '') + '</span><span class="n6-grp-val" data-val="' + group + '">' + optLabel(group, cur) + '</span></div>' +
      '<div class="n6-seg ' + g.seg + '" role="radiogroup" aria-label="' + g.label + '" data-radiogrp>' + seg + '</div>' +
      (g.noNote ? '' : '<p class="n6-grp-note" data-note="' + group + '">' + optNote(group, cur) + '</p>') +
    '</div>';
  }

  function teamGroupHtml() {
    var cur = NSM.prefs.coopTeam;
    var items = [
      { v: 'local', t: '本地双人', en: 'LOCAL 2P', d: '两名玩家同屏配合' },
      { v: 'std', t: 'AI 标准搭档', en: 'AI STANDARD', d: '标准 AI 补位 · 稳健协同' },
      { v: 'over', t: 'AI 强力搭档', en: 'AI OVERKILL', d: '高机动 AI 补位 · 精准走位' }
    ];
    var html = items.map(function (o) {
      var on = o.v === cur;
      return '<button type="button" class="n6-team' + (on ? ' is-on' : '') + '" role="radio" aria-checked="' + (on ? 'true' : 'false') + '" data-opt="team:' + o.v + '" data-fkey="opt:team:' + o.v + '">' +
        '<b>' + o.t + '</b><em>' + o.en + '</em><small>' + o.d + '</small></button>';
    }).join('');
    return '<div class="n6-grp" data-grp="team">' +
      '<div class="n6-grp-h"><span class="n6-grp-lbl">作战编制<small>本地双人 / AI 补位</small></span><span class="n6-grp-val" data-val="team">' + optTeamLabel(cur) + '</span></div>' +
      '<div class="n6-teamgrid" role="radiogroup" aria-label="合作编制" data-radiogrp>' + html + '</div>' +
      '<p class="n6-grp-note" data-note="team">' + optTeamNote(cur) + '</p>' +
    '</div>';
  }
  function optTeamLabel(v) { return v === 'std' ? 'AI STANDARD' : v === 'over' ? 'AI OVERKILL' : '本地双人'; }
  function optTeamNote(v) {
    if (v === 'std') return 'AI STANDARD：标准 AI 搭档补位，与 P1 共享战场；升级卡牌始终由你手动选择。';
    if (v === 'over') return 'AI OVERKILL：驾驶更激进精准的 AI 搭档，但数值与真实 P2 完全一致（无作弊增益）。';
    return '本地双人：P1 使用单人键位（WASD / 鼠标等），P2 使用方向键 + ENTER + 右 SHIFT。';
  }

  /* 生存 8 选 3：三槽位 + 顺序 + 数量 + 图片卡片 */
  function loadoutSlotsHtml() {
    var lo = NSM.prefs.surv.loadout, html = '';
    for (var s = 0; s < 3; s++) {
      var w = lo[s];
      if (w) {
        var W = NSM.weapon(w), col = '#' + colHex(W.col);
        html += '<button type="button" class="n6-slot is-full" data-act="surv-remove" data-slot="' + s + '" data-fkey="slot:' + s + '" ' +
          'style="--wc:' + col + '" title="点击移出槽位 ' + (s + 1) + '：' + esc(W.n) + '" aria-label="槽位 ' + (s + 1) + ' ' + esc(W.n) + '，点击移除">' +
          '<span class="n6-slot-n">' + (s + 1) + '</span>' +
          '<span class="n6-slot-ic">' + iconSvgSafe('w_' + w, col) + '</span>' +
          '<span class="n6-slot-tx"><b>' + esc(W.n) + '</b><small>' + (s === 0 ? '开局手持 · 点击移出' : '点击移出') + '</small></span>' +
        '</button>';
      } else {
        html += '<div class="n6-slot" aria-label="槽位 ' + (s + 1) + ' 未选择"><span class="n6-slot-n">' + (s + 1) + '</span><span class="n6-slot-empty">待选择</span></div>';
      }
    }
    return html;
  }
  function iconSvgSafe(key, col) {
    try { if (typeof iconSvg === 'function') return iconSvg(key, col, 'rgba(0,0,0,0)', 44); } catch (e) {}
    return '';
  }
  function loadoutGridHtml() {
    var lo = NSM.prefs.surv.loadout;
    return NSM.WIDS.map(function (id) {
      var W = NSM.weapon(id), idx = lo.indexOf(id), col = '#' + colHex(W.col), on = idx >= 0;
      return '<button type="button" class="n6-wcard' + (on ? ' is-on' : '') + '" data-wid="' + id + '" data-fkey="w:' + id + '" aria-pressed="' + (on ? 'true' : 'false') + '" ' +
        'style="--wc:' + col + '" aria-label="' + esc(W.n + ' ' + NSM.weaponRole(id)) + '">' +
        '<span class="n6-wcard-ord">' + (on ? (idx + 1) : '') + '</span>' +
        '<span class="n6-wcard-ic">' + iconSvgSafe('w_' + id, col) + '</span>' +
        '<span class="n6-wcard-tx"><b>' + esc(W.n) + '</b><small>' + esc(NSM.weaponRole(id)) + '</small></span>' +
      '</button>';
    }).join('');
  }
  function survivalLoadoutHtml() {
    var n = NSM.prefs.surv.loadout.length;
    return '<div class="n6-grp" data-grp="loadout">' +
      '<div class="n6-lo-head">' +
        '<div class="n6-lo-title"><b>选择出战武器</b><small>按顺序放入 1→2→3，槽位 1 开局手持</small></div>' +
        '<div class="n6-lo-tools">' +
          '<button type="button" class="n6-mini" data-act="surv-random" data-fkey="load:random">随机</button>' +
          '<button type="button" class="n6-mini" data-act="surv-clear" data-fkey="load:clear">清空</button>' +
          '<span class="n6-lo-count' + (n === 3 ? ' is-ok' : '') + '" id="n6LoCount">已选 <b data-loadout-n>' + n + '</b> / 3</span>' +
        '</div>' +
      '</div>' +
      '<div class="n6-slots" id="n6Slots" aria-label="三个武器槽位">' + loadoutSlotsHtml() + '</div>' +
      '<div class="n6-wgrid" id="n6WGrid">' + loadoutGridHtml() + '</div>' +
    '</div>';
  }
  function survivalBestLineHtml() {
    var d = NSM.prefs.surv.diff;
    var r = NSM.recordFor('survival', d);
    var lbl = d === 'normal' ? '普通' : d === 'medium' ? '中等' : '极限';
    return '<span>独立生存最佳（' + lbl + '）</span><b>' + esc(r.has ? r.value : '暂无记录') + '</b>';
  }
  function survivalRulesHtml() {
    return '<ul>' +
      '<li>从 8 件武器中选择 3 件（不可重复），选择顺序对应槽位 1 / 2 / 3，第 1 槽武器为开局手持武器；局内按 Q 或数字键 1–3 切换。</li>' +
      '<li>在固定环形场地中生存，没有房间推进与传送门；怪潮会随存活时间不断加快、增多，敌人过密时会排队依次入场。</li>' +
      '<li>无升级卡牌与遗物成长，角色基础数值与战役单人一致；生命归零即挑战结束。</li>' +
      '<li>生存难度与瞄准方式独立保存；最佳存活时间按难度分别记录（普通 / 中等 / 极限互不覆盖）。</li>' +
    '</ul>';
  }

  function rulesDetailsHtml(m) {
    var inner = '';
    if (m.id === 'survival') {
      inner = survivalRulesHtml();
    } else {
      inner = '<p>' + esc(m.overview) + '</p><ul>' +
        (m.rules || []).map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>';
    }
    return '<details class="n6-details"><summary>查看详细玩法与规则说明</summary><div class="n6-rules-body">' + inner + '</div></details>';
  }

  function renderCfgPanel(m) {
    var id = m.id;
    var body = '', note = '';
    if (id === 'campaign') {
      body = optGroupHtml('difficulty') + optGroupHtml('ai') + optGroupHtml('aim');
    } else if (id === 'survival') {
      body = survivalLoadoutHtml() +
        '<div class="n6-surv-rec" id="n6SurvBest">' + survivalBestLineHtml() + '</div>' +
        optGroupHtml('survDiff') + optGroupHtml('survAim');
    } else if (id === 'endless') {
      note = '<div class="n6-note-bar">无尽模式按标准基准运行，<b>不继承战役难度</b></div>';
      body = optGroupHtml('ai') + optGroupHtml('aim');
    } else if (id === 'versus') {
      note = '<div class="n6-note-bar">双方 <b>16 点生命 · 完全对称数值</b>，一局定胜负</div>';
      body = '<div class="n6-vs-grid">' +
        '<div class="n6-vs-card"><h4>玩家 1（左半键盘）</h4><p><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动 · <kbd>SPACE</kbd> 开火<br><kbd>L-SHIFT</kbd> 翻滚 · <kbd>Q</kbd> 换枪</p></div>' +
        '<div class="n6-vs-card n6-vs-card--p2"><h4>玩家 2（方向键区）</h4><p><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> 移动 · <kbd>ENTER</kbd> 开火<br><kbd>R-SHIFT</kbd> 翻滚 · <kbd>,</kbd> <kbd>.</kbd> / <kbd>M</kbd> 换枪</p></div>' +
      '</div>';
    } else if (id === 'coop') {
      note = '<div class="n6-note-bar">合作模式按标准基准运行，<b>不继承战役难度</b>；P2 数值真实对称</div>';
      body = teamGroupHtml() + optGroupHtml('aim') +
        '<div class="n6-note-bar" id="n6CoopCtl" style="margin-top:-6px">本地双人：P1 用 WASD / 鼠标，P2 用方向键 + ENTER</div>';
    }
    var go = DEPLOY_LABEL[id] || ['开始游戏', ''];
    return '<div class="n6-cfg n6-cfg--' + id + '" style="--acc:' + m.accent + ';--acc2:' + m.accent2 + '" data-cfg-mode="' + id + '">' +
      '<div class="n6-cfg-top">' +
        '<div class="n6-cfg-handle" aria-hidden="true"></div>' +
        '<div class="n6-cfg-hrow">' +
          '<div class="n6-cfg-title"><b>' + esc(m.cn) + '</b><span>' + esc(m.en) + '</span></div>' +
          '<button type="button" class="n6-cfg-close" data-act="deselect" data-fkey="cfg-close">收起</button>' +
        '</div>' +
        '<p class="n6-cfg-sub">' + esc((SHORT[id] || {}).desc || '') + '</p>' +
      '</div>' +
      '<div class="n6-cfg-body" id="n6CfgBody">' + note + body + rulesDetailsHtml(m) + '</div>' +
      '<div class="n6-cfg-foot">' +
        '<div class="n6-cfg-sum" id="n6CfgSum"></div>' +
        '<button type="button" class="n6-go" data-act="deploy" data-fkey="deploy-go" id="n6DeployBtn">' +
          '<span><b>' + go[0] + '</b><small>' + go[1] + '</small></span>' +
        '</button>' +
      '</div>' +
    '</div>';
  }

  /* 原地同步配置 UI（不重建面板 → 焦点、滚动位置、折叠面板 open 状态全部保留） */
  function syncCfgUI() {
    var col = byId('n6CfgCol');
    if (!col || ui.screen !== 'modes' || !ui.mode) return;
    var id = ui.mode;

    /* radiogroups */
    ['difficulty', 'ai', 'aim', 'team', 'survDiff', 'survAim'].forEach(function (grp) {
      var wrap = col.querySelector('[data-grp="' + grp + '"]'); if (!wrap) return;
      var cur = optValue(grp);
      qsa('[data-opt]', wrap).forEach(function (b) {
        var on = b.getAttribute('data-opt') === (grp + ':' + cur);
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      var valEl = wrap.querySelector('[data-val="' + grp + '"]');
      if (valEl) valEl.textContent = grp === 'team' ? optTeamLabel(cur) : optLabel(grp, cur);
      var noteEl = wrap.querySelector('[data-note="' + grp + '"]');
      if (noteEl) noteEl.textContent = grp === 'team' ? optTeamNote(cur) : optNote(grp, cur);
    });

    if (id === 'coop') {
      var ctl = byId('n6CoopCtl');
      if (ctl) {
        var t = NSM.prefs.coopTeam;
        ctl.innerHTML = t === 'local'
          ? '本地双人：P1 用 <b>WASD / 鼠标</b>，P2 用 <b>方向键 + ENTER</b>'
          : (t === 'std' ? 'AI 搭档：<b>AI STANDARD</b> 已就位，按单人键位操作即可' : 'AI 搭档：<b>AI OVERKILL</b> 已就位，按单人键位操作即可');
      }
    }

    if (id === 'survival') {
      var lo = NSM.prefs.surv.loadout, n = lo.length;
      var slots = byId('n6Slots');
      if (slots) slots.innerHTML = loadoutSlotsHtml();
      qsa('.n6-wcard', col).forEach(function (b) {
        var wid = b.getAttribute('data-wid'), idx = lo.indexOf(wid), on = idx >= 0;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        var ord = b.querySelector('.n6-wcard-ord');
        if (ord) ord.textContent = on ? String(idx + 1) : '';
      });
      var cntWrap = byId('n6LoCount');
      if (cntWrap) cntWrap.classList.toggle('is-ok', n === 3);
      var cntN = col.querySelector('[data-loadout-n]');
      if (cntN) cntN.textContent = String(n);
      var srb = byId('n6SurvBest');
      if (srb) srb.innerHTML = survivalBestLineHtml();
      var btnS = byId('n6DeployBtn');
      if (btnS) {
        var ok = n === 3;
        btnS.disabled = !ok;
        btnS.classList.toggle('is-disabled', !ok);
        btnS.innerHTML = ok
          ? '<span><b>开始生存挑战</b><small>携带 3 件自选武器出击</small></span>'
          : '<span><b>还需选择 ' + (3 - n) + ' 件武器</b><small>当前已选 ' + n + ' / 3，选满后可部署</small></span>';
      }
      var sumS = byId('n6CfgSum');
      if (sumS) sumS.innerHTML = '槽位：<b>' + (lo.length ? lo.map(function (w) { return NSM.weapon(w).n.split(' ')[0]; }).join(' / ') : '空') + '</b> · 难度 <b>' + optLabel('survDiff', NSM.prefs.surv.diff) + '</b>';
      return;
    }

    var btn = byId('n6DeployBtn');
    if (btn) { btn.disabled = false; btn.classList.remove('is-disabled'); }
    var sum = byId('n6CfgSum');
    if (sum) {
      if (id === 'campaign') sum.innerHTML = '难度 <b>' + optLabel('difficulty', optValue('difficulty')) + '</b> · AI <b>' + optLabel('ai', optValue('ai')) + '</b>';
      else if (id === 'endless') sum.innerHTML = '标准基准 · AI <b>' + optLabel('ai', optValue('ai')) + '</b>';
      else if (id === 'coop') sum.innerHTML = '编制 <b>' + optTeamLabel(optValue('team')) + '</b>';
      else sum.innerHTML = '本地 1V1 · <b>对称公平对决</b>';
    }
  }

  function selectMode(id) {
    if (!ui.visible || ui.screen !== 'modes') return;
    var m = NSM.getMode(id); if (!m) return;
    ui.mode = id;
    if (ui.clearTimer) { clearTimeout(ui.clearTimer); ui.clearTimer = 0; }
    var mb = byId('n6MBody'); if (mb) mb.setAttribute('data-mhas', '1');
    qsa('.n6-mcard', root).forEach(function (c) {
      var on = c.getAttribute('data-mode') === id;
      c.classList.toggle('is-sel', on);
      c.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var col = byId('n6CfgCol');
    if (col) {
      try { col.inert = false; } catch (e) {}
      col.innerHTML = renderCfgPanel(m);
    }
    var hr = byId('n6MHeadR'); if (hr) hr.innerHTML = '当前选择：<b>' + esc(m.cn) + '</b>';
    syncCfgUI();
    updateHints();
    sfx('ui');
  }
  function deselectMode() {
    if (!ui.mode) return;
    ui.mode = null;
    var mb = byId('n6MBody'); if (mb) mb.setAttribute('data-mhas', '0');
    qsa('.n6-mcard', root).forEach(function (c) {
      c.classList.remove('is-sel');
      c.setAttribute('aria-pressed', 'false');
    });
    var col = byId('n6CfgCol');
    if (col) {
      try { col.inert = true; } catch (e) {}
      /* 延迟清空以保留移动端抽屉滑出过渡内容，避免空盒子滑落 */
      if (ui.clearTimer) clearTimeout(ui.clearTimer);
      ui.clearTimer = setTimeout(function () {
        ui.clearTimer = 0;
        if (!ui.mode && col) col.innerHTML = '';
      }, 300);
    }
    var hr = byId('n6MHeadR'); if (hr) hr.innerHTML = '';
    updateHints();
  }

  /* ------------------------------------------------------------------ */
  /*  战绩（承接所有从主菜单移出的统计）                                    */
  /* ------------------------------------------------------------------ */
  function statCard(label, value, sub, cls) {
    return '<div class="n6-stat' + (cls ? ' ' + cls : '') + '"><span class="n6-stat-k">' + esc(label) + '</span><b class="n6-stat-v">' + value + '</b><small>' + esc(sub) + '</small></div>';
  }
  function renderRecords() {
    var c = NSM.career(), bests = NSM.survivalBests(), extra = NSM.extra();
    var achs = NSM.achievements();
    var modeRows = NSM.MODES.map(function (m) {
      var r = NSM.recordFor(m.id);
      return '<div class="n6-recrow" style="--acc:' + m.accent + '">' +
        '<span class="n6-recdot"></span><span class="n6-recname"><b>' + esc(m.cn) + '</b><em>' + esc(m.en) + '</em></span>' +
        '<span class="n6-recval' + (r.has ? '' : ' is-empty') + '">' + esc(r.value) + '</span><span class="n6-recsub">' + esc(r.sub) + '</span></div>';
    }).join('');
    var surv = NSM.DIFFS.map(function (d) {
      var b = bests[d];
      var dn = d === 'normal' ? '普通 NORMAL' : d === 'medium' ? '中等 MEDIUM' : '极限 EXTREME';
      return '<div class="n6-survcol' + (b ? ' has' : '') + '"><span class="n6-surv-d">' + dn + '</span><b>' + (b ? esc(NSM.fmtTime(b.t)) : '—') + '</b>' +
        '<small>' + (b ? ('击杀 ' + b.kills + ' · 峰值在场 ' + b.peakAlive) : '尚无存活记录') + '</small>' +
        '<span class="n6-surv-lo">' + (b && b.loadout ? esc(b.loadout.map(function (w) { return NSM.weapon(w).n; }).join(' / ')) : '完成挑战后记录出战组合') + '</span></div>';
    }).join('');
    var achHtml = achs.map(function (a) {
      return '<div class="n6-ach' + (a.got ? ' is-got' : '') + '"><span class="n6-ach-ic">' + (a.got ? '★' : '☆') + '</span><span class="n6-ach-tx"><b>' + esc(a.n) + '</b><small>' + esc(a.d) + '</small></span></div>';
    }).join('');
    return '<section class="n6-sub n6-records" data-screen="records">' +
      '<div class="n6-mhead">' +
        '<button type="button" class="n6-back" data-act="to-main" data-fkey="back">◀ 返回</button>' +
        '<div class="n6-mhead-t"><h2>战绩与成就</h2><p>所有数据均读取自本地真实存档</p></div>' +
      '</div>' +
      '<div class="n6-scroll" tabindex="-1">' +
        '<div class="n6-sec"><h3 class="n6-sec-h">生涯统计<span></span></h3><div class="n6-statgrid">' +
          statCard('战役最佳扇区', c.bestRoom > 0 ? (c.bestRoom + ' <small>/ 20</small>') : '—', '主线最高推进') +
          statCard('战役最高分', c.bestScore > 0 ? esc(NSM.fmtNum(c.bestScore)) : '—', '单局最高得分') +
          statCard('无尽最佳扇区', c.endlessBest > 0 ? String(c.endlessBest) : '—', '无尽推进纪录') +
          statCard('信用点', '◈ ' + esc(NSM.fmtNum(c.coins)), '军械库可用货币', 'is-gold') +
          statCard('积分', esc(NSM.fmtNum(c.points)), '可用积分点数') +
          statCard('累计出战', String(c.runs), '已结算对局数') +
          statCard('已解锁武器', c.unlocked + ' <small>/ 8</small>', '军械库武器图鉴') +
          statCard('生存最佳存活', NSM.survivalBestAny() ? esc(NSM.fmtTime(NSM.survivalBestAny().t)) : '—', '全难度最高纪录') +
        '</div></div>' +
        '<div class="n6-sec"><h3 class="n6-sec-h">五种模式纪录<span></span></h3><div class="n6-reclist">' + modeRows + '</div></div>' +
        '<div class="n6-sec"><h3 class="n6-sec-h">生存挑战 · 分难度最佳<span></span></h3><div class="n6-survtable">' + surv + '</div></div>' +
        '<div class="n6-sec"><h3 class="n6-sec-h">本地对战与合作<span></span></h3><div class="n6-statgrid n6-statgrid--3">' +
          statCard('玩家 1 胜场', String(extra.pvp.p1), '本地 1V1') +
          statCard('玩家 2 胜场', String(extra.pvp.p2), '本地 1V1') +
          statCard('本地合作最佳', extra.coop.runs > 0 ? String(extra.coop.bestRoom) : '—', '本地双人已打 ' + extra.coop.runs + ' 局 · 最佳扇区') +
        '</div></div>' +
        '<div class="n6-sec"><h3 class="n6-sec-h">成就（' + c.achGot + ' / ' + c.achTotal + '）<span></span></h3><div class="n6-achgrid">' + achHtml + '</div></div>' +
      '</div>' +
    '</section>';
  }

  /* ------------------------------------------------------------------ */
  /*  操作说明（实时映射 + 自定义入口）                                     */
  /* ------------------------------------------------------------------ */
  function renderControls() {
    var groups = [];
    try {
      if (typeof B66Input !== 'undefined' && B66Input.ACT && B66Input.mapping) {
        var titles = ['玩家 1 / 共用按键', '玩家 2（合作 / 对战）', '系统与功能', '武器槽位快捷键'];
        var map = B66Input.mapping, ACT = B66Input.ACT;
        for (var gi = 0; gi < titles.length; gi++) {
          var rows = '';
          for (var i = 0; i < ACT.length; i++) {
            var a = ACT[i]; if (a.g !== gi) continue;
            var m = map[a.id] || [];
            rows += '<div class="n6-keyrow"><span class="nm">' + esc(a.n) + '</span><span class="ks"><kbd>' + esc(B66Input.label(m[0])) + '</kbd>' + (m[1] ? '<kbd>' + esc(B66Input.label(m[1])) + '</kbd>' : '') + '</span></div>';
          }
          if (rows) groups.push('<div class="n6-keygrp"><h3>' + titles[gi] + '</h3><div class="n6-keyrows">' + rows + '</div></div>');
        }
      }
    } catch (e) { groups = []; }
    if (!groups.length) {
      groups.push('<div class="n6-keygrp"><h3>基础按键</h3><div class="n6-keyrows">' +
        '<div class="n6-keyrow"><span class="nm">移动</span><span class="ks"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span></div>' +
        '<div class="n6-keyrow"><span class="nm">开火</span><span class="ks"><kbd>SPACE</kbd><kbd>J</kbd></span></div>' +
        '<div class="n6-keyrow"><span class="nm">翻滚</span><span class="ks"><kbd>L-SHIFT</kbd></span></div>' +
        '<div class="n6-keyrow"><span class="nm">暂停</span><span class="ks"><kbd>ESC</kbd></span></div>' +
      '</div></div>');
    }
    return '<section class="n6-sub n6-controls" data-screen="controls">' +
      '<div class="n6-mhead">' +
        '<button type="button" class="n6-back" data-act="to-main" data-fkey="back">◀ 返回</button>' +
        '<div class="n6-mhead-t"><h2>操作说明</h2><p>以下为当前生效的自定义按键映射</p></div>' +
      '</div>' +
      '<div class="n6-scroll" tabindex="-1">' +
        '<div class="n6-ctl-tips">' +
          '<div class="n6-ctl-tip"><span>单人 / 玩家 1</span><p><kbd>WASD</kbd> 移动 · <kbd>SPACE</kbd> 开火 · <kbd>左 SHIFT</kbd> 翻滚 · <kbd>Q</kbd> 换枪 · <kbd>E</kbd> 进传送门 · <kbd>ESC</kbd> 暂停</p></div>' +
          '<div class="n6-ctl-tip"><span>玩家 2（本地双人 / 对战）</span><p><kbd>↑↓←→</kbd> 移动 · <kbd>ENTER</kbd> 开火 · <kbd>右 SHIFT</kbd> 翻滚 · <kbd>,</kbd> <kbd>.</kbd> 换枪</p></div>' +
          '<div class="n6-ctl-tip"><span>手机 / 平板触屏</span><p>屏幕左下方向键移动，右下 ROLL 键翻滚；触屏自动开火并锁定最近敌人。</p></div>' +
        '</div>' +
        '<div class="n6-ctl-topbar"><p>需要修改键位？点击右侧按钮打开完整按键自定义（修改自动保存）。</p><button type="button" class="n6-ctl-custom" data-act="open-settings" data-fkey="ctl-custom">' + svgIcon('key') + ' 自定义按键</button></div>' +
        '<div class="n6-keygrid">' + groups.join('') + '</div>' +
      '</div>' +
    '</section>';
  }

  /* ------------------------------------------------------------------ */
  /*  新手引导（首次显示、可跳过、不反复弹、不改难度）                       */
  /* ------------------------------------------------------------------ */
  function renderOnboardingHtml() {
    return '<div class="n6-ob-card" role="dialog" aria-modal="true" aria-labelledby="n6ObTitle">' +
      '<div class="n6-ob-tag">新手引导 · 首次进入提示</div>' +
      '<h2 id="n6ObTitle">三步开始你的第一场战斗</h2>' +
      '<div class="n6-ob-steps">' +
        '<div class="n6-ob-step"><span class="n6-ob-num">1</span><div class="n6-ob-tx"><b>点击「开始游戏」选择模式</b><p>进入模式选择页，上方是单人行动（战役 / 生存 / 无尽），下方是多人对战（本地 1V1 / 合作）。</p></div></div>' +
        '<div class="n6-ob-step"><span class="n6-ob-num">2</span><div class="n6-ob-tx"><b>点模式卡片，直接配置并出击</b><p>配置会在当前页右侧（手机在下方抽屉）展开，选好点「开始」按钮就能进游戏，不需要翻复杂说明。</p></div></div>' +
        '<div class="n6-ob-step is-rec"><span class="n6-ob-num">★</span><div class="n6-ob-tx"><b>第一次玩？推荐「战役行动」</b><p>普通难度 + 自动锁定最容易上手。这只是建议——你可以选择任意模式，系统不会替你改动难度。</p></div></div>' +
      '</div>' +
      '<p class="n6-ob-note">此提示仅首次打开显示，不会反复弹出。</p>' +
      '<div class="n6-ob-btns">' +
        '<button type="button" class="n6-ob-skip" data-act="ob-skip" data-fkey="ob-skip">跳过</button>' +
        '<button type="button" class="n6-ob-go" data-act="ob-go" data-fkey="ob-go">开始选择模式</button>' +
      '</div>' +
    '</div>';
  }
  function openOnboarding() {
    if (!obEl) return;
    ui.onboarding = true;
    obEl.innerHTML = renderOnboardingHtml();
    obEl.hidden = false;
    setTimeout(function () { if (ui.onboarding) setFocusKey('ob-go'); }, 30);
  }
  function closeOnboarding(goModes) {
    if (!ui.onboarding) return;
    markOnboarded();
    ui.onboarding = false;
    if (obEl) { obEl.hidden = true; obEl.innerHTML = ''; }
    if (goModes) {
      ui.screen = 'modes'; ui.mode = null;
      renderScreen();
      focusEl('[data-mode="campaign"]');
    } else {
      focusEl('[data-fkey="cta-main"]');
    }
  }

  /* ------------------------------------------------------------------ */
  /*  屏幕切换 / 导航 / 启动                                              */
  /* ------------------------------------------------------------------ */
  function renderScreen(opts) {
    opts = opts || {};
    if (!view) return;
    var html = '';
    if (ui.screen === 'modes') html = renderModes();
    else if (ui.screen === 'records') html = renderRecords();
    else if (ui.screen === 'controls') html = renderControls();
    else html = renderMain();
    view.innerHTML = html;
    root.setAttribute('data-screen', ui.screen);
    var sec = view.firstElementChild;
    if (sec && !ui.reduced) { sec.classList.remove('is-enter'); void sec.offsetWidth; sec.classList.add('is-enter'); }
    updateHints();
    if (ui.screen === 'modes') syncCfgUI();
    if (opts.focus) focusEl('[data-fkey="' + opts.focus + '"]');
  }
  function go(screen, modeId, focusKey) {
    if (!ui.visible) return;
    if (screen === 'deploy') screen = 'modes'; /* legacy test hook compatibility */
    ui.screen = screen;
    ui.mode = (screen === 'modes' && modeId && NSM.getMode(modeId)) ? modeId : null;
    renderScreen({ focus: focusKey || (ui.kb ? (screen === 'main' ? 'cta-main' : (ui.mode ? 'deploy-go' : 'mode:campaign')) : null) });
  }
  function goBack() {
    if (ui.busy || !ui.visible) return;
    if (ui.onboarding) { closeOnboarding(false); return; }
    if (ui.screen === 'modes') {
      if (ui.mode) deselectMode();
      else go('main', null, ui.kb ? 'cta-main' : null);
    } else if (ui.screen !== 'main') {
      go('main', null, ui.lastMainFocus || (ui.kb ? 'cta-main' : null));
    }
    sfx('uiBack');
  }
  function openSettingsFromMenu() {
    try { if (typeof initAudio === 'function') initAudio(); } catch (e) {}
    try { if (typeof openSettings === 'function') openSettings(); } catch (e) {}
  }
  function openOutpost() {
    /* 记录当前浏览位置，军械库返回后原样恢复（配置本就在 NSM.prefs 中不丢失） */
    ui.resumeScreen = ui.screen;
    ui.resumeMode = ui.mode;
    try { if (typeof initAudio === 'function') initAudio(); } catch (e) {}
    try { if (typeof showShop === 'function') showShop(); else toast('军械库暂不可用'); } catch (e) { toast('军械库打开失败'); }
  }

  function doDeploy() {
    if (ui.busy || !ui.visible || ui.screen !== 'modes' || !ui.mode) return;
    var modeId = ui.mode, m = NSM.getMode(modeId);
    if (!m) return;
    if (modeId === 'survival' && NSM.prefs.surv.loadout.length !== 3) {
      flashTip('需要选满 3 件武器才能部署（当前 ' + NSM.prefs.surv.loadout.length + '/3）', true);
      return;
    }
    ui.busy = true; ui.launching = true;
    try { if (typeof initAudio === 'function') initAudio(); } catch (e) {}
    sfx('ui');
    var fade = byId('fade');
    if (fade) { fade.style.transition = 'opacity .18s ease'; fade.style.pointerEvents = 'none'; fade.style.opacity = '1'; }
    var wait = ui.reduced ? 20 : 170;
    setTimeout(function () {
      var res = NSM.startMode(modeId);
      if (!res || !res.ok) {
        ui.busy = false; ui.launching = false;
        if (fade) fade.style.opacity = '0';
        toast('启动失败：' + ((res && res.error) || '未知错误'));
        syncVisibility();
        return;
      }
      try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
      if (modeId === 'versus') {
        /* 原版遗留标签修复：hudTag 只在 AI tick 里执行，AI 关闭后旧 'AI · STD' 标签不会刷新。
           仅当确认 P2 非 AI 操控时把标签复位为 P2（不改任何战斗逻辑/数值）。 */
        var resetP2Tag = function () {
          try {
            if (typeof b67AiControlsP2 === 'function' && !b67AiControlsP2()) {
              var pt = byId('p2tag'); if (pt && pt.textContent !== 'P2') pt.textContent = 'P2';
              var ph = byId('p2hud'); if (ph) { ph.classList.remove('b67ai'); ph.classList.remove('b67over'); }
            }
          } catch (e) {}
        };
        resetP2Tag();
        setTimeout(resetP2Tag, 160);
      }
      setTimeout(function () {
        if (fade) fade.style.opacity = '0';
        ui.busy = false;
        syncVisibility();
      }, 60);
    }, wait);
  }

  /* ---------------- 选项与武器变更 ---------------- */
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
    syncCfgUI();
    sfx('ui');
  }
  function toggleWeaponUI(id) {
    var r = NSM.toggleSurvWeapon(id);
    syncCfgUI();
    if (r && r.msg) flashTip(r.msg, !r.ok);
    sfx('ui');
  }

  function flashTip(msg, warn) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.toggle('is-warn', !!warn);
    toastEl.classList.add('is-on');
    if (toastT) clearTimeout(toastT);
    toastT = setTimeout(function () { if (toastEl) toastEl.classList.remove('is-on'); }, 2100);
  }
  function toast(msg) { flashTip(msg, false); }

  /* ---------------- 动作分发（事件委托） ---------------- */
  function handleAct(act, el) {
    switch (act) {
      case 'open-modes': ui.lastMainFocus = 'cta-main'; go('modes', null, ui.kb ? 'mode:campaign' : null); break;
      case 'open-records': ui.lastMainFocus = 'nav-records'; go('records', null, ui.kb ? 'back' : null); break;
      case 'open-controls': ui.lastMainFocus = 'nav-controls'; go('controls', null, ui.kb ? 'back' : null); break;
      case 'open-outpost': openOutpost(); break;
      case 'open-settings': openSettingsFromMenu(); break;
      case 'to-main':
        if (ui.mode) {
          if (ui.clearTimer) { clearTimeout(ui.clearTimer); ui.clearTimer = 0; }
        }
        ui.mode = null;
        go('main', null, ui.kb ? 'cta-main' : null);
        sfx('uiBack');
        break;
      case 'deselect': deselectMode(); break;
      case 'deploy': doDeploy(); break;
      case 'surv-random': NSM.randomSurvLoadout(); syncCfgUI(); flashTip('已随机抽取 3 件武器'); break;
      case 'surv-clear': NSM.clearSurvLoadout(); syncCfgUI(); flashTip('已清空槽位，请重新挑选 3 件武器', true); break;
      case 'surv-remove': {
        var s = +el.getAttribute('data-slot');
        var lo = NSM.prefs.surv.loadout;
        var w = lo[s];
        if (w) {
          lo.splice(s, 1);
          NSM.saveSurvPrefs(); /* 未满 3 件时不会覆盖已存最佳三件套 */
          syncCfgUI();
          flashTip('已移出 ' + NSM.weapon(w).n);
          if (ui.kb) setFocusKey('w:' + w);
        }
        break;
      }
      case 'ob-skip': closeOnboarding(false); break;
      case 'ob-go': closeOnboarding(true); break;
      default: break;
    }
  }

  function onRootClick(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-act],[data-mode],[data-opt],[data-wid]') : null;
    if (!t || !root.contains(t) || t.disabled) return;
    if (ui.onboarding) {
      /* 引导打开时只允许点击引导内部按钮 */
      if (obEl && !obEl.contains(t)) return;
    }
    if (t.hasAttribute('data-act')) { handleAct(t.getAttribute('data-act'), t); return; }
    if (t.hasAttribute('data-mode')) { selectMode(t.getAttribute('data-mode')); return; }
    if (t.hasAttribute('data-opt')) { applyOption(t.getAttribute('data-opt')); return; }
    if (t.hasAttribute('data-wid')) { toggleWeaponUI(t.getAttribute('data-wid')); return; }
  }

  /* ------------------------------------------------------------------ */
  /*  键盘导航（原生设置打开时完全让路；菜单内隔离游戏按键）                 */
  /* ------------------------------------------------------------------ */
  function settingsOpenNow() {
    try { if (typeof settingsOpen === 'function') return settingsOpen(); } catch (e) {}
    var s = byId('settings'); return !!(s && s.classList.contains('on'));
  }
  function focusableInView() {
    return qsa('button:not([disabled]), summary', view).filter(isVis);
  }
  function spatialMove(code) {
    var list = focusableInView(); if (!list.length) return;
    var cur = document.activeElement;
    if (!inRoot(cur) || !isVis(cur)) { focusEl(list[0]); return; }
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
      var score = primary + other * 2.6;
      if (score < bs) { bs = score; best = el; }
    }
    if (best) {
      try { best.focus({ preventScroll: true }); } catch (e) { try { best.focus(); } catch (e2) {} }
      try { best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e3) {}
    }
  }
  function trapTab(container, e) {
    var list = qsa('button:not([disabled])', container).filter(isVis);
    if (!list.length) return;
    var first = list[0], last = list[list.length - 1], cur = document.activeElement;
    e.preventDefault();
    if (list.indexOf(cur) < 0) { focusEl(e.shiftKey ? last : first); return; }
    var idx = list.indexOf(cur);
    var next = e.shiftKey ? (idx - 1 + list.length) % list.length : (idx + 1) % list.length;
    focusEl(list[next]);
  }
  function onKeyDown(e) {
    if (!ui.visible) return;
    if (settingsOpenNow()) return;
    if (e.defaultPrevented) return;
    var code = e.code || '';

    if (ui.onboarding) {
      if (code === 'Escape') { e.preventDefault(); e.stopPropagation(); closeOnboarding(false); return; }
      if (code === 'Tab') { trapTab(obEl, e); return; }
      if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
        var f = document.activeElement;
        e.preventDefault(); e.stopPropagation();
        if (f && f.tagName === 'BUTTON' && obEl && obEl.contains(f) && !e.repeat) { try { f.click(); } catch (er) {} }
        else if (!e.repeat) closeOnboarding(true);
        return;
      }
      if (!e.metaKey && !e.ctrlKey && code !== 'F5' && code !== 'F11' && code !== 'F12') e.stopPropagation();
      return;
    }

    var handled = false;
    if (code === 'Escape') {
      handled = true; e.preventDefault(); e.stopPropagation();
      goBack();
    } else if (code === 'Tab') {
      trapTab(view, e);
      return;
    } else if (ui.screen === 'modes' && ui.mode === 'survival' && /^Digit[1-8]$/.test(code) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      var wi = +code.slice(5) - 1;
      if (wi >= 0 && wi < 8) { handled = true; e.preventDefault(); e.stopPropagation(); toggleWeaponUI(NSM.WIDS[wi]); }
    } else if (ui.screen === 'modes' && /^Digit[1-5]$/.test(code) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      /* 1–5 切换模式；生存模式打开时 1–8 优先用于选武器（见上分支），其它模式 1–5 可直接换模式 */
      var mi = +code.slice(5) - 1;
      if (mi >= 0 && mi < 5) { handled = true; e.preventDefault(); e.stopPropagation(); selectMode(NSM.MODES[mi].id); }
    } else if (ui.screen === 'modes' && (code === 'ArrowLeft' || code === 'ArrowRight') && e.target && e.target.closest && e.target.closest('[data-radiogrp]')) {
      var grpEl = e.target.closest('[data-radiogrp]');
      var opts = Array.prototype.slice.call(grpEl.querySelectorAll('[data-opt]'));
      var curI = opts.indexOf(e.target.closest('[data-opt]'));
      if (curI < 0) curI = 0;
      if (opts.length) {
        var nI = (curI + (code === 'ArrowRight' ? 1 : -1) + opts.length) % opts.length;
        handled = true; e.preventDefault(); e.stopPropagation();
        try { opts[nI].click(); opts[nI].focus({ preventScroll: true }); } catch (er) {}
      }
    } else if (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight') {
      handled = true; e.preventDefault(); e.stopPropagation(); spatialMove(code);
    } else if (code === 'Home' || code === 'End') {
      var sc = view.querySelector('.n6-scroll, .n6-mbody');
      if (sc) { handled = true; e.preventDefault(); e.stopPropagation(); sc.scrollTop = code === 'Home' ? 0 : sc.scrollHeight; }
    } else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      var af = document.activeElement;
      if (af && af.tagName === 'SUMMARY' && inRoot(af)) {
        /* 原生 summary 由浏览器自己处理 Enter/Space 开合，避免双触发 */
        return;
      }
      if (af && af.tagName === 'BUTTON' && inRoot(af) && !af.disabled && isVis(af)) {
        handled = true; e.preventDefault(); e.stopPropagation();
        if (!e.repeat) { try { af.click(); } catch (er) {} }
      } else {
        e.stopPropagation(); return;
      }
    } else {
      if (code !== 'F3' && code !== 'F5' && code !== 'F11' && code !== 'F12' && !e.metaKey && !e.ctrlKey) e.stopPropagation();
    }
    if (handled) return;
  }
  function onKeyUp(e) {
    if (!ui.visible || settingsOpenNow()) return;
    e.stopPropagation();
  }

  /* ------------------------------------------------------------------ */
  /*  轻量环境粒子画布（仅菜单可见且非减少动态时运行）                       */
  /* ------------------------------------------------------------------ */
  function fxResize() {
    if (!fx.cv) return;
    var r = fx.cv.getBoundingClientRect();
    var dpr = Math.min(1.5, window.devicePixelRatio || 1);
    fx.w = Math.max(1, Math.round(r.width * dpr)); fx.h = Math.max(1, Math.round(r.height * dpr));
    fx.cv.width = fx.w; fx.cv.height = fx.h;
  }
  function fxInit() {
    fx.cv = byId('n6Fx'); if (!fx.cv) return;
    fx.ctx = fx.cv.getContext('2d');
    fx.dots = [];
    for (var i = 0; i < 28; i++) {
      fx.dots.push({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.5, s: 0.006 + Math.random() * 0.014, d: (Math.random() - 0.5) * 0.01, a: 0.10 + Math.random() * 0.24 });
    }
    fxResize();
  }
  function fxLoop(ts) {
    if (!fx.ctx || !ui.visible || ui.reduced) { fx.raf = 0; return; }
    var w = fx.w, h = fx.h, ctx = fx.ctx, now = ts || 0, dt = Math.min(50, now - (fx.t || now));
    fx.t = now; ctx.clearRect(0, 0, w, h);
    for (var i = 0; i < fx.dots.length; i++) {
      var p = fx.dots[i];
      p.y -= p.s * dt * 0.06; p.x += p.d * dt * 0.06;
      if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
      ctx.beginPath();
      ctx.fillStyle = 'rgba(150,215,255,' + (p.a * (0.7 + 0.3 * Math.sin(now * 0.0011 + i))).toFixed(3) + ')';
      ctx.arc(p.x * w, p.y * h, p.r * (w / 1440 + 0.35), 0, 6.2832);
      ctx.fill();
    }
    fx.raf = requestAnimationFrame(fxLoop);
  }
  function fxStart() { if (!ui.reduced && fx.ctx && !fx.raf) { fx.t = 0; fx.raf = requestAnimationFrame(fxLoop); } }
  function fxStop() { if (fx.raf) { cancelAnimationFrame(fx.raf); fx.raf = 0; } if (fx.ctx) fx.ctx.clearRect(0, 0, fx.w, fx.h); }

  /* ------------------------------------------------------------------ */
  /*  与原生 #menu / state 的显隐桥接                                     */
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

    var nextScreen = 'main', nextMode = null;
    if (pend === 'survival-deploy') {
      nextScreen = 'modes'; nextMode = 'survival';
    } else if (ui.resumeScreen) {
      nextScreen = ui.resumeScreen;
      nextMode = (ui.resumeScreen === 'modes') ? ui.resumeMode : null;
    }
    ui.resumeScreen = null; ui.resumeMode = null;

    ui.visible = true;
    root.classList.remove('nsm-hidden');
    root.removeAttribute('aria-hidden');
    document.body.classList.add('nsm-on');
    if (menu) {
      try { menu.setAttribute('aria-hidden', 'true'); menu.inert = true; } catch (e) {}
    }

    ui.screen = nextScreen; ui.mode = nextMode;
    renderScreen();
    fxResize(); fxStart();

    /* 首次进入主菜单显示轻量引导（返回菜单时不弹） */
    if (nextScreen === 'main' && !onboarded() && !ui.onboarding) {
      openOnboarding();
    }
  }
  function hideOverlay() {
    if (!root) return;
    /* 军械库打开导致的隐藏记录来源页面；部署开战导致的隐藏下次回主菜单 */
    if (!ui.launching && ui.screen !== 'main') {
      ui.resumeScreen = ui.screen; ui.resumeMode = ui.mode;
    } else if (ui.launching) {
      ui.resumeScreen = null; ui.resumeMode = null; ui.launching = false;
    }
    ui.visible = false; ui.busy = false;
    if (ui.onboarding) { ui.onboarding = false; if (obEl) { obEl.hidden = true; obEl.innerHTML = ''; } }
    root.classList.add('nsm-hidden');
    root.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('nsm-on');
    var menu = byId('menu');
    if (menu) { try { menu.removeAttribute('aria-hidden'); menu.inert = false; } catch (e) {} }
    fxStop();
    if (toastEl) toastEl.classList.remove('is-on');
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
  }
  var syncQueued = false;
  function syncVisibility() {
    if (!root) return;
    /* rAF 合并同一帧内的多次 DOM class 变动（如 showShop/backMenu 内连续切换） */
    if (syncQueued) return;
    syncQueued = true;
    requestAnimationFrame(function () {
      syncQueued = false;
      var show = menuShouldShow();
      if (show && !ui.visible) showOverlay();
      else if (!show && ui.visible) hideOverlay();
    });
  }

  /* ------------------------------------------------------------------ */
  /*  启动（所有监听器只在这里注册一次）                                    */
  /* ------------------------------------------------------------------ */
  function bootUI() {
    root = byId('nsMenu');
    if (!root) return;
    root.innerHTML = chromeHtml();
    view = byId('n6View'); hintsEl = byId('n6Hints'); toastEl = byId('n6Toast'); obEl = byId('n6Onboard');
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
    root.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') ui.kb = false; else ui.kb = false;
    }, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('resize', fxResize, { passive: true });

    var menu = byId('menu');
    if (menu) {
      try {
        var mo = new MutationObserver(function () { syncVisibility(); });
        mo.observe(menu, { attributes: true, attributeFilter: ['class', 'style'] });
      } catch (e) {}
    }

    /* 首次同步立即执行一次（boot 条件直接看 NSM.ui.visible），再做定时兜底 */
    function immediateSync() {
      var show = menuShouldShow();
      if (show && !ui.visible) {
        syncQueued = false;
        showOverlay();
      }
    }
    immediateSync();
    setTimeout(function () { immediateSync(); syncVisibility(); }, 60);
    setTimeout(function () { immediateSync(); }, 400);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootUI);
  else bootUI();

  /* 测试 / 自动化接口（兼容 NEW5 NSM.ui 形状） */
  NSM.ui = {
    get visible() { return ui.visible; },
    get screen() { return ui.screen; },
    get mode() { return ui.mode; },
    get busy() { return ui.busy; },
    get reduced() { return ui.reduced; },
    get onboarding() { return ui.onboarding; },
    go: function (screen, modeId) { ui.kb = true; go(screen, modeId); },
    back: function () { ui.kb = true; goBack(); },
    deploy: doDeploy,
    selectMode: selectMode,
    deselect: deselectMode,
    root: function () { return root; },
    view: function () { return view; },
    onboardKey: ONBOARD_KEY
  };
})();
