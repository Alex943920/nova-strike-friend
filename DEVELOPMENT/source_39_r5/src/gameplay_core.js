/* =====================================================================
   NOVA STRIKE — INTERNAL ONLY · 空间分区网格 + 难度画像 + 小队职业配比
   ---------------------------------------------------------------------
   NSGrid：每模拟 tick 用预分配 Int32Array 链表重建一次 O(E)，邻域查询写入
   共享输出缓冲 queryIdx 并返回数量（零数组分配），供分离/光环/穹顶复用。
   ===================================================================== */
(function () {
  'use strict';
  if (window.__NS_GAMEPLAY_CORE__) return;
  window.__NS_GAMEPLAY_CORE__ = true;

  var CELL = 4.0, HALF = 32, N = 16, CELLS = N * N, MAXE = 1024;
  var head = new Int32Array(CELLS);
  var items = new Array(MAXE);
  var next = new Int32Array(MAXE);
  var queryItems = new Array(MAXE);

  window.NSGrid = {
    head: head, next: next, queryItems: queryItems, builtLen: 0,
    build: function (list) {
      head.fill(0);
      var n = Math.min(list.length, MAXE);
      for (var i = 0; i < n; i++) {
        var e = list[i];
        if (!e || e.dead || (e.deployT || 0) > 0) continue;
        var cx = Math.floor((e.x + HALF) / CELL), cz = Math.floor((e.z + HALF) / CELL);
        if (cx < 0) cx = 0; else if (cx >= N) cx = N - 1;
        if (cz < 0) cz = 0; else if (cz >= N) cz = N - 1;
        var c = cz * N + cx;
        items[i] = e; next[i] = head[c]; head[c] = i + 1;
      }
      this.builtLen = n;
    },
    query: function (x, z, r) {
      var x0 = Math.floor((x - r + HALF) / CELL), x1 = Math.floor((x + r + HALF) / CELL);
      var z0 = Math.floor((z - r + HALF) / CELL), z1 = Math.floor((z + r + HALF) / CELL);
      if (x0 < 0) x0 = 0; if (z0 < 0) z0 = 0;
      if (x1 >= N) x1 = N - 1; if (z1 >= N) z1 = N - 1;
      var cnt = 0;
      for (var cz = z0; cz <= z1; cz++) {
        for (var cx = x0; cx <= x1; cx++) {
          for (var cur = head[cz * N + cx]; cur !== 0; cur = next[cur - 1]) {
            if (cnt < MAXE) queryItems[cnt++] = items[cur - 1];
          }
        }
      }
      return cnt;
    }
  };

  /* 三档独立画像：全部通过预警时长、弹速、并发槽位、编队节奏、移动预判形成差异；
     Extreme 预警仍 ≥0.86s（射手）与 ≥0.98s（狙击激光线），伤害数值不额外暴涨。 */
  /* 三档行为插值：Medium 不再退化为 Normal 的 g.extreme=false 分支 */
  window.nsDiffVal = function (nv, ev, mv) {
    var d = (typeof difficulty !== 'undefined') ? difficulty : 'normal';
    if (d === 'extreme') return ev;
    if (d === 'medium') return (mv !== undefined) ? mv : (nv + ev) * 0.5;
    return nv;
  };

  /* 身体碰撞伤害加值（区别于敌方子弹固定伤害）：只作用于重型高威慑单位，防小怪围殴瞬秒 */
  window.nsEnemyDmgBonus = function (kind, room) {
    var d = (typeof difficulty !== 'undefined') ? difficulty : 'normal';
    if (d === 'normal') return 0;
    if (d === 'medium') {
      if (kind === 'boss') return 1;
      if (room >= 4 && (kind === 'tank' || kind === 'weaver' || kind === 'charger')) return 1;
      return 0;
    }
    if (kind === 'boss' || kind === 'bomber' || kind === 'sniper' || kind === 'core') return 1;
    if (kind === 'shooter') return room >= 8 ? 1 : 0;
    if (room >= 5 && (kind === 'tank' || kind === 'weaver' || kind === 'charger')) return 1;
    return 0;
  };

  var PROFILES = {
    normal: {
      hpBase: 1.0, hpCap: 0, hpStart: 5, hpStep: 0, healEvery: 2, baseIv: 1.25, actGap: 12.0,
      spdMul: 1.0, shooterTele: 1.28, shooterCd: 0.92, shooterSpd: 11.2, shooterVolleyGap: 0.14,
      muzzleCap: 3, sniperTele: 1.85, sniperSpd: 19.5, aimCap: 2, chargeCap: 1,
      meleeLead: 0.0, roomCapSolo: 17, roomCapCoop: 19, firstWaveFrac: 0.5,
      waveT: 2.8, waveGap: 2.7, batchBase: 2, hazGapMin: 3.6, hazGapMax: 5.4, hazCap: 3
    },
    medium: {
      hpBase: 1.72, hpCap: 0.38, hpStart: 4, hpStep: 0.03, healEvery: 4, baseIv: 0.62, actGap: 10.2,
      spdMul: 1.14, shooterTele: 0.90, shooterCd: 0.54, shooterSpd: 13.2, shooterVolleyGap: 0.11,
      muzzleCap: 8, sniperTele: 1.1, sniperSpd: 24, aimCap: 6, chargeCap: 3,
      meleeLead: 0.38, roomCapSolo: 24, roomCapCoop: 26, firstWaveFrac: 0.75,
      waveT: 1.1, waveGap: 1.15, batchBase: 4, hazGapMin: 2.1, hazGapMax: 3.4, hazCap: 5
    },
    extreme: {
      hpBase: 1.82, hpCap: 0.85, hpStart: 3, hpStep: 0.06, healEvery: 4, baseIv: 0.65, actGap: 8.6,
      spdMul: 1.22, shooterTele: 0.86, shooterCd: 0.54, shooterSpd: 13.4, shooterVolleyGap: 0.15,
      muzzleCap: 8, sniperTele: 0.98, sniperSpd: 25, aimCap: 6, chargeCap: 3,
      meleeLead: 0.48, roomCapSolo: 26, roomCapCoop: 30, firstWaveFrac: 0.7,
      waveT: 1.0, waveGap: 1.25, batchBase: 3, hazGapMin: 1.7, hazGapMax: 2.6, hazCap: 6
    }
  };
  window.__NS_PROFILES = PROFILES;
  window.nsDiffProfile = function () {
    var d = 'normal';
    try { if (typeof difficulty !== 'undefined') d = difficulty; } catch (e) {}
    return PROFILES[d] || PROFILES.normal;
  };

  /* 普通战斗额外数量加成：Normal 保持原版 0（不减怪、新手友好），Medium/Extreme 提升编队密度 */
  window.nsRoomExtra = function (room) {
    var d = (typeof difficulty !== 'undefined') ? difficulty : 'normal';
    if (d === 'extreme') return Math.ceil(room * 0.42);
    if (d === 'medium') return Math.ceil(room * 0.34);
    return 0;
  };

  var ROLE_OF = {
    drone: 'melee', swarm: 'melee', splitter: 'melee', charger: 'flank',
    bomber: 'flush', tank: 'anchor', aegis: 'anchor',
    shooter: 'ranged', sniper: 'sniper', mortar: 'area', weaver: 'support'
  };
  var ROLE_WEIGHT = {
    normal:  { melee: 3.0, flank: 2.0, ranged: 3.0, sniper: 0.9, flush: 0.9, anchor: 1.2, area: 0.6, support: 0.7 },
    medium:  { melee: 2.0, flank: 2.6, ranged: 2.8, sniper: 1.3, flush: 2.4, anchor: 1.4, area: 2.0, support: 1.2 },
    extreme: { melee: 2.2, flank: 2.4, ranged: 3.2, sniper: 2.0, flush: 2.2, anchor: 1.8, area: 2.0, support: 1.8 }
  };

  /* 生成一房带职业配比的小队出场顺序（只在 nextRoom 调用一次，零帧开销）：
     保证基础近战推进力 + 远程交叉火力 + 侧翼/爆破/区域压制角色合理成组，避免纯随机连抽同一兵种。 */
  window.nsSquadPlan = function (pool, count, room) {
    var d = (typeof difficulty !== 'undefined') ? difficulty : 'normal';
    var wt = ROLE_WEIGHT[d] || ROLE_WEIGHT.normal;
    var buckets = {};
    var roles = [];
    for (var i = 0; i < pool.length; i++) {
      var k = pool[i], role = ROLE_OF[k] || 'melee';
      if (!buckets[role]) { buckets[role] = []; roles.push(role); }
      buckets[role].push(k);
    }
    var out = [];
    function pickRoleWeights(roleBoost) {
      var tw = 0, wmap = [];
      for (var r = 0; r < roles.length; r++) {
        var rl = roles[r], w = (wt[rl] || 1) * (roleBoost && roleBoost[rl] ? roleBoost[rl] : 1);
        wmap.push(w); tw += w;
      }
      var pick = Math.random() * tw, acc = 0, chosen = roles[roles.length - 1];
      for (var j = 0; j < roles.length; j++) { acc += wmap[j]; if (pick <= acc) { chosen = roles[j]; break; } }
      var arr = buckets[chosen];
      return arr[Math.floor(Math.random() * arr.length)];
    }
    for (var q = 0; q < count; q++) {
      /* 每组 4–6 只里注入一次“交叉火力+推进/区域”协同组合，而不是完全独立随机 */
      if (q % 5 === 0 && buckets.ranged) {
        out.push(buckets.ranged[Math.floor(Math.random() * buckets.ranged.length)]);
      } else if (q % 5 === 2 && (buckets.area || buckets.flush)) {
        var pref = buckets.area && Math.random() < 0.6 ? buckets.area : (buckets.flush || buckets.area);
        out.push(pref[Math.floor(Math.random() * pref.length)]);
      } else {
        out.push(pickRoleWeights(null));
      }
    }
    /* 洗牌（Fisher-Yates）保持首波既有协同配比又不固定站位顺序 */
    for (var s = out.length - 1; s > 0; s--) {
      var j2 = Math.floor(Math.random() * (s + 1)), t = out[s]; out[s] = out[j2]; out[j2] = t;
    }
    return out;
  };

  /* 按 tick + 敌人缓存的视线遮挡检测：结果与 hasClearSight(tx,tz,e.x,e.z) 完全一致 */
  window.nsLOS = function (e, tx, tz, tickId) {
    if (e._losT === tickId && e._losTx === tx && e._losTz === tz) return e._losR;
    var r = hasClearSight(tx, tz, e.x, e.z);
    e._losT = tickId; e._losTx = tx; e._losTz = tz; e._losR = r;
    return r;
  };
  window.__nsHT = new Float32Array(128);
  window.__nsHE = new Array(128);
  window.__nsAuraD = new Float32Array(4);
  window.__nsAuraE = new Array(4);

  /* 近战反绕圈预判截击（平滑转向插值，不瞬移、不锁定必中）：
     lead 秒数为难度画像参数，Normal=0（新手可轻松拉开），Medium=0.24，Extreme=0.48；
     截击点偏移上限 6u，玩家反向变向或翻滚即可甩开。返回修改后的 [mx, mz] 写入共享缓冲。 */
  var _leadOut = { x: 0, z: 0 };
  window.nsMeleeLeadSteer = function (mvx, mvz, tx, tz, ex, ez, vxPerSec, vzPerSec, lead, weight) {
    var ix = tx + vxPerSec * lead - ex, iz = tz + vzPerSec * lead - ez;
    var il = Math.hypot(ix, iz) || 1;
    var ox = ix / il - mvx, oz = iz / il - mvz;
    var rx = mvx + ox * weight, rz = mvz + oz * weight;
    var rl = Math.hypot(rx, rz) || 1;
    _leadOut.x = rx / rl; _leadOut.z = rz / rl;
    return _leadOut;
  };
})();
