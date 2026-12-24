/* =====================================================================
   NOVA STRIKE B67 · 主菜单重制 — CORE（数据 / 偏好 / 战绩 / 启动适配）
   ---------------------------------------------------------------------
   职责边界：
     - 只负责“菜单模型 + 模式定义 + 存档读写 + 调用现有游戏启动入口”；
     - 不创建游戏实例、不重复初始化音频、不注册游戏事件；
     - 现有战斗逻辑（newRun / B67AI / setDifficulty / setAimMode / SV /
       __NS_SURVIVAL__）全部原样复用；
     - 真实存档字段（SV: meta/difficulty/aimMode/aiMate/coop/endless/pvp,
       生存: nsSurvBest67_v1 等）保持含义不变。
   ===================================================================== */
(function () {
  'use strict';
  if (window.NSM) return;

  var WIDS = ['pulse', 'scatter', 'rail', 'arc', 'phantom', 'singularity', 'flamer', 'seeker'];
  var DIFFS = ['normal', 'medium', 'extreme'];
  var AIS = ['off', 'std', 'over'];
  var TEAMS = ['local', 'std', 'over'];
  var WEAPON_ROLE = {
    pulse: '均衡自动步枪', scatter: '近距霰弹 · 5 弹丸', rail: '贯穿直线 · 4 穿透',
    arc: '连锁闪电 · 2 连锁', phantom: '超高射速 · 持续压制', singularity: '单发重炮 · 范围爆破',
    flamer: '扇形烈焰 · 点燃', seeker: '追踪微型导弹 · 2 连发'
  };
  var DEFAULT_LOADOUT = ['pulse', 'rail', 'scatter'];
  var KEYS = {
    prefs: 'nsMenu67_v1', stats: 'nsMenuStats67_v1',
    loadout: 'nsSurvLoadout67_v1', sdiff: 'nsSurvDiff67_v1', saim: 'nsSurvAim67_v1', sbest: 'nsSurvBest67_v1'
  };
  var BUILD = 'BUILD 4.3 · B67';

  /* ------------------------------------------------------------------ */
  /*  mode definitions                                                    */
  /* ------------------------------------------------------------------ */
  var MODES = [
    {
      id: 'campaign', no: 'M-01', en: 'CAMPAIGN', cn: '战役行动', kicker: '主线作战 · STORY ROUTE',
      accent: '#36d6ff', accent2: '#0b74ff', pattern: 'route',
      desc: '逐区推进 20 个扇区，经历 4 幕战区与守关 Boss。局内三选一构筑，倒下就重来。',
      overview: '标准主线作战。每局从第 1 扇区起步，清理房间、在补给与宝箱房强化构筑，每 5 个扇区迎战一名守关 Boss，直至打通第 20 扇区。',
      objective: [
        '清理当前扇区全部敌人，进入传送门推进下一关',
        '每 5 个扇区击败一名守关 Boss，穿越 4 幕战区',
        '打通 20 个扇区，完成战役结算'
      ],
      rules: [
        '局内升级三选一，构筑每局重置；OUTPOST 军械库强化永久生效',
        '受击直接扣血，血量归零任务失败；按得分结算信用点与积分',
        '难度仅作用于本模式：NORMAL / MEDIUM / EXTREME',
        '可单独作战，或带一名 AI 搭档（数值与真实 P2 一致）'
      ],
      tags: ['20 SECTORS', '4 ACTS', '4 BOSSES', 'ROGUELITE BUILD'],
      config: ['difficulty', 'ai', 'aim'],
      briefNote: '难度选择仅影响 CAMPAIGN；其它模式使用各自的规则或基准。'
    },
    {
      id: 'survival', no: 'M-02', en: 'SURVIVAL', cn: '生存挑战', kicker: '固定场地 · ENDLESS HORDE',
      accent: '#ff5a2e', accent2: '#ffb03a', pattern: 'horde',
      desc: '固定环形场地，怪潮到达速率无止境攀升。自选 3 件武器、无卡牌成长，比谁撑得更久。',
      overview: '沿用压力测试同款环形场地：到达速率 λ(t)=1.20+0.020×t 持续上升、无上限；场上敌人过密（≥16）时，后续敌人排队并逐个入场。没有传送门、没有升级卡、没有局外成长——只带三件自选武器，用纯操作存活。',
      objective: [
        '在固定环形场地中尽可能延长存活时间',
        '怪潮到达速率随时间线性上升、没有上限',
        '场上过密时进入待入场队列，逐个入场'
      ],
      rules: [
        '开局自选 3 件武器（8 选 3，不可重复），选择顺序即 1 / 2 / 3 槽位，首件为开局武器；局内 Q 或 1–3 切换',
        '无房间推进 / 无升级卡 / 无遗物成长，玩家数值与战役单人完全一致',
        'HP 归零即结束，记录本难度最佳存活时间、击杀与出战组合',
        '生存难度与瞄准方式独立保存，不写入战役难度 / 瞄准设置'
      ],
      tags: ['FIXED ARENA', 'ENDLESS RATE', 'PICK 3 WEAPONS', 'NO UPGRADES'],
      config: ['loadout', 'survDiff', 'survAim'],
      briefNote: '本地最佳记录保存在 nsSurvBest67_v1；难度为生存挑战自有档位。'
    },
    {
      id: 'endless', no: 'M-03', en: 'ENDLESS', cn: '无尽模式', kicker: '无尽推进 · NO FINAL SECTOR',
      accent: '#6d7bff', accent2: '#a55bff', pattern: 'loop',
      desc: '没有第 20 关终点：扇区持续增长、强度不断放大，看你能把战线推到多远。',
      overview: '以战役规则为基础的无尽推进：没有最终扇区，扇区数持续增长并按 5 关循环（战斗 → 补给 → 宝箱 → 战斗 → Boss）。敌人强度随扇区不断放大，直到任务失败；最佳扇区永久记录。',
      objective: [
        '尽可能推进更多扇区，没有终点',
        '每 5 个扇区循环一个 Boss 关',
        '刷新个人无尽最佳扇区记录'
      ],
      rules: [
        '局内构筑与永久强化规则与战役一致',
        '无尽模式不继承战役难度：统一以标准基准运行，战役难度设置不会影响本模式',
        '不触发战役新手引导；结算单独记录 ENDLESS 最佳扇区'
      ],
      tags: ['INFINITE SECTORS', '5-SECTOR LOOP', 'BOSS CYCLE', 'BEST SECTOR'],
      config: ['ai', 'aim'],
      baseline: 'STANDARD BASELINE · 与战役难度解耦'
    },
    {
      id: 'versus', no: 'M-04', en: 'VERSUS', cn: '本地对战', kicker: '本地 1V1 · FAIR DUEL',
      accent: '#ff3b55', accent2: '#ff7a3d', pattern: 'split',
      desc: '同一台设备上的 1V1 对决：16 点对称血量、固定武器数值，一局定胜负。',
      overview: '本地双人 1V1。双方使用完全对称的 16 点血量、8.2 移速与固定伤害 9，不继承军械库成长，也没有 AI 队友或难度加成。P1 使用左半键盘，P2 使用方向键区，先击倒对方者胜。',
      objective: [
        '将对手的 16 点生命打空',
        '一局定胜负（Best of One）',
        '赛后可直接 REMATCH，或回到主菜单'
      ],
      rules: [
        '双方数值完全对称，不继承局外成长',
        '本模式没有难度、AI 队友与瞄准方式选项（固定为对战规则）',
        'P1：W A S D 移动 · SPACE 开火 · 左 SHIFT 翻滚 · Q 换枪',
        'P2：↑ ↓ ← → 移动 · ENTER 开火 · 右 SHIFT 翻滚 · , . 或 M 换枪'
      ],
      tags: ['LOCAL 1V1', '16 HP', 'SYMMETRIC', 'BEST OF ONE'],
      config: [],
      fixed: [['FORMAT', 'BEST OF ONE'], ['HP', '16 / 16'], ['AIM', 'FIXED'], ['AI MATE', 'LOCKED OFF']]
    },
    {
      id: 'coop', no: 'M-05', en: 'CO-OP', cn: '双人合作', kicker: '双人协同 · 2 PILOTS',
      accent: '#2fe6a6', accent2: '#21b8ff', pattern: 'wing',
      desc: '本地双人同屏，或让 AI 队友补位：怪潮、Boss 与 20 个扇区战役全程共享。',
      overview: '双人协同战役。可选本地双人（P1 键鼠 + P2 方向键区），或让一个 AI 队友补位：STANDARD 像可靠的人类搭档；OVERKILL 采用最优驾驶，但共用同一套数值规则——伤害系数 0.95，不自动选卡，卡牌仍由你亲手选择。',
      objective: [
        '与队友共同清理 20 个扇区',
        '共享同一片战场、敌人与 Boss 战',
        'P2 倒下后暂时退场，下一扇区自动归队'
      ],
      rules: [
        '本地双人：P1 使用单人键位，P2 使用方向键 + ENTER + 右 SHIFT',
        'AI 队友没有任何额外数值增益：真实 P2 数值、伤害 ×0.95、卡牌由玩家选择',
        '合作模式不继承战役难度：统一以标准基准运行',
        '敌人数量与 Boss 血量按双人规模缩放'
      ],
      tags: ['LOCAL 2P', 'AI PARTNER', '20 SECTORS', 'SHARED ARENA'],
      config: ['team', 'aim'],
      baseline: 'STANDARD BASELINE · 与战役难度解耦'
    }
  ];
  var MODE_BY_ID = {};
  MODES.forEach(function (m) { MODE_BY_ID[m.id] = m; });

  /* ------------------------------------------------------------------ */
  /*  small helpers                                                       */
  /* ------------------------------------------------------------------ */
  function lsGet(key, fb) {
    try { var raw = localStorage.getItem(key); return raw === null ? fb : JSON.parse(raw); } catch (e) { return fb; }
  }
  function lsSet(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; }
  }
  function svGet(key, fb) {
    try { if (typeof SV !== 'undefined' && SV && SV.get) return SV.get(key, fb); } catch (e) {}
    return lsGet('ns_' + key, fb);
  }
  function valid(v, list, fb) { return list.indexOf(v) >= 0 ? v : fb; }
  function clampInt(n, lo, hi) { n = +n | 0; return Math.max(lo, Math.min(hi, n)); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtTime(s) {
    s = Math.max(0, +s || 0);
    var m = Math.floor(s / 60), ss = s - m * 60;
    return m + ':' + (ss < 10 ? '0' : '') + ss.toFixed(1);
  }
  function fmtNum(n) {
    n = +n || 0;
    try { return Math.round(n).toLocaleString('en-US'); } catch (e) { return String(Math.round(n)); }
  }

  /* ------------------------------------------------------------------ */
  /*  records (always derived from real saved data, never fabricated)     */
  /* ------------------------------------------------------------------ */
  function getMeta() {
    try { if (typeof meta !== 'undefined' && meta) return meta; } catch (e) {}
    return {};
  }
  function achCount() {
    var m = getMeta(), ach = m.ach || {};
    var total = 11, got = 0;
    try { if (typeof ACHS !== 'undefined' && ACHS && ACHS.length) total = ACHS.length; } catch (e) {}
    try {
      if (typeof ACHS !== 'undefined' && ACHS && ACHS.length) {
        ACHS.forEach(function (a) { if (ach[a.id]) got++; });
      } else {
        Object.keys(ach).forEach(function (k) { if (ach[k]) got++; });
      }
    } catch (e) {}
    return { got: got, total: total };
  }
  function readSurvivalBests() {
    var raw = lsGet(KEYS.sbest, null), out = {};
    if (!raw || typeof raw !== 'object') return out;
    DIFFS.forEach(function (d) {
      var b = raw[d];
      if (!b || typeof b !== 'object' || !isFinite(+b.t)) return;
      var lo = cleanLoadout(b.loadout);
      out[d] = {
        t: Math.max(0, +b.t), kills: clampInt(b.kills, 0, 1e9), dmg: Math.max(0, +b.dmg || 0),
        arrivals: clampInt(b.arrivals, 0, 1e9), spawned: clampInt(b.spawned, 0, 1e9),
        peakAlive: clampInt(b.peakAlive, 0, 1e9), loadout: lo.length === 3 ? lo : null
      };
    });
    return out;
  }
  function readExtra() {
    var raw = lsGet(KEYS.stats, null), out = { pvp: { p1: 0, p2: 0 }, coop: { runs: 0, bestRoom: 0 } };
    if (raw && typeof raw === 'object') {
      if (raw.pvp && typeof raw.pvp === 'object') {
        out.pvp.p1 = clampInt(raw.pvp.p1, 0, 1e9); out.pvp.p2 = clampInt(raw.pvp.p2, 0, 1e9);
      }
      if (raw.coop && typeof raw.coop === 'object') {
        out.coop.runs = clampInt(raw.coop.runs, 0, 1e9); out.coop.bestRoom = clampInt(raw.coop.bestRoom, 0, 1e9);
      }
    }
    return out;
  }
  function cleanLoadout(arr) {
    var out = [];
    if (!Array.isArray(arr)) return out;
    for (var i = 0; i < arr.length; i++) {
      var w = arr[i];
      if (typeof w === 'string' && WIDS.indexOf(w) >= 0 && out.indexOf(w) < 0) out.push(w);
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /*  preferences                                                         */
  /* ------------------------------------------------------------------ */
  var prefs = {
    ai: 'off', campaignDiff: 'normal', aim: 'auto', coopTeam: 'local',
    surv: { diff: 'extreme', aim: 'auto', loadout: DEFAULT_LOADOUT.slice() }
  };
  function loadPrefs() {
    var saved = lsGet(KEYS.prefs, {});
    if (!saved || typeof saved !== 'object') saved = {};
    prefs.ai = valid(saved.ai, AIS, null);
    if (!prefs.ai) prefs.ai = valid(svGet('aiMate', 'off'), AIS, 'off');
    prefs.campaignDiff = valid(svGet('difficulty', saved.campaignDiff || 'normal'), DIFFS, 'normal');
    prefs.aim = svGet('aimMode', saved.aim || 'auto') === 'manual' ? 'manual' : 'auto';
    prefs.coopTeam = valid(saved.coopTeam, TEAMS, 'local');

    prefs.surv.diff = valid(lsGet(KEYS.sdiff, 'extreme'), DIFFS, 'extreme');
    prefs.surv.aim = lsGet(KEYS.saim, 'auto') === 'manual' ? 'manual' : 'auto';
    var lo = cleanLoadout(lsGet(KEYS.loadout, null));
    prefs.surv.loadout = lo.length === 3 ? lo : DEFAULT_LOADOUT.slice();
    syncRuntimeFromPrefs();
  }
  function savePrefs() {
    lsSet(KEYS.prefs, {
      ai: prefs.ai, campaignDiff: prefs.campaignDiff, aim: prefs.aim, coopTeam: prefs.coopTeam, v: 1
    });
  }
  function saveSurvPrefs() {
    lsSet(KEYS.sdiff, prefs.surv.diff);
    lsSet(KEYS.saim, prefs.surv.aim);
    if (prefs.surv.loadout.length === 3) lsSet(KEYS.loadout, prefs.surv.loadout.slice());
  }
  /* campaign runtime = campaign difficulty & aim pref only. Never call this for other modes' baseline. */
  function syncRuntimeFromPrefs() {
    try { difficulty = prefs.campaignDiff; extremeMode = prefs.campaignDiff === 'extreme'; } catch (e) {}
  }

  var api = {};
  api.VERSION = 'B67-MENU-1.0';
  api.BUILD = BUILD;
  api.WIDS = WIDS;
  api.DIFFS = DIFFS;
  api.DEFAULT_LOADOUT = DEFAULT_LOADOUT;
  api.KEYS = KEYS;
  api.MODES = MODES;
  api.WEAPON_ROLE = WEAPON_ROLE;
  api.ART = (window.NSM_ART && typeof window.NSM_ART === 'object') ? window.NSM_ART : {};
  api.prefs = prefs;
  api.getMode = function (id) { return MODE_BY_ID[id] || null; };
  api.esc = esc;
  api.fmtTime = fmtTime;
  api.fmtNum = fmtNum;
  api.lsGet = lsGet;
  api.lsSet = lsSet;
  api.svGet = svGet;
  api.loadPrefs = loadPrefs;
  api.savePrefs = savePrefs;
  api.saveSurvPrefs = saveSurvPrefs;
  api.syncRuntimeFromPrefs = syncRuntimeFromPrefs;

  /* ------------------------------------------------------------------ */
  /*  world accessors (safe against early calls)                          */
  /* ------------------------------------------------------------------ */
  api.weapon = function (id) {
    try { if (typeof WEAPONS !== 'undefined' && WEAPONS[id]) return WEAPONS[id]; } catch (e) {}
    return { n: id.toUpperCase(), col: 0x7fd8ff, stat: '', i: '◆', desc: '' };
  };
  api.weaponRole = function (id) { return WEAPON_ROLE[id] || ''; };
  api.career = function () {
    var m = getMeta(), a = achCount();
    var unlocked = 1; /* PULSE RIFLE is the always-owned starter weapon */
    WIDS.forEach(function (w) { if (w !== 'pulse' && m.unlocked && m.unlocked[w]) unlocked++; });
    if (unlocked > 8) unlocked = 8;
    return {
      bestRoom: clampInt(m.bestRoom, 0, 1e6), bestScore: Math.max(0, +m.bestScore || 0),
      endlessBest: clampInt(m.endlessBest, 0, 1e6), runs: clampInt(m.runs, 0, 1e9),
      coins: clampInt(m.coins, 0, 1e12), points: clampInt(m.points, 0, 1e12),
      unlocked: unlocked, skins: clampInt(m.skin ? 1 : 0, 0, 1),
      achGot: a.got, achTotal: a.total
    };
  };
  api.achievements = function () {
    var m = getMeta(), out = [];
    try {
      if (typeof ACHS !== 'undefined' && ACHS && ACHS.length) {
        ACHS.forEach(function (a) { out.push({ id: a.id, n: a.n, d: a.d, got: !!(m.ach && m.ach[a.id]) }); });
        return out;
      }
    } catch (e) {}
    return out;
  };
  api.survivalBests = readSurvivalBests;
  api.survivalBestAny = function () {
    var b = readSurvivalBests(), best = null;
    DIFFS.forEach(function (d) {
      if (b[d] && (!best || b[d].t > best.t)) best = { t: b[d].t, kills: b[d].kills, diff: d, loadout: b[d].loadout };
    });
    return best;
  };
  api.extra = readExtra;
  api.saveExtra = function (x) { lsSet(KEYS.stats, x); };

  /* mode card / deploy record (real data only; has=false → show '—') */
  api.recordFor = function (modeId, diff) {
    var m = getMeta();
    if (modeId === 'campaign') {
      var br = clampInt(m.bestRoom, 0, 1e6), bs = Math.max(0, +m.bestScore || 0);
      if (br > 0 || bs > 0) return { has: true, value: 'SECTOR ' + br, sub: 'SCORE ' + fmtNum(bs) };
      return { has: false, value: '—', sub: '尚未完成战役部署' };
    }
    if (modeId === 'survival') {
      var b = readSurvivalBests();
      if (diff) {
        var one = b[diff];
        if (one) return { has: true, value: fmtTime(one.t), sub: '击杀 ' + one.kills + (one.loadout ? ' · ' + one.loadout.map(function (w) { return api.weapon(w).n; }).join(' / ') : '') };
        return { has: false, value: '—', sub: '本难度尚无存活记录' };
      }
      var best = api.survivalBestAny();
      if (best) return { has: true, value: fmtTime(best.t), sub: best.diff.toUpperCase() + ' · 击杀 ' + best.kills };
      return { has: false, value: '—', sub: '尚无存活记录' };
    }
    if (modeId === 'endless') {
      var eb = clampInt(m.endlessBest, 0, 1e6);
      if (eb > 0) return { has: true, value: 'WAVE ' + eb, sub: '无尽最佳扇区' };
      return { has: false, value: '—', sub: '尚无无尽推进记录' };
    }
    if (modeId === 'versus') {
      var x = readExtra(), tot = x.pvp.p1 + x.pvp.p2;
      if (tot > 0) return { has: true, value: 'P1 ' + x.pvp.p1 + ' · P2 ' + x.pvp.p2, sub: '本机对战战绩 ' + tot + ' 场' };
      return { has: false, value: '—', sub: '尚无本地对战记录' };
    }
    if (modeId === 'coop') {
      var c = readExtra().coop;
      if (c.runs > 0) return { has: true, value: 'SECTOR ' + c.bestRoom, sub: '本地双人 ' + c.runs + ' 局 · 最佳扇区' };
      return { has: false, value: '—', sub: '尚无本地双人合作记录' };
    }
    return { has: false, value: '—', sub: '' };
  };
  /* count of modes with at least one real record (for main menu RECORDS badge) */
  api.recordModeCount = function () {
    var n = 0;
    MODES.forEach(function (m) { if (api.recordFor(m.id).has) n++; });
    return n;
  };

  /* ------------------------------------------------------------------ */
  /*  preference setters used by UI                                       */
  /* ------------------------------------------------------------------ */
  api.setAI = function (m) {
    if (AIS.indexOf(m) < 0) return;
    prefs.ai = m; savePrefs();
    try { if (typeof B67AI !== 'undefined' && B67AI.setMode) B67AI.setMode(m); } catch (e) {}
  };
  api.setCoopTeam = function (t) {
    if (TEAMS.indexOf(t) < 0) return;
    prefs.coopTeam = t; savePrefs();
  };
  api.setCampaignDifficulty = function (d) {
    if (DIFFS.indexOf(d) < 0) return;
    prefs.campaignDiff = d; savePrefs();
    try { if (typeof setDifficulty === 'function') setDifficulty(d); else { difficulty = d; extremeMode = d === 'extreme'; } } catch (e) {}
    prefs.campaignDiff = valid(svGet('difficulty', d), DIFFS, d);
  };
  api.setAim = function (m) {
    m = m === 'manual' ? 'manual' : 'auto';
    prefs.aim = m; savePrefs();
    try { if (typeof setAimMode === 'function') setAimMode(m); else aimMode = m; } catch (e) {}
  };
  api.setSurvDifficulty = function (d) {
    if (DIFFS.indexOf(d) < 0) return;
    prefs.surv.diff = d; saveSurvPrefs();
  };
  api.setSurvAim = function (m) {
    prefs.surv.aim = m === 'manual' ? 'manual' : 'auto'; saveSurvPrefs();
  };
  /* returns {ok, added, msg} */
  api.toggleSurvWeapon = function (id) {
    if (WIDS.indexOf(id) < 0) return { ok: false, msg: '' };
    var lo = prefs.surv.loadout, i = lo.indexOf(id);
    if (i >= 0) {
      lo.splice(i, 1); saveSurvPrefs();
      return { ok: true, added: false, msg: '已移出 ' + api.weapon(id).n };
    }
    if (lo.length >= 3) return { ok: false, added: false, msg: '已选满 3 件：先点已选中的武器或槽位移除一件' };
    lo.push(id); saveSurvPrefs();
    return { ok: true, added: true, msg: '已加入 ' + api.weapon(id).n + ' → 槽位 ' + lo.length };
  };
  api.clearSurvLoadout = function () {
    prefs.surv.loadout = [];
    return '已清空：从 8 件武器里选 3 件（不可重复）';
  };
  api.randomSurvLoadout = function () {
    var pool = WIDS.slice();
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    prefs.surv.loadout = pool.slice(0, 3);
    saveSurvPrefs();
    return '随机组合：' + prefs.surv.loadout.map(function (w) { return api.weapon(w).n; }).join(' / ');
  };
  api.refreshSurvFromStore = function () {
    prefs.surv.diff = valid(lsGet(KEYS.sdiff, prefs.surv.diff), DIFFS, 'extreme');
    prefs.surv.aim = lsGet(KEYS.saim, prefs.surv.aim) === 'manual' ? 'manual' : 'auto';
    var lo = cleanLoadout(lsGet(KEYS.loadout, null));
    prefs.surv.loadout = lo.length === 3 ? lo : DEFAULT_LOADOUT.slice();
    prefs.ai = valid(lsGet(KEYS.prefs, {}).ai, AIS, prefs.ai);
  };

  /* ------------------------------------------------------------------ */
  /*  runtime restore & mode launchers                                    */
  /* ------------------------------------------------------------------ */
  /* Called when the menu becomes visible again. Restores the runtime
     campaign difficulty / aim so browsing / playing other modes never
     mutates the Campaign settings (their own SV keys are untouched). */
  api.restoreCampaignRuntime = function () {
    try {
      var d = valid(prefs.campaignDiff, DIFFS, 'normal');
      prefs.campaignDiff = valid(svGet('difficulty', d), DIFFS, d);
      difficulty = prefs.campaignDiff; extremeMode = prefs.campaignDiff === 'extreme';
      try { if (typeof updateDiffBtn === 'function') updateDiffBtn(); } catch (e) {}
      var a = svGet('aimMode', prefs.aim) === 'manual' ? 'manual' : 'auto';
      aimMode = a;
      try { if (typeof updateAimBtn === 'function') updateAimBtn(); } catch (e) {}
    } catch (e) {}
  };

  function applyAiAtLaunch(ai) {
    try {
      if (typeof B67AI !== 'undefined' && B67AI.setMode) B67AI.setMode(valid(ai, AIS, 'off'));
      else throw new Error('B67AI missing');
    } catch (e) {
      try { SV.set('aiMate', valid(ai, AIS, 'off')); } catch (e2) {}
    }
  }
  function applyAimAtLaunch(aim) {
    try { if (typeof setAimMode === 'function') setAimMode(aim === 'manual' ? 'manual' : 'auto'); } catch (e) {}
  }
  /* non-campaign modes: fixed standard baseline, decoupled from campaign difficulty */
  function applyBaselineDifficulty() {
    try { difficulty = 'normal'; extremeMode = false; } catch (e) {}
  }
  function applyCampaignDifficulty() {
    try {
      var d = valid(svGet('difficulty', prefs.campaignDiff), DIFFS, 'normal');
      difficulty = d; extremeMode = d === 'extreme';
    } catch (e) {}
  }

  /* Start the real run for a mode. UI is responsible for fade/hiding.
     Returns {ok, error}. */
  api.startMode = function (modeId) {
    var mode = MODE_BY_ID[modeId];
    if (!mode) return { ok: false, error: 'unknown mode' };
    try {
      if (modeId === 'survival') {
        var S = window.__NS_SURVIVAL__;
        if (!S || typeof S.hostLaunch !== 'function') return { ok: false, error: 'survival harness not ready' };
        var lo = prefs.surv.loadout.slice();
        if (lo.length !== 3) return { ok: false, error: 'select 3 weapons' };
        var okS = S.hostLaunch(lo, prefs.surv.diff, prefs.surv.aim);
        return okS ? { ok: true } : { ok: false, error: 'survival launch failed' };
      }
      if (modeId === 'campaign') {
        applyCampaignDifficulty();                       /* Campaign uses the campaign difficulty system */
        applyAiAtLaunch(prefs.ai);                       /* sets coopMode=true when std/over */
        if (prefs.ai === 'off') { try { coopMode = false; SV.set('coop', false); } catch (e) {} }
        applyAimAtLaunch(prefs.aim);
        try { endlessMode = false; pvpMode = false; SV.set('endless', false); SV.set('pvp', false); paused = false; } catch (e) {}
        newRun(false, false);
        return { ok: true };
      }
      if (modeId === 'endless') {
        applyBaselineDifficulty();                       /* NOT campaign difficulty */
        applyAiAtLaunch(prefs.ai);
        if (prefs.ai === 'off') { try { coopMode = false; SV.set('coop', false); } catch (e) {} }
        applyAimAtLaunch(prefs.aim);
        try { endlessMode = true; pvpMode = false; SV.set('endless', true); SV.set('pvp', false); paused = false; } catch (e) {}
        newRun(true, false);
        return { ok: true };
      }
      if (modeId === 'coop') {
        applyBaselineDifficulty();                       /* NOT campaign difficulty */
        if (prefs.coopTeam === 'local') {
          applyAiAtLaunch('off');
          try { coopMode = true; SV.set('coop', true); } catch (e) {}
        } else {
          applyAiAtLaunch(prefs.coopTeam);               /* std/over → B67AI sets coopMode true */
        }
        applyAimAtLaunch(prefs.aim);
        try { endlessMode = false; pvpMode = false; SV.set('endless', false); SV.set('pvp', false); paused = false; } catch (e) {}
        newRun(false, false);
        return { ok: true };
      }
      if (modeId === 'versus') {
        applyAiAtLaunch('off');
        applyBaselineDifficulty();
        try {
          endlessMode = false; coopMode = true; pvpMode = true; paused = false;
          SV.set('endless', false); SV.set('coop', true); SV.set('pvp', true);
        } catch (e) {}
        newRun(false, true);
        return { ok: true };
      }
      return { ok: false, error: 'unhandled mode' };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  };

  /* Called by survival harness (survival_challenge_hosted.js) whenever a
     survival run ends / aborts / asks to change loadout. */
  api.onSurvivalReturn = function () {
    api.pendingReturn = 'survival-deploy';
    api.restoreCampaignRuntime();
    try { if (typeof backMenu === 'function') backMenu(); } catch (e) {}
  };

  /* programmatic navigation hook for tests / deep actions */
  api.debugStart = function (modeId) { return api.startMode(modeId); };

  window.NSM = api;

  /* initial load (safe even before DOMContentLoaded: core script already ran) */
  loadPrefs();

  /* observe real results to maintain local VERSUS tally / local CO-OP best.
     Pure additive bookkeeping — never alters game state. */
  function observeResults() {
    try {
      var panel = document.getElementById('panel');
      var pv = document.getElementById('pvpresult');
      if (panel) {
        var mo = new MutationObserver(function () {
          try {
            if (panel.classList.contains('hidden') || !panel.classList.contains('res2')) return;
            if (typeof state === 'undefined' || state !== 'result' || !game) return;
            if (game.pvp || game._nsmCoopLogged) return;
            /* only local 2P co-op runs count in the co-op record (not AI partner / campaign solo) */
            var localTwo = game.coop && typeof B67AI !== 'undefined' && B67AI.mode === 'off';
            if (!localTwo || game.endless) return;
            game._nsmCoopLogged = true;
            var ex = readExtra();
            ex.coop.runs += 1;
            if ((game.room | 0) > ex.coop.bestRoom) ex.coop.bestRoom = game.room | 0;
            api.saveExtra(ex);
          } catch (e) {}
        });
        mo.observe(panel, { attributes: true, attributeFilter: ['class'] });
      }
      if (pv) {
        var mo2 = new MutationObserver(function () {
          try {
            if (pv.classList.contains('hidden')) return;
            if (!game || !game.pvp || !game.pk || game._nsmPvpLogged) return;
            game._nsmPvpLogged = true;
            var w = game.pk.winner === 2 ? 2 : 1;
            var ex = readExtra();
            if (w === 1) ex.pvp.p1 += 1; else ex.pvp.p2 += 1;
            api.saveExtra(ex);
          } catch (e) {}
        });
        mo2.observe(pv, { attributes: true, attributeFilter: ['class'] });
      }
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', observeResults);
  else observeResults();
})();
