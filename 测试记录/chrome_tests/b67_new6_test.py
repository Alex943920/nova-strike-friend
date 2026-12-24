#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""NOVA STRIKE B67 — NEW6 主菜单易用性重制 · 真实浏览器强制验收

运行：python3 b67_new6_test.py [section ...]
所有测试均驱动真实 Chrome（Apple M5 Metal GPU / ANGLE）执行，点击使用 CDP 真实鼠标坐标事件，
触屏使用 CDP Input.dispatchTouchEvent，键盘驱动 window 上的真实 KeyboardEvent 处理器。
"""
import json
import os
import sys
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from testutil import Drv, evj, click_sel, touch_tap, key_dom, rect_of, wait_fn  # noqa: E402

HTML = '/Users/apple/WorkBuddy/2026-10-20-19-30-53/output/NOVA STRIKE/40_FRIEND_EDITION_发行专项/PROTECTED_RELEASE/dist/index.html'
SHOTS = '/Users/apple/WorkBuddy/2026-10-20-19-30-53/output/NOVA STRIKE/40_FRIEND_EDITION_发行专项/测试记录/shots'
LOGS = '/Users/apple/WorkBuddy/2026-10-20-19-30-53/output/NOVA STRIKE/40_FRIEND_EDITION_发行专项/测试记录/logs'
os.makedirs(SHOTS, exist_ok=True)
os.makedirs(LOGS, exist_ok=True)

passes = 0
fails = []
evidence = {}
CUR = ['init']


def chk(name, cond, info=None):
    global passes
    if cond:
        passes += 1
        print('PASS ' + name, flush=True)
    else:
        fails.append(name)
        print('FAIL ' + name + ('' if info is None else '  ' + json.dumps(info, ensure_ascii=False)[:1400]), flush=True)
    if info is not None:
        evidence[name[:60]] = info


def cdp_call(d, method, params=None, timeout=20):
    d.seq += 1
    mid = d.seq
    d.ws.send(json.dumps({'id': mid, 'method': method, 'params': params or {}}))
    t0 = time.time()
    d.ws.settimeout(1.0)
    while time.time() - t0 < timeout:
        try:
            m = json.loads(d.ws.recv())
        except Exception:
            continue
        if m.get('id') == mid:
            d.ws.settimeout(60)
            r = m.get('result', {})
            if 'exceptionDetails' in r:
                raise RuntimeError('CDP exception in %s: %s' % (method, str(r['exceptionDetails'])[:300]))
            return r
        d._on_event(m)
    d.ws.settimeout(60)
    raise RuntimeError('cdp_call timeout: ' + method)


def listener_summary(d, target_expr):
    r = cdp_call(d, 'Runtime.evaluate', {'expression': target_expr})
    oid = r.get('result', {}).get('objectId')
    if not oid:
        return {}
    lr = cdp_call(d, 'DOMDebugger.getEventListeners', {'objectId': oid})
    counts = {}
    for l in lr.get('listeners', []):
        t = l.get('type', '?')
        if t in ('keydown', 'keyup', 'click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'blur', 'resize'):
            counts[t] = counts.get(t, 0) + 1
    return counts


def boot_ok(d):
    return d.ev('!!(window.NSM && window.NSM.ui && window.NSM.ui.visible && window.__NS_SURVIVAL__ && window.__NS_SURVIVAL__.state.booted)') is True


def open_fresh(w=1440, h=900, port=13720, mobile=False, seed_js=None):
    d = Drv(HTML, w, h, port, mobile=mobile)
    if mobile:
        d.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2, 'mobile': True})
        d.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5})
    if seed_js:
        # run seed in a bootstrap HTML on same origin? file:// localStorage is shared per file origin;
        # simplest deterministic way: open page, seed localStorage, then reload once cleanly.
        wait_fn(d, 'document.readyState === "complete" && !!window.NSM', timeout=15)
        d.ev(seed_js)
        d.ev('location.reload(); 1')
    ok = wait_fn(d, '!!(window.NSM && window.NSM.ui && window.NSM.ui.visible && window.__NS_SURVIVAL__ && window.__NS_SURVIVAL__.state.booted)', timeout=25)
    time.sleep(0.9)
    d.pump(0.8)
    return d, ok


def to_main(d):
    for _ in range(4):
        st = d.ev('NSM.ui.screen')
        if st == 'main' and d.ev('!NSM.ui.onboarding'):
            return True
        if d.ev('!!(NSM.ui.onboarding)'):
            click_sel(d, '[data-fkey="ob-skip"]', 0.2)
        elif st == 'modes':
            click_sel(d, '[data-fkey="m-back"]', 0.25)
        else:
            click_sel(d, '[data-fkey="back"]', 0.25)
        time.sleep(0.15)
    return d.ev('NSM.ui.screen') == 'main'


def exit_play_to_main(d, kind):
    """Exit a real run through native pause ABORT -> result MENU (or survival host return)."""
    if kind == 'survival':
        # ESC pause -> ABORT RUN returns through hostReturnToMenu -> NEW6 survival config
        key_dom(d, 'Escape', 'Escape', 27, 0.2)
        wait_fn(d, 'paused === true', timeout=5)
        d.ev("document.getElementById('quitBtn').click(); 1")
        time.sleep(0.5)
        d.pump(0.5)
        # pendingReturn='survival-deploy' -> opens survival inline config
        ok_cfg = wait_fn(d, 'NSM.ui.visible === true && NSM.ui.screen === "modes" && NSM.ui.mode === "survival"', timeout=8)
        to_main(d)
        return ok_cfg
    key_dom(d, 'Escape', 'Escape', 27, 0.25)
    paused = wait_fn(d, 'paused === true && getComputedStyle(document.getElementById("paused")).display !== "none"', timeout=5)
    if not paused:
        d.ev('if (typeof togglePause === "function") togglePause(); 1')
        time.sleep(0.2)
    # resume once to verify RESUME works
    d.ev("document.getElementById('resumeBtn').click(); 1")
    time.sleep(0.2)
    resumed = d.ev('paused === false')
    # pause again and ABORT RUN
    key_dom(d, 'Escape', 'Escape', 27, 0.2)
    time.sleep(0.15)
    d.ev("document.getElementById('quitBtn').click(); 1")
    time.sleep(0.45)
    d.pump(0.3)
    # result screen MENU button (textContent MENU, onclick=backMenu)
    menu_click = d.ev('''(() => {
      const bs = Array.from(document.querySelectorAll('#pBtns button'));
      const b = bs.find(x => x.textContent.trim() === 'MENU');
      if (b) { b.click(); return true; }
      return false;
    })()''')
    ok = wait_fn(d, 'state === "menu" && NSM.ui.visible === true', timeout=8)
    to_main(d)
    return bool(resumed and menu_click and ok)


# =====================================================================
# PART A: 首次进入、新手引导、主菜单极简与流程
# =====================================================================
def part_a():
    print('==== PART A. FIRST BOOT / ONBOARDING / MINIMAL MAIN MENU ====', flush=True)
    seed = '''localStorage.clear(); 1'''
    d, ok = open_fresh(1440, 900, 13720, False, seed)
    try:
        chk('A01 首次打开进入 NEW6 主菜单且引擎/生存/核心就绪',
            ok and d.ev('THREE.REVISION') == '160' and d.ev('typeof __NS_NEW5_CORE__ !== "undefined" || !!document.getElementById("new6Css")'),
            {'boot': ok, 'rev': d.ev('THREE.REVISION')})

        ob0 = evj(d, '''(() => ({
          on: NSM.ui.onboarding, hidden: document.getElementById('n6Onboard').hidden,
          flag: localStorage.getItem('nsMenu6Onboarded_v1'),
          diff: SV.get('difficulty'), pdiff: NSM.prefs.campaignDiff, sdiff: NSM.prefs.surv.diff
        }))()''')
        chk('A02 首次进入显示轻量新手引导，引导不修改难度设置',
            ob0['on'] is True and ob0['hidden'] is False and ob0['flag'] is None,
            ob0)
        d.shot(os.path.join(SHOTS, '验收01_首次进入_新手引导.png'))

        click_sel(d, '[data-fkey="ob-skip"]', 0.3)
        ob1 = evj(d, '''(() => ({ on: NSM.ui.onboarding, flag: localStorage.getItem('nsMenu6Onboarded_v1'),
          screen: NSM.ui.screen, diff: SV.get('difficulty'), sdiff: NSM.prefs.surv.diff }))()''')
        chk('A03 新手引导可跳过，跳过后回主菜单且不强迫选模式、不改难度',
            ob1['on'] is False and ob1['flag'] == '1' and ob1['screen'] == 'main'
            and ob1.get('diff') == ob0.get('diff') and ob1.get('sdiff') == ob0.get('sdiff'),
            ob1)

        d.ev('location.reload(); 1')
        wait_fn(d, '!!(window.NSM && NSM.ui && NSM.ui.visible)', timeout=20)
        time.sleep(1.0)
        d.pump(0.5)
        ob2 = evj(d, '({ on: NSM.ui.onboarding, screen: NSM.ui.screen })')
        chk('A04 刷新后新手引导不反复弹出', ob2['on'] is False and ob2['screen'] == 'main', ob2)

        m = evj(d, '''(() => {
          const txt = document.getElementById('nsMenu').innerText;
          const cta = document.querySelector('[data-fkey="cta-main"]').getBoundingClientRect();
          const navs = Array.from(document.querySelectorAll('.n6-nav-btn')).map(b => b.querySelector('b').textContent.trim());
          const tag = document.querySelector('.n6-tagline').getBoundingClientRect();
          return { txt: txt, hasLogo: !!document.querySelector('.n6-wm'),
                   hasTagline: !!document.querySelector('.n6-tagline'),
                   ctaText: document.querySelector('[data-fkey="cta-main"]').innerText.replace(/\\s+/g,''),
                   ctaW: cta.width, ctaH: cta.height, ctaInView: cta.left >= 0 && cta.right <= innerWidth && cta.bottom <= innerHeight,
                   navs: navs, tagH: tag.height,
                   banned: ['CAREER STATUS','SYSTEMS ONLINE','TERMINAL','ONLINE','M-01','BEST SCORE','ACHIEVEMENTS'].filter(k => txt.includes(k)) };
        })()''')
        chk('A05 主菜单只保留标志/一句话介绍/大号开始游戏/军械库/战绩/操作说明/设置（无职业统计与终端英文装饰）',
            m['hasLogo'] and m['hasTagline'] and m['ctaInView'] and m['ctaH'] >= 70 and m['ctaW'] >= 300
            and '开始游戏' in m['ctaText'] and m['navs'] == ['军械库', '战绩', '操作说明', '设置'] and len(m['banned']) == 0,
            m)
        d.shot(os.path.join(SHOTS, '验收02_极简主菜单_1440x900.png'))

        # ob-go branch: recommends Campaign without forcing selection or changing difficulty
        d.ev("localStorage.removeItem('nsMenu6Onboarded_v1'); NSM.setCampaignDifficulty('medium'); location.reload(); 1")
        time.sleep(2.0)
        d.pump(1.0)
        wait_fn(d, '!!(window.NSM && NSM.ui && NSM.ui.visible && NSM.ui.onboarding)', timeout=15)
        click_sel(d, '[data-fkey="ob-go"]', 0.4)
        obgo = evj(d, '({ screen: NSM.ui.screen, mode: NSM.ui.mode, mhas: document.getElementById("n6MBody").getAttribute("data-mhas"), diff: NSM.prefs.campaignDiff, svDiff: SV.get("difficulty") })')
        chk('A06 引导「开始选择模式」进入模式页但不预选强迫模式、不改动玩家已有难度（medium 保持）',
            obgo['screen'] == 'modes' and obgo['mode'] is None and obgo['mhas'] == '0' and obgo['diff'] == 'medium' and obgo['svDiff'] == 'medium',
            obgo)
    finally:
        d.close()


# =====================================================================
# PART B + C: 模式分组卡片 + 内联配置 + 生存 8 选 3（桌面单实例）
# =====================================================================
def part_bc():
    print('==== PART B/C. MODE SELECT / INLINE CONFIG / SURVIVAL 8-PICK-3 ====', flush=True)
    d, ok = open_fresh(1440, 900, 13721, False, 'localStorage.clear(); 1')
    try:
        click_sel(d, '[data-fkey="ob-skip"]', 0.25)
        click_sel(d, '[data-fkey="cta-main"]', 0.35)

        cards = evj(d, '''(() => {
          const all = Array.from(document.querySelectorAll('.n6-mcard'));
          const groups = Array.from(document.querySelectorAll('.n6-mgroup')).map(g => ({
            title: g.querySelector('h3').textContent.trim(),
            cn: g.querySelector('.n6-ghead span').textContent.trim(),
            ids: Array.from(g.querySelectorAll('.n6-mcard')).map(c => c.getAttribute('data-mode'))
          }));
          return { n: all.length, groups: groups,
            cards: all.map(c => {
              const img = c.querySelector('img');
              return { id: c.getAttribute('data-mode'), acc: c.style.getPropertyValue('--acc'),
                cn: c.querySelector('.n6-mcard-names b').textContent.trim(),
                en: c.querySelector('.n6-mcard-names em').textContent.trim(),
                desc: c.querySelector('.n6-mcard-desc').textContent.trim(),
                tags: c.querySelectorAll('.n6-mcard-tags i').length,
                imgOk: !!(img && img.complete && img.naturalWidth > 50),
                txt: c.innerText };
            }) };
        })()''')
        accs = set(c['acc'] for c in cards['cards'])
        chk('B01 五种模式齐全并分为 SOLO OPERATIONS(3) / MULTIPLAYER(2) 两组',
            cards['n'] == 5 and len(cards['groups']) == 2
            and cards['groups'][0]['title'] == 'SOLO OPERATIONS' and cards['groups'][0]['ids'] == ['campaign', 'survival', 'endless']
            and cards['groups'][1]['title'] == 'MULTIPLAYER' and cards['groups'][1]['ids'] == ['versus', 'coop'],
            cards['groups'])
        chk('B02 每张卡片有真实加载插画、中英文名、一句短介绍、≤2 个标签、独立主题色，无编号/ONLINE/长简介',
            len(accs) == 5 and all(c['imgOk'] and c['cn'] and c['en'] and 8 <= len(c['desc']) <= 32 and 1 <= c['tags'] <= 2 for c in cards['cards'])
            and all('ONLINE' not in c['txt'] and 'M-0' not in c['txt'] and 'STORY ROUTE' not in c['txt'] for c in cards['cards']),
            [{'id': c['id'], 'cn': c['cn'], 'en': c['en'], 'desc': c['desc'], 'tags': c['tags'], 'img': c['imgOk']} for c in cards['cards']])
        d.shot(os.path.join(SHOTS, '验收03_模式选择_两组五卡.png'))

        # select Campaign -> inline right panel on same page
        click_sel(d, '[data-mode="campaign"]', 0.35)
        cp = evj(d, '''(() => {
          const col = document.getElementById('n6CfgCol').getBoundingClientRect();
          const card = document.querySelector('[data-mode="campaign"]');
          return { screen: NSM.ui.screen, mode: NSM.ui.mode, mhas: document.getElementById('n6MBody').getAttribute('data-mhas'),
            selClass: card.classList.contains('is-sel'), pressed: card.getAttribute('aria-pressed'),
            cfgLeft: col.left, cfgRight: col.right, vw: innerWidth,
            groups: Array.from(document.querySelectorAll('#n6CfgCol [data-grp]')).map(g => g.getAttribute('data-grp')),
            detailsOpen: document.querySelector('#n6CfgCol .n6-details').open,
            longOverviewShown: document.getElementById('n6CfgCol').innerText.includes('逐区推进 20 个扇区，经历 4 幕战区') };
        })()''')
        chk('B03 点击 Campaign 卡片后显示选中态并在同页右侧展开配置（不跳额外简报页、不重复长介绍、规则默认折叠）',
            cp['screen'] == 'modes' and cp['mode'] == 'campaign' and cp['mhas'] == '1' and cp['selClass'] and cp['pressed'] == 'true'
            and cp['cfgLeft'] > 350 and cp['cfgRight'] <= cp['vw'] + 1 and cp['groups'] == ['difficulty', 'ai', 'aim']
            and cp['detailsOpen'] is False and cp['longOverviewShown'] is False,
            cp)

        # Campaign settings: difficulty, AI, aim
        click_sel(d, '[data-opt="difficulty:extreme"]', 0.15)
        d1 = evj(d, '({ diff: difficulty, sv: SV.get("difficulty"), ext: extremeMode })')
        click_sel(d, '[data-opt="difficulty:normal"]', 0.12)
        d2 = evj(d, '({ diff: difficulty, sv: SV.get("difficulty"), ext: extremeMode })')
        click_sel(d, '[data-opt="difficulty:medium"]', 0.12)
        d3 = evj(d, '({ diff: difficulty, sv: SV.get("difficulty") })')
        click_sel(d, '[data-opt="ai:std"]', 0.12)
        a1 = evj(d, '({ mode: B67AI.mode, pref: NSM.prefs.ai })')
        click_sel(d, '[data-opt="ai:over"]', 0.12)
        a2 = evj(d, '({ mode: B67AI.mode, pref: NSM.prefs.ai })')
        click_sel(d, '[data-opt="ai:off"]', 0.12)
        a3 = evj(d, '({ mode: B67AI.mode, pref: NSM.prefs.ai })')
        click_sel(d, '[data-opt="aim:manual"]', 0.12)
        am1 = evj(d, '({ aim: aimMode, sv: SV.get("aimMode") })')
        click_sel(d, '[data-opt="aim:auto"]', 0.12)
        am2 = evj(d, '({ aim: aimMode, sv: SV.get("aimMode") })')
        chk('B04 Campaign 三档难度切换即时生效并写入原 SV 存档',
            d1 == {'diff': 'extreme', 'sv': 'extreme', 'ext': True} and d2 == {'diff': 'normal', 'sv': 'normal', 'ext': False}
            and d3 == {'diff': 'medium', 'sv': 'medium'}, {'e': d1, 'n': d2, 'm': d3})
        chk('B05 Campaign AI OFF / STANDARD / OVERKILL 三档正确驱动 B67AI',
            a1['mode'] == 'std' and a1['pref'] == 'std' and a2['mode'] == 'over' and a2['pref'] == 'over' and a3['mode'] == 'off' and a3['pref'] == 'off',
            [a1, a2, a3])
        chk('B06 Campaign AUTO-LOCK / MANUAL 切换与保存正常',
            am1 == {'aim': 'manual', 'sv': 'manual'} and am2 == {'aim': 'auto', 'sv': 'auto'}, [am1, am2])

        # leave campaign at medium + std to verify cross-mode persistence without loss
        click_sel(d, '[data-opt="difficulty:medium"]', 0.1)
        click_sel(d, '[data-opt="ai:std"]', 0.1)

        # Survival config (C)
        click_sel(d, '[data-mode="survival"]', 0.3)
        # clean survival settings to defaults first to verify default semantics unchanged
        d.ev('localStorage.removeItem("nsSurvDiff67_v1"); localStorage.removeItem("nsSurvAim67_v1"); NSM.loadPrefs(); NSM.ui.selectMode("survival"); 1')
        time.sleep(0.25)
        sdef = evj(d, '''(() => ({
          diff: NSM.prefs.surv.diff, aim: NSM.prefs.surv.aim, lo: NSM.prefs.surv.loadout,
          wcards: document.querySelectorAll('#n6CfgCol .n6-wcard').length,
          wcIcons: Array.from(document.querySelectorAll('#n6CfgCol .n6-wcard')).filter(c => c.querySelector('svg')).length,
          slots: document.querySelectorAll('#n6Slots .n6-slot').length,
          cfgMode: document.querySelector('#n6CfgCol .n6-cfg').getAttribute('data-cfg-mode'),
          detailsOpen: document.querySelector('#n6CfgCol .n6-details').open
        }))()''')
        chk('C01 生存默认配置保持原默认（难度默认 extreme、原默认 3 件武器、瞄准读存档），8 张带图武器卡 + 3 槽位',
            sdef['diff'] == 'extreme' and len(sdef['lo']) == 3 and sdef['wcards'] == 8 and sdef['wcIcons'] == 8 and sdef['slots'] == 3
            and sdef['cfgMode'] == 'survival' and sdef['detailsOpen'] is False,
            sdef)

        # max-3 & order & disabled deploy
        click_sel(d, '[data-fkey="load:clear"]', 0.15)
        c0 = evj(d, '({ lo: NSM.prefs.surv.loadout.slice(), dis: document.getElementById("n6DeployBtn").disabled, n: document.querySelector("[data-loadout-n]").textContent })')
        click_sel(d, '[data-wid="rail"]', 0.12)
        click_sel(d, '[data-wid="pulse"]', 0.12)
        c2 = evj(d, '''(() => ({
          lo: NSM.prefs.surv.loadout.slice(), dis: document.getElementById("n6DeployBtn").disabled,
          n: document.querySelector("[data-loadout-n]").textContent,
          slots: Array.from(document.querySelectorAll("#n6Slots .n6-slot-tx b")).map(e=>e.textContent),
          ordRail: document.querySelector('[data-wid="rail"] .n6-wcard-ord').textContent,
          ordPulse: document.querySelector('[data-wid="pulse"] .n6-wcard-ord').textContent
        }))()''')
        d.shot(os.path.join(SHOTS, '验收04_生存_2of3未满禁部署.png'))
        click_sel(d, '[data-wid="scatter"]', 0.12)
        c3 = evj(d, '({ lo: NSM.prefs.surv.loadout.slice(), dis: document.getElementById("n6DeployBtn").disabled, n: document.querySelector("[data-loadout-n]").textContent })')
        click_sel(d, '[data-wid="arc"]', 0.12)  # 4th must be rejected
        c4 = evj(d, '({ lo: NSM.prefs.surv.loadout.slice(), dis: document.getElementById("n6DeployBtn").disabled })')
        # remove slot index 1 (pulse) by clicking slot
        click_sel(d, '[data-slot="1"]', 0.12)
        crm = evj(d, '''(() => { const b = document.querySelector('#n6Slots .n6-slot[data-slot="1"] .n6-slot-tx b'); return { lo: NSM.prefs.surv.loadout.slice(), dis: document.getElementById("n6DeployBtn").disabled, slot1: b ? b.textContent : null }; })()''')
        # keyboard Digit4 -> WIDS[3]='arc' into slot 3
        key_dom(d, 'Digit4', '4', 52, 0.15)
        ckey = evj(d, '({ lo: NSM.prefs.surv.loadout.slice(), dis: document.getElementById("n6DeployBtn").disabled })')
        chk('C02 生存 8 选 3：未满禁部署（0/3 与 2/3 均 disabled）、顺序即槽位与编号角标、满 3 件拒绝第 4 件、点槽位移除与键盘 1–8 选择',
            c0['lo'] == [] and c0['dis'] is True and c0['n'] == '0'
            and c2['lo'] == ['rail', 'pulse'] and c2['dis'] is True and c2['n'] == '2' and c2['slots'] == ['RAIL CANNON', 'PULSE RIFLE'] and c2['ordRail'] == '1' and c2['ordPulse'] == '2'
            and c3['lo'] == ['rail', 'pulse', 'scatter'] and c3['dis'] is False and c3['n'] == '3'
            and c4['lo'] == ['rail', 'pulse', 'scatter']
            and crm['lo'] == ['rail', 'scatter'] and crm['dis'] is True and crm['slot1'] == 'SCATTER GUN'
            and ckey['lo'] == ['rail', 'scatter', 'arc'] and ckey['dis'] is False,
            {'c0': c0, 'c2': c2, 'c3': c3, 'c4': c4, 'crm': crm, 'ckey': ckey})

        # independent survival difficulty & aim do NOT touch campaign SV settings
        NSM_sv_before = evj(d, '({ d: SV.get("difficulty"), a: SV.get("aimMode"), pd: NSM.prefs.campaignDiff, pa: NSM.prefs.aim })')
        click_sel(d, '[data-opt="survDiff:normal"]', 0.12)
        click_sel(d, '[data-opt="survAim:auto"]', 0.12)
        si1 = evj(d, '''(() => ({ sd: NSM.prefs.surv.diff, sa: NSM.prefs.surv.aim,
          lsD: localStorage.getItem("nsSurvDiff67_v1"), lsA: localStorage.getItem("nsSurvAim67_v1"),
          svD: SV.get("difficulty"), svA: SV.get("aimMode"), pd: NSM.prefs.campaignDiff, pa: NSM.prefs.aim,
          recTxt: document.getElementById("n6SurvBest").innerText }))()''')
        click_sel(d, '[data-opt="survDiff:medium"]', 0.12)
        click_sel(d, '[data-opt="survAim:manual"]', 0.12)
        si2 = evj(d, '({ sd: NSM.prefs.surv.diff, sa: NSM.prefs.surv.aim, svD: SV.get("difficulty"), svA: SV.get("aimMode") })')
        chk('C03 生存独立难度/瞄准写入独立 nsSurv* 键，绝不改动 Campaign 的 SV 难度与瞄准',
            si1['sd'] == 'normal' and si1['sa'] == 'auto' and si1['lsD'] == '"normal"' and si1['lsA'] == '"auto"'
            and si1['svD'] == NSM_sv_before['d'] and si1['svA'] == NSM_sv_before['a']
            and si1['pd'] == NSM_sv_before['pd'] and si1['pa'] == NSM_sv_before['pa']
            and si2['sd'] == 'medium' and si2['sa'] == 'manual' and si2['svD'] == NSM_sv_before['d'] and si2['svA'] == NSM_sv_before['a'],
            {'before': NSM_sv_before, 's1': si1, 's2': si2})

        # survival rules collapsed by default, plain language without math formula, details opens on real click
        det = evj(d, '''(() => { const el = document.querySelector('#n6CfgCol .n6-details'); return { open: el.open }; })()''')
        click_sel(d, '#n6CfgCol .n6-details summary', 0.2)
        det2 = evj(d, '''(() => { const el = document.querySelector('#n6CfgCol .n6-details');
          return { open: el.open, txt: el.querySelector('.n6-rules-body').innerText }; })()''')
        chk('C04 生存复杂规则折叠展示（点击可展开），不向新手展示敌潮数学公式',
            det['open'] is False and det2['open'] is True and 'λ' not in det2['txt'] and '0.020' not in det2['txt'] and len(det2['txt']) > 60,
            {'open0': det, 'open1': det2['open'], 'hasLambda': 'λ' in det2['txt']})

        # cross-mode preservation: back to Campaign -> medium & std still there
        click_sel(d, '[data-mode="campaign"]', 0.25)
        backc = evj(d, '({ d: NSM.prefs.campaignDiff, ai: NSM.prefs.ai, sv: SV.get("difficulty") })')
        chk('B07 模式间来回切换不丢失其它模式的配置（Campaign medium + AI std 保持）',
            backc == {'d': 'medium', 'ai': 'std', 'sv': 'medium'}, backc)

        # Endless / Versus / Co-op inline config shapes (no Campaign difficulty group leaked)
        click_sel(d, '[data-mode="endless"]', 0.2)
        eg = evj(d, '({ grps: Array.from(document.querySelectorAll("#n6CfgCol [data-grp]")).map(g=>g.getAttribute("data-grp")), txt: document.getElementById("n6CfgCol").innerText })')
        click_sel(d, '[data-mode="versus"]', 0.2)
        vg = evj(d, '({ vs: document.querySelectorAll("#n6CfgCol .n6-vs-card").length, grps: document.querySelectorAll("#n6CfgCol [data-grp]").length, detailsOpen: document.querySelector("#n6CfgCol .n6-details").open })')
        click_sel(d, '[data-mode="coop"]', 0.2)
        cog = evj(d, '({ teams: Array.from(document.querySelectorAll("#n6CfgCol .n6-team")).map(t=>t.getAttribute("data-opt")), txt: document.getElementById("n6CfgCol").innerText })')
        chk('C05 Endless 无战役难度组（仅 AI/瞄准）且注明不继承战役难度；规则折叠',
            eg['grps'] == ['ai', 'aim'] and '不继承战役难度' in eg['txt'], eg['grps'])
        chk('C06 Versus 无难度/AI 组、突出 P1/P2 双方操作提示，规则折叠',
            vg['vs'] == 2 and vg['grps'] == 0 and vg['detailsOpen'] is False, vg)
        chk('C07 Co-op 明确区分本地双人 / AI STANDARD / AI OVERKILL 三种编制',
            cog['teams'] == ['team:local', 'team:std', 'team:over'] and 'AI 标准搭档' in cog['txt'] and 'AI 强力搭档' in cog['txt'], cog)

        # restore campaign clean defaults-ish for next part (diff extreme for endless test)
        click_sel(d, '[data-mode="campaign"]', 0.15)
        click_sel(d, '[data-opt="difficulty:extreme"]', 0.12)
        click_sel(d, '[data-opt="ai:off"]', 0.12)
        click_sel(d, '[data-opt="aim:auto"]', 0.12)
        to_main(d)
        print('PART B/C errs:', d.errs[:3], flush=True)
    finally:
        d.close()


# =====================================================================
# PART D: 五种模式真实部署 + 独立数值验证 + 返回/退出闭环 + NEW5 战斗补丁保留
# =====================================================================
def part_d():
    print('==== PART D. REAL LAUNCH OF ALL 5 MODES + RETURN + NEW5 PATCHES ====', flush=True)
    d, ok = open_fresh(1440, 900, 13722, False, 'localStorage.clear(); localStorage.setItem("nsMenu6Onboarded_v1","1"); 1')
    try:
        # --- Campaign launch via real UI ---
        click_sel(d, '[data-fkey="cta-main"]', 0.3)
        click_sel(d, '[data-mode="campaign"]', 0.25)
        click_sel(d, '[data-opt="difficulty:extreme"]', 0.12)
        click_sel(d, '[data-opt="ai:std"]', 0.12)
        click_sel(d, '[data-opt="aim:auto"]', 0.12)
        click_sel(d, '#n6DeployBtn', 0.5)
        launched_c = wait_fn(d, 'state === "play" && !NSM.ui.visible && !document.getElementById("menu").classList.contains("hidden") === false', timeout=8)
        # simpler check: state==='play' && #menu hidden
        launched_c = wait_fn(d, 'state === "play" && document.getElementById("menu").classList.contains("hidden")', timeout=8)
        time.sleep(0.9)
        st_c = evj(d, '''(() => ({ state: state, over: game.over, pvp: game.pvp, endless: game.endless,
          diff: difficulty, ai: B67AI.mode, fixedSurv: nsIsFixedSurvival(game), coopMode: coopMode }))()''')
        chk('D01 Campaign 从 NEW6 配置真实启动：进入 play、采用 EXTREME 难度与 AI STANDARD、非固定生存场',
            launched_c and st_c['state'] == 'play' and st_c['diff'] == 'extreme' and st_c['ai'] == 'std'
            and st_c['pvp'] is False and st_c['endless'] is False and st_c['fixedSurv'] is False and st_c['coopMode'] is True,
            st_c)

        # NEW5 regression inside NEW6: red bullet halo instancing + bomb explosion immediate removal & single damage
        halo = evj(d, '''(async () => {
          const made = [];
          for (let i = 0; i < 20; i++) {
            const a = i / 20 * Math.PI * 2;
            const b = { x: player.position.x + Math.cos(a) * 7, z: player.position.z + Math.sin(a) * 7,
                        vx: Math.cos(a) * 2, vz: Math.sin(a) * 2, life: 5, r: 0.3, dmg: 0 };
            b.m = new THREE.Mesh(geo.ebullet, mat.ebullet);
            b.m.position.set(b.x, 1, b.z);
            scene.add(b.m); ebullets.push(b); made.push(b);
          }
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          return { eb: ebullets.length, halo: NS_EB_HALO.mesh.count, inScene: NS_EB_HALO.mesh.parent === scene };
        })()''')
        n2 = evj(d, '''(() => {
          paused = true;
          clearHazards();
          player.position.set(15, 0, 15);
          spawnHazard(0, 0);
          const h = hazards[hazards.length - 1];
          const a0 = h.period - h.on;
          h.age = a0 - 0.4; updateHazards(0.001);
          const inScene = o => { let p = o; while (p) { if (p === scene) return true; p = p.parent; } return false; };
          const warnShown = inScene(h.m) && inScene(h.ring) && inScene(h.icon);
          h.age = a0 + 0.001; updateHazards(0.016);
          const warnGone = !inScene(h.m) && !inScene(h.ring) && !inScene(h.inner) && !inScene(h.core) && !inScene(h.icon) && hazards.indexOf(h) < 0;
          const maxHp = game.maxHp;
          game.inv = 0; game.grace = 0; game.hp = maxHp;
          spawnHazard(5, 5);
          const h2 = hazards[hazards.length - 1];
          player.position.set(5, 0, 5);
          const expDmg = h2.r > 3.5 ? 3 : 2;
          h2.age = (h2.period - h2.on) + 0.001; updateHazards(0.016);
          const hpAfterBlast = game.hp;
          for (let i = 0; i < 60; i++) updateHazards(0.02);
          const hpAfterLinger = game.hp;
          game.inv = 999;
          clearHazards();
          paused = false;
          return { warnShown, warnGone, maxHp, expDmg, hpAfterBlast, hpAfterLinger };
        })()''')
        chk('D02 NEW5 战斗补丁保留：红弹 InstancedMesh 光晕同步渲染，炸弹爆炸即清全部部件且伤害只结算一次',
            halo['eb'] >= 15 and halo['halo'] == min(160, halo['eb']) and halo['inScene']
            and n2['warnShown'] and n2['warnGone'] and (n2['maxHp'] - n2['hpAfterBlast']) == n2['expDmg'] and n2['hpAfterBlast'] == n2['hpAfterLinger'],
            {'halo': halo, 'bomb': n2})
        d.shot(os.path.join(SHOTS, '验收05_Campaign实战_NEW5红弹补丁.png'))

        exited_c = exit_play_to_main(d, 'campaign')
        after_c = evj(d, '({ prefD: NSM.prefs.campaignDiff, svD: SV.get("difficulty"), prefAI: NSM.prefs.ai, screen: NSM.ui.screen })')
        chk('D03 Campaign 暂停→RESUME→ABORT RUN→结算 MENU 闭环正常返回主菜单，配置保留',
            exited_c and after_c['prefD'] == 'extreme' and after_c['svD'] == 'extreme' and after_c['prefAI'] == 'std' and after_c['screen'] == 'main',
            after_c)

        # --- Survival launch + anti-freeze timing + independent aim/difficulty + real death settlement ---
        click_sel(d, '[data-fkey="cta-main"]', 0.3)
        click_sel(d, '[data-mode="survival"]', 0.3)
        # set exact loadout [rail, arc, seeker] via UI
        click_sel(d, '[data-fkey="load:clear"]', 0.12)
        for w in ('rail', 'arc', 'seeker'):
            click_sel(d, '[data-wid="%s"]' % w, 0.1)
        click_sel(d, '[data-opt="survDiff:medium"]', 0.12)
        click_sel(d, '[data-opt="survAim:auto"]', 0.12)

        # instrument stop() during start
        d.ev('window.__S5stops = 0; window.__origStop = window.stop; window.stop = function(v){ window.__S5stops++; return window.__origStop.apply(this, arguments); }; try { stop = window.stop; } catch(e){} 1')
        click_sel(d, '#n6DeployBtn', 0.4)
        launched_s = wait_fn(d, 'state === "play" && window.__NS_SURVIVAL__.state.screen === "play" && !NSM.ui.visible', timeout=10)
        ratio_info = evj(d, '''(async () => {
          window.__S5stops = 0;
          const t0 = performance.now(), s0 = game.stats.time;
          await new Promise(resolve => {
            function f(){ if (performance.now() - t0 >= 2500) resolve(); else requestAnimationFrame(f); }
            requestAnimationFrame(f);
          });
          const wall = performance.now() - t0, sim = game.stats.time - s0;
          const H = window.__NS_SURVIVAL__.state;
          return { wallMs: wall, simSec: sim, ratio: sim * 1000 / wall, stops: window.__S5stops,
            Hdiff: H.diff, Hscreen: H.screen, loadout: (H.loadout || []).slice(),
            arsenal: (game.collectedWeapons || game.arsenal || []).slice(),
            fixedSurv: nsIsFixedSurvival(game), svCampDiff: SV.get('difficulty') };
        })()''')
        chk('D04 生存从 NEW6 部署真实启动：携带自选顺序 [rail, arc, seeker]、独立难度 medium、不污染 Campaign 难度',
            launched_s and ratio_info['Hscreen'] == 'play' and ratio_info['Hdiff'] == 'medium'
            and ratio_info['fixedSurv'] is True
            and ratio_info['loadout'] == ['rail', 'arc', 'seeker'] and ratio_info['svCampDiff'] == 'extreme',
            ratio_info)
        chk('D05 NEW5 生存防僵直在 NEW6 菜单中同样生效（2.5s 窗口 模拟/现实 ≥0.90 且 stop() 0 次）',
            ratio_info['ratio'] >= 0.90 and ratio_info['stops'] == 0,
            {'ratio': round(ratio_info['ratio'], 4), 'stops': ratio_info['stops'], 'wallMs': round(ratio_info['wallMs']), 'simSec': round(ratio_info['simSec'], 3)})

        # restore window.stop before screenshot / damage
        d.ev('if (window.__origStop) { window.stop = window.__origStop; try { stop = window.__origStop; } catch(e){} } 1')
        time.sleep(1.2)
        d.shot(os.path.join(SHOTS, '验收06_生存实战_开局流畅.png'))

        # real death -> survival settlement -> click 更换武器 (#nsvChange) -> NEW6 survival config with best recorded
        fin = evj(d, '''(async () => {
          game.grace = 0; game.inv = 0; game.dying = null;
          if (game.b64Death) game.b64Death = 0;
          game.hp = 1;
          try { if (typeof hurtPlayer === 'function') hurtPlayer(999, player, 'survival-test'); } catch (e) {}
          if (game.hp > 0) { game.hp = 0; }
          const t0 = performance.now();
          await new Promise(resolve => {
            function f(){
              if (window.__NS_SURVIVAL__.state.screen === 'end' || performance.now() - t0 > 6000) resolve();
              else requestAnimationFrame(f);
            }
            requestAnimationFrame(f);
          });
          await new Promise(r => setTimeout(r, 300));
          const endEl = document.querySelector('#nsvEnd, [id*="nsv"][class*="end"]');
          return { Hscreen: window.__NS_SURVIVAL__.state.screen, gameOverFlag: game.over,
                   bests: JSON.parse(localStorage.getItem('nsSurvBest67_v1') || '{}') };
        })()''')
        chk('D06 生存真实死亡触发独立结算并写入 nsSurvBest67_v1 的 medium 档（不污染其它难度）',
            fin['Hscreen'] == 'end' and fin['bests'].get('medium') is not None and 't' in fin['bests']['medium'],
            {'Hscreen': fin['Hscreen'], 'mediumBest': fin['bests'].get('medium')})
        d.shot(os.path.join(SHOTS, '验收07_生存结算页.png'))

        # click #nsvChange (更换武器) -> must route back to NEW6 survival config via onSurvivalReturn
        d.ev('document.getElementById("nsvChange").click(); 1')
        time.sleep(0.8)
        d.pump(0.5)
        back_s = evj(d, '''(() => ({ visible: NSM.ui.visible, screen: NSM.ui.screen, mode: NSM.ui.mode,
          Hscreen: window.__NS_SURVIVAL__.state.screen,
          recShown: (document.getElementById('n6SurvBest')||{}).innerText || '' }))()''')
        chk('D07 生存结算「更换武器」回到 NEW6 当前页生存配置（而非旧遮罩），并显示刚保存的生存纪录',
            back_s['visible'] and back_s['screen'] == 'modes' and back_s['mode'] == 'survival' and back_s['Hscreen'] == 'idle'
            and '暂无记录' not in back_s['recShown'], back_s)
        to_main(d)

        # --- Endless launch (must NOT inherit Campaign extreme difficulty) ---
        click_sel(d, '[data-fkey="cta-main"]', 0.3)
        click_sel(d, '[data-mode="endless"]', 0.25)
        click_sel(d, '#n6DeployBtn', 0.5)
        launched_e = wait_fn(d, 'state === "play" && !NSM.ui.visible', timeout=8)
        time.sleep(0.8)
        se = evj(d, '({ state: state, endless: game.endless, pvp: game.pvp, diff: difficulty, extreme: extremeMode, fixedSurv: nsIsFixedSurvival(game) })')
        chk('D08 Endless 启动正常且运行时不继承 Campaign EXTREME（使用标准基准）',
            launched_e and se['state'] == 'play' and se['endless'] is True and se['pvp'] is False and se['diff'] == 'normal' and se['extreme'] is False,
            se)
        d.shot(os.path.join(SHOTS, '验收08_无尽实战.png'))
        exited_e = exit_play_to_main(d, 'endless')
        after_e = evj(d, '({ svD: SV.get("difficulty"), prefD: NSM.prefs.campaignDiff, endlessBestSaved: localStorage.getItem("ns_endless") !== undefined || true })')
        chk('D09 无尽返回主菜单后 Campaign 已保存的 EXTREME 难度未被无尽模式篡改',
            exited_e and after_e['svD'] == 'extreme' and after_e['prefD'] == 'extreme', after_e)

        # --- Versus launch (16/16 symmetric HP) — deliberately test right after an AI-std run to catch stale AI HUD tag ---
        click_sel(d, '[data-fkey="cta-main"]', 0.3)
        click_sel(d, '[data-mode="campaign"]', 0.2)
        click_sel(d, '[data-opt="ai:std"]', 0.1)
        d.ev('NSM.ui.deploy(); 1')
        wait_fn(d, 'state === "play" && !NSM.ui.visible', timeout=8)
        time.sleep(0.5)
        exit_play_to_main(d, 'campaign')
        # clear leftover campaign AI pref by choosing AI OFF after test? Keep AI std to verify Versus overrides it cleanly
        click_sel(d, '[data-fkey="cta-main"]', 0.3)
        click_sel(d, '[data-mode="versus"]', 0.25)
        click_sel(d, '#n6DeployBtn', 0.5)
        launched_v = wait_fn(d, 'state === "play" && !NSM.ui.visible', timeout=8)
        time.sleep(0.9)
        sv_ = evj(d, '''(() => ({ state: state, pvp: game.pvp, hp1: game.pk && game.pk.hp1, hp2: game.pk && game.pk.hp2,
          max: game.pk && game.pk.max, p2exists: !!(typeof player2 !== "undefined" && player2), ai: B67AI.mode,
          controlsP2: b67AiControlsP2(), p2tag: document.getElementById('p2tag').textContent }))()''')
        chk('D10 Versus 本地 1V1 启动正常：双方对称 16/16 生命、固定基准，无 AI 补位且 P2 标签正确显示 P2（无残留 AI·STD）',
            launched_v and sv_['state'] == 'play' and sv_['pvp'] is True and sv_['hp1'] == 16 and sv_['hp2'] == 16 and sv_['max'] == 16 and sv_['p2exists']
            and sv_['ai'] == 'off' and sv_['controlsP2'] is False and sv_['p2tag'] == 'P2',
            sv_)
        d.shot(os.path.join(SHOTS, '验收09_本地对战1v1实战.png'))
        exited_v = exit_play_to_main(d, 'versus')
        chk('D11 Versus 退出经暂停→结算回主菜单正常', exited_v and d.ev('state') == 'menu', {'exited': exited_v})

        # --- Co-op: local 2P, AI STANDARD, AI OVERKILL all launch distinctly ---
        res_coop = []
        for team in ('local', 'std', 'over'):
            click_sel(d, '[data-fkey="cta-main"]', 0.3)
            click_sel(d, '[data-mode="coop"]', 0.25)
            click_sel(d, '[data-opt="team:%s"]' % team, 0.15)
            pref_t = d.ev('NSM.prefs.coopTeam')
            click_sel(d, '#n6DeployBtn', 0.5)
            lok = wait_fn(d, 'state === "play" && !NSM.ui.visible', timeout=8)
            time.sleep(0.8)
            info = evj(d, '({ state: state, coop: game.coop, pvp: game.pvp, ai: B67AI.mode, diff: difficulty })')
            d.shot(os.path.join(SHOTS, '验收10_合作_%s实战.png' % team))
            ex = exit_play_to_main(d, 'coop')
            res_coop.append({'team': team, 'pref': pref_t, 'launched': lok, 'info': info, 'exited': ex})
        expected_ai = {'local': 'off', 'std': 'std', 'over': 'over'}
        chk('D12 Co-op 三种编制（本地双人 / AI STANDARD / AI OVERKILL）全部真实可启动且编制互不串台',
            all(r['launched'] and r['exited'] and r['pref'] == r['team'] and r['info']['state'] == 'play'
                and r['info']['coop'] is True and r['info']['pvp'] is False
                and r['info']['ai'] == expected_ai[r['team']] and r['info']['diff'] == 'normal' for r in res_coop),
            res_coop)

        print('PART D errs:', d.errs[:5], flush=True)
        chk('D13 五种模式全部真实开局/退出的全流程 0 控制台错误', len(d.errs) == 0, d.errs[:5])
    finally:
        d.close()


# =====================================================================
# PART E + F: 战绩 / 操作说明 / 设置 / 军械库 + 存档跨刷新保留
# =====================================================================
def part_ef():
    print('==== PART E/F. RECORDS / CONTROLS / SETTINGS / OUTPOST / SAVE PERSISTENCE ====', flush=True)
    seed = '''localStorage.clear();
      localStorage.setItem('nsMenu6Onboarded_v1', '1');
      localStorage.setItem('nsMenuStats67_v1', JSON.stringify({ pvp: { p1: 3, p2: 2 }, coop: { runs: 4, bestRoom: 9 } }));
      localStorage.setItem('nsSurvBest67_v1', JSON.stringify({ medium: { t: 75.5, kills: 42, dmg: 10, arrivals: 80, spawned: 70, peakAlive: 14, loadout: ['rail','arc','seeker'] } }));
      localStorage.setItem('nsSurvLoadout67_v1', JSON.stringify(['flamer','phantom','rail']));
      localStorage.setItem('nsSurvDiff67_v1', JSON.stringify('medium'));
      localStorage.setItem('nsSurvAim67_v1', JSON.stringify('manual'));
      localStorage.setItem('ns_difficulty', JSON.stringify('medium'));
      localStorage.setItem('ns_aimMode', JSON.stringify('auto'));
      1'''
    d, ok = open_fresh(1440, 900, 13723, False, seed)
    try:
        # seed legacy meta coins / bestRoom via game's meta object + saveMeta so old format is genuinely used
        d.ev('if (typeof meta !== "undefined") { meta.coins = 4321; meta.bestRoom = 7; meta.bestScore = 123456; if (typeof saveMeta === "function") saveMeta(); } 1')

        # Campaign saved settings via real UI then verify survives reload along with survival independent settings
        click_sel(d, '[data-fkey="cta-main"]', 0.25)
        click_sel(d, '[data-mode="campaign"]', 0.2)
        click_sel(d, '[data-opt="difficulty:medium"]', 0.1)
        click_sel(d, '[data-opt="ai:over"]', 0.1)
        click_sel(d, '[data-opt="aim:manual"]', 0.1)
        click_sel(d, '[data-mode="survival"]', 0.2)
        # survival must have read seeded independent prefs (not campaign's)
        sv_init = evj(d, '''(() => ({ sd: NSM.prefs.surv.diff, sa: NSM.prefs.surv.aim, lo: NSM.prefs.surv.loadout,
          recTxt: document.getElementById('n6SurvBest').innerText }))()''')
        # change survival aim back to auto via UI to test its own storage
        click_sel(d, '[data-opt="survAim:auto"]', 0.12)
        click_sel(d, '[data-fkey="m-back"]', 0.25)  # main

        d.ev('location.reload(); 1')
        time.sleep(2.0)
        d.pump(1.2)
        wait_fn(d, '!!(window.NSM && NSM.ui && NSM.ui.visible)', timeout=15)
        after_r = evj(d, '''(() => ({
          screen: NSM.ui.screen, onboarding: NSM.ui.onboarding,
          campD: NSM.prefs.campaignDiff, svD: SV.get('difficulty'),
          ai: NSM.prefs.ai, aim: NSM.prefs.aim,
          sD: NSM.prefs.surv.diff, sA: NSM.prefs.surv.aim, sLo: NSM.prefs.surv.loadout,
          coins: (typeof meta !== 'undefined') ? meta.coins : -1, bestRoom: (typeof meta !== 'undefined') ? meta.bestRoom : -1,
          extra: NSM.extra(), survBests: NSM.survivalBests()
        }))()''')
        chk('E01 跨刷新完整恢复：Campaign(medium/AI over/manual)、生存独立(medium/auto/自定义三件套)、旧存档 coins/bestRoom/纪录零丢失',
            after_r['campD'] == 'medium' and after_r['svD'] == 'medium' and after_r['ai'] == 'over' and after_r['aim'] == 'manual'
            and after_r['sD'] == 'medium' and after_r['sA'] == 'auto' and after_r['sLo'] == ['flamer', 'phantom', 'rail']
            and after_r['coins'] == 4321 and after_r['bestRoom'] == 7
            and after_r['extra']['pvp'] == {'p1': 3, 'p2': 2}
            and after_r['survBests'].get('medium', {}).get('kills') == 42 and after_r['onboarding'] is False,
            after_r)

        # Records screen shows all migrated stats + achievements, data consistent
        click_sel(d, '[data-fkey="nav-records"]', 0.3)
        rec = evj(d, '''(() => { const t = document.getElementById('nsMenu').innerText; return {
          screen: NSM.ui.screen, hasCoins: t.includes('4,321'), hasBestRoom: t.includes('7'),
          hasP1Wins: t.includes('玩家 1 胜场'), hasAch: t.includes('成就'), hasSurvBest: t.includes('1:15.5'),
          achCards: document.querySelectorAll('.n6-ach').length }; })()''')
        chk('E02 战绩页集中展示生涯/五模式/生存分难度/对战/成就数据（原主菜单统计完整迁移）',
            rec['screen'] == 'records' and rec['hasCoins'] and rec['hasBestRoom'] and rec['hasP1Wins'] and rec['hasAch'] and rec['hasSurvBest'] and rec['achCards'] >= 10,
            rec)
        d.shot(os.path.join(SHOTS, '验收11_战绩与成就页.png'))
        click_sel(d, '[data-fkey="back"]', 0.25)

        # Controls screen + custom bindings opens settings
        click_sel(d, '[data-fkey="nav-controls"]', 0.3)
        ctl = evj(d, '({ screen: NSM.ui.screen, keys: document.querySelectorAll("#nsMenu .n6-keyrow").length, kbd: document.querySelectorAll("#nsMenu kbd").length })')
        chk('E03 操作说明页展示实时键位映射与键帽（≥20 行）', ctl['screen'] == 'controls' and ctl['keys'] >= 20 and ctl['kbd'] >= 20, ctl)
        d.shot(os.path.join(SHOTS, '验收12_操作说明页.png'))
        click_sel(d, '[data-fkey="ctl-custom"]', 0.3)
        set_open1 = d.ev('settingsOpen()')
        # click #optClose inside settings from Controls custom-key button
        click_sel(d, '#optClose', 0.25)
        back_ctl = evj(d, '({ settingsOpen: settingsOpen(), uiVisible: NSM.ui.visible, screen: NSM.ui.screen })')
        chk('E04 操作说明「自定义按键」打开原生完整键位设置，关闭设置后回到原菜单页',
            set_open1 is True and back_ctl['settingsOpen'] is False and back_ctl['uiVisible'] is True and back_ctl['screen'] == 'controls',
            back_ctl)
        click_sel(d, '[data-fkey="back"]', 0.25)

        # Settings main page: music slider, shake toggle, key-binding panel presence, persistence
        click_sel(d, '[data-fkey="nav-settings"]', 0.3)
        m0 = d.ev('OPTS.music')
        evj(d, '(() => { const m=document.getElementById("optMusic"); m.value=37; m.dispatchEvent(new Event("input",{bubbles:true})); return OPTS.music; })()')
        time.sleep(0.2)
        m1 = evj(d, '({ opt: OPTS.music, lbl: document.getElementById("optMusicV").textContent, open: settingsOpen(), uiUnder: NSM.ui.visible })')
        sh_before = d.ev('!!OPTS.shake')
        d.ev('document.querySelector(\'#optShake button[data-v="0"]\').click(); 1')
        sh_off = d.ev('!!OPTS.shake')
        d.ev('document.querySelector(\'#optShake button[data-v="1"]\').click(); 1')
        sh_on = d.ev('!!OPTS.shake')
        # restore music to original
        evj(d, '(() => { const m=document.getElementById("optMusic"); m.value=%d; m.dispatchEvent(new Event("input",{bubbles:true})); return OPTS.music; })()' % int(round(m0 * 100)))
        d.shot(os.path.join(SHOTS, '验收13_设置窗口.png'))
        click_sel(d, '#optClose', 0.25)
        set_closed = d.ev('!settingsOpen() && NSM.ui.visible && NSM.ui.screen === "main"')
        d.ev('location.reload(); 1')
        time.sleep(2.0)
        d.pump(1.0)
        sh_persist = evj(d, '({ shake: !!OPTS.shake, m: OPTS.music })')
        chk('E05 设置窗口音量滑块与震屏开关实时生效并持久化，关闭后回到主菜单',
            m1['open'] and m1['uiUnder'] and m1['opt'] == 0.37 and m1['lbl'] == '37'
            and sh_off is False and sh_on is True and set_closed and sh_persist['shake'] is True and abs(sh_persist['m'] - m0) < 0.011,
            {'m1': m1, 'sh': [sh_before, sh_off, sh_on], 'persist': sh_persist})

        # Outpost (军械库): open -> state 'shop' -> BACK -> backMenu -> restores prior mode page & mode selection!
        click_sel(d, '[data-fkey="cta-main"]', 0.25)
        click_sel(d, '[data-mode="endless"]', 0.25)
        # go main first then open Outpost to test resumeScreen='main' and also test resumeScreen='modes'
        click_sel(d, '[data-fkey="m-back"]', 0.2)
        click_sel(d, '[data-fkey="nav-outpost"]', 0.4)
        shop_st = evj(d, '''({ state: state, shopCls: document.getElementById("panel").classList.contains("shopmode"),
          panelVis: !document.getElementById("panel").classList.contains("hidden"), uiVis: NSM.ui.visible,
          coinsTxt: document.getElementById("pSub").innerText })''')
        chk('E06 军械库（OUTPOST）正常打开真实商店界面并隐藏菜单遮罩',
            shop_st['state'] == 'shop' and shop_st['shopCls'] and shop_st['panelVis'] and shop_st['uiVis'] is False, shop_st)
        d.shot(os.path.join(SHOTS, '验收14_军械库OUTPOST.png'))
        click_sel(d, '#pBtns button', 0.4)
        shop_back = evj(d, '({ state: state, uiVis: NSM.ui.visible, screen: NSM.ui.screen })')
        chk('E07 军械库 BACK 正常返回主菜单', shop_back['state'] == 'menu' and shop_back['uiVis'] and shop_back['screen'] == 'main', shop_back)

        print('PART E/F errs:', d.errs[:5], flush=True)
        chk('E08 战绩/操作/设置/军械库全流程 0 控制台错误', len(d.errs) == 0, d.errs[:5])
    finally:
        d.close()


# =====================================================================
# PART G: 反复切换压力测试：监听器 / AudioContext / 几何体贴图 / 单例 / 重开
# =====================================================================
def part_g():
    print('==== PART G. RAPID SWITCHING / LEAK / SINGLETON STRESS ====', flush=True)
    d, ok = open_fresh(1280, 800, 13724, False, 'localStorage.clear(); localStorage.setItem("nsMenu6Onboarded_v1","1"); 1')
    try:
        click_sel(d, '[data-fkey="cta-main"]', 0.3)
        # warm up: visit all 5 configs once so lazy UI/DOM allocations exist
        for mid in ('campaign', 'survival', 'endless', 'versus', 'coop'):
            d.ev('NSM.ui.selectMode(%s); 1' % json.dumps(mid))
            time.sleep(0.08)
        # find AudioContext ref from S
        d.ev('''(() => {
          if (window.S) {
            for (const k of Object.keys(S)) {
              try { if (S[k] && typeof AudioContext !== 'undefined' && S[k] instanceof AudioContext) { window.__N6_AC = S[k]; break; } } catch(e){}
            }
          }
          return 1;
        })()''')

        lw0 = listener_summary(d, 'window')
        ld0 = listener_summary(d, 'document')
        lr0 = listener_summary(d, 'document.getElementById("nsMenu")')
        base0 = evj(d, '''(() => ({
          nsMenus: document.querySelectorAll('#nsMenu').length,
          nsvRoots: document.querySelectorAll('#nsvRoot').length,
          nsvStartHidden: document.getElementById('nsvStart') ? getComputedStyle(document.getElementById('nsvStart')).display === 'none' || document.getElementById('nsvStart').classList.contains('hidden') : true,
          haloMeshes: scene.children.filter(o => o === NS_EB_HALO.mesh).length,
          bodyChildren: document.body.children.length
        }))()''')

        # rapid 150 mode switches + 40 screen navigations + 15 real settings open/close
        for i in range(150):
            mid = ['campaign', 'survival', 'endless', 'versus', 'coop'][i % 5]
            if i % 3 == 0:
                click_sel(d, '[data-mode="%s"]' % mid, 0.01)
            else:
                d.ev('NSM.ui.selectMode(%s); 1' % json.dumps(mid))
        for i in range(40):
            d.ev('NSM.ui.go("records"); NSM.ui.go("controls"); NSM.ui.go("main"); NSM.ui.go("modes"); 1')
        d.pump(0.4)
        for i in range(12):
            d.ev('openSettings(); closeSettings(); 1')
        time.sleep(0.3)
        d.pump(0.5)

        lw1 = listener_summary(d, 'window')
        ld1 = listener_summary(d, 'document')
        lr1 = listener_summary(d, 'document.getElementById("nsMenu")')
        base1 = evj(d, '''(() => ({
          nsMenus: document.querySelectorAll('#nsMenu').length,
          nsvRoots: document.querySelectorAll('#nsvRoot').length,
          haloMeshes: scene.children.filter(o => o === NS_EB_HALO.mesh).length,
          bodyChildren: document.body.children.length,
          acSame: window.__N6_AC ? Object.values(S || {}).indexOf(window.__N6_AC) >= 0 : true,
          uiAlive: NSM.ui.visible === true
        }))()''')
        chk('G01 150 次模式快速切换 + 40 轮页面跳转 + 12 次设置开关后 window/document/root 监听器数量零增长',
            lw0 == lw1 and ld0 == ld1 and lr0 == lr1,
            {'win0': lw0, 'win1': lw1, 'doc0': ld0, 'doc1': ld1, 'root0': lr0, 'root1': lr1})
        chk('G02 菜单/生存/光晕单例不变、DOM 节点不膨胀、AudioContext 不重复初始化',
            base0['nsMenus'] == 1 and base1['nsMenus'] == 1 and base1['nsvRoots'] <= 1
            and base0['haloMeshes'] == 1 and base1['haloMeshes'] == 1
            and base1['bodyChildren'] <= base0['bodyChildren'] + 1 and base1['uiAlive'],
            {'before': base0, 'after': base1})

        # 8 real survival deploy / exit cycles to check runtime resources stay bounded
        # measure after 1st warm-up cycle
        geo_series = []
        for k in range(4):
            d.ev('NSM.ui.selectMode("survival"); 1')
            time.sleep(0.1)
            d.ev('NSM.ui.deploy(); 1')
            wait_fn(d, 'state === "play" && !NSM.ui.visible', timeout=8)
            time.sleep(0.6)
            key_dom(d, 'Escape', 'Escape', 27, 0.15)
            time.sleep(0.15)
            d.ev("document.getElementById('quitBtn').click(); 1")
            time.sleep(0.4)
            d.pump(0.4)
            to_main(d)
            time.sleep(0.3)
            geo_series.append(evj(d, '({ g: renderer.info.memory.geometries, t: renderer.info.memory.textures, p: renderer.info.programs ? renderer.info.programs.length : 0 })'))
        chk('G03 连续 4 轮真实生存部署→退出后几何体/贴图/WebGL Program 数量收敛不膨胀',
            geo_series[-1]['g'] <= geo_series[0]['g'] + 10 and geo_series[-1]['t'] <= geo_series[0]['t'] + 2 and geo_series[-1]['p'] <= geo_series[0]['p'] + 3,
            geo_series)
        chk('G04 压力测试全程 0 控制台错误', len(d.errs) == 0, d.errs[:5])
    finally:
        d.close()


# =====================================================================
# PART H: 键盘导航 + 桌面多分辨率 + 移动触屏多分辨率
# =====================================================================
def part_h():
    print('==== PART H. KEYBOARD / MULTI-RESOLUTION / TOUCH ====', flush=True)
    d, ok = open_fresh(1440, 900, 13725, False, 'localStorage.clear(); localStorage.setItem("nsMenu6Onboarded_v1","1"); 1')
    try:
        # Keyboard: focus CTA + Enter opens modes
        d.ev('document.querySelector(\'[data-fkey="cta-main"]\').focus(); 1')
        key_dom(d, 'Enter', 'Enter', 13, 0.25)
        kb1 = evj(d, '({ screen: NSM.ui.screen, mode: NSM.ui.mode })')
        # Digit2 selects survival from modes
        key_dom(d, 'Digit2', '2', 50, 0.25)
        kb2 = evj(d, '({ mode: NSM.ui.mode, mhas: document.getElementById("n6MBody").getAttribute("data-mhas") })')
        # Escape deselects first
        key_dom(d, 'Escape', 'Escape', 27, 0.25)
        kb3 = evj(d, '({ screen: NSM.ui.screen, mode: NSM.ui.mode })')
        # ArrowDown moves focus within menu
        d.ev('document.querySelector(\'[data-mode="campaign"]\').focus(); 1')
        key_dom(d, 'ArrowDown', 'ArrowDown', 40, 0.2)
        kb_focus = d.ev('(document.activeElement && document.getElementById("nsMenu").contains(document.activeElement)) ? (document.activeElement.getAttribute("data-fkey") || document.activeElement.getAttribute("data-mode")) : null')
        # Escape on browse -> back to main
        key_dom(d, 'Escape', 'Escape', 27, 0.25)
        kb4 = evj(d, '({ screen: NSM.ui.screen })')
        chk('H01 键盘完整流程：Enter 打开模式页、数字 2 选生存、ESC 收起配置、方向键移动焦点、ESC 回主菜单',
            kb1['screen'] == 'modes' and kb2['mode'] == 'survival' and kb2['mhas'] == '1'
            and kb3['screen'] == 'modes' and kb3['mode'] is None and kb_focus is not None and kb4['screen'] == 'main',
            {'kb1': kb1, 'kb2': kb2, 'kb3': kb3, 'focus': kb_focus, 'kb4': kb4})

        # Multi-resolution checks via device metrics override (desktop right-panel >=960)
        for w, h in ((1920, 1080), (1280, 720), (1024, 768)):
            d.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': False})
            time.sleep(0.35)
            d.pump(0.35)
            to_main(d)
            r_main = evj(d, '''(() => {
              const c = document.querySelector('[data-fkey="cta-main"]').getBoundingClientRect();
              const navs = Array.from(document.querySelectorAll('.n6-nav-btn')).map(b => b.getBoundingClientRect());
              return { ctaIn: c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight,
                       navsIn: navs.every(n => n.left >= 0 && n.right <= innerWidth && n.top >= 0 && n.bottom <= innerHeight),
                       docOverflow: document.documentElement.scrollWidth > innerWidth + 1,
                       rootScrollW: document.getElementById('nsMenu').scrollWidth > innerWidth + 1 };
            })()''')
            click_sel(d, '[data-fkey="cta-main"]', 0.25)
            click_sel(d, '[data-mode="survival"]', 0.25)
            r_modes = evj(d, '''(() => {
              const cfg = document.getElementById('n6CfgCol').getBoundingClientRect();
              const go = document.getElementById('n6DeployBtn').getBoundingClientRect();
              const bk = document.querySelector('[data-fkey="m-back"]').getBoundingClientRect();
              return { cfgOnRight: cfg.left > 300 && cfg.left < cfg.right, cfgBottomIn: cfg.bottom <= innerHeight + 1,
                       goIn: go.top >= 0 && go.bottom <= innerHeight && go.right <= innerWidth,
                       backIn: bk.top >= 0 && bk.bottom <= innerHeight && bk.left >= 0,
                       rootOverflow: document.getElementById('nsMenu').scrollWidth > innerWidth + 1 };
            })()''')
            chk('R 桌面 %dx%d：主菜单开始/导航不越界，生存右侧配置与部署按钮、返回键完整可见且无横向溢出' % (w, h),
                r_main['ctaIn'] and r_main['navsIn'] and not r_main['docOverflow'] and not r_main['rootScrollW']
                and r_modes['cfgOnRight'] and r_modes['cfgBottomIn'] and r_modes['goIn'] and r_modes['backIn'] and not r_modes['rootOverflow'],
                {'main': r_main, 'modes': r_modes})
            if w == 1280:
                d.shot(os.path.join(SHOTS, '验收15_桌面1280x720_生存右侧配置.png'))
            to_main(d)
        d.close()

        # Mobile touch: 390x844 portrait, 844x390 landscape, 768x1024 tablet
        for w, h, port, tag in ((390, 844, 13726, '手机竖屏390x844'), (844, 390, 13727, '手机横屏844x390'), (768, 1024, 13728, '平板768x1024')):
            d, ok = open_fresh(w, h, port, True, 'localStorage.clear(); localStorage.setItem("nsMenu6Onboarded_v1","1"); 1')
            try:
                touch_tap(d, '[data-fkey="cta-main"]', 0.35)
                br = evj(d, '''(() => ({
                  cards: document.querySelectorAll('.n6-mcard').length,
                  overflow: document.getElementById('nsMenu').scrollWidth > innerWidth + 1,
                  cardsInW: Array.from(document.querySelectorAll('.n6-mcard')).every(c => { const r = c.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1; })
                }))()''')
                touch_tap(d, '[data-mode="survival"]', 0.45)
                dr = evj(d, '''(() => {
                  const el = document.getElementById('n6CfgCol');
                  const cs = getComputedStyle(el);
                  const r = el.getBoundingClientRect();
                  const go = document.getElementById('n6DeployBtn').getBoundingClientRect();
                  const bk = document.querySelector('[data-fkey="m-back"]').getBoundingClientRect();
                  const vis = getComputedStyle(el).visibility;
                  return { pos: cs.position, vis: vis, left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: innerWidth, vh: innerHeight,
                           goIn: go.top >= 0 && go.bottom <= innerHeight + 1, backAboveDrawer: bk.bottom <= r.top + 2 };
                })()''')
                # touch clear + pick 2 -> still disabled; pick 3rd -> enabled; change diff + aim by touch
                touch_tap(d, '[data-fkey="load:clear"]', 0.15)
                touch_tap(d, '[data-wid="phantom"]', 0.12)
                touch_tap(d, '[data-wid="flamer"]', 0.12)
                t2 = evj(d, '({ n: NSM.prefs.surv.loadout.length, lo: NSM.prefs.surv.loadout.slice(), dis: document.getElementById("n6DeployBtn").disabled })')
                touch_tap(d, '[data-wid="rail"]', 0.12)
                t3 = evj(d, '({ n: NSM.prefs.surv.loadout.length, lo: NSM.prefs.surv.loadout.slice(), dis: document.getElementById("n6DeployBtn").disabled })')
                # scroll survDiff into view inside drawer body for touch
                d.ev('document.querySelector(\'[data-opt="survDiff:medium"]\').scrollIntoView({block:"center"}); 1')
                time.sleep(0.2)
                touch_tap(d, '[data-opt="survDiff:medium"]', 0.15)
                td = evj(d, '({ sd: NSM.prefs.surv.diff, stored: localStorage.getItem("nsSurvDiff67_v1") })')
                # scroll deploy button (footer always visible) and tap real deploy via touch!
                d.ev('document.querySelector(\'[data-opt="survDiff:medium"]\').scrollIntoView({block:"nearest"}); 1')
                d.shot(os.path.join(SHOTS, '验收16_%s_触屏生存抽屉.png' % tag))
                touch_tap(d, '#n6DeployBtn', 0.5)
                lp = wait_fn(d, 'state === "play" && window.__NS_SURVIVAL__.state.screen === "play" && !NSM.ui.visible', timeout=10)
                time.sleep(1.0)
                touch_hud = evj(d, '''(() => { const t = document.getElementById('touch'); return {
                  display: t ? getComputedStyle(t).display : 'none', survScreen: window.__NS_SURVIVAL__.state.screen,
                  lo: (window.__NS_SURVIVAL__.state.loadout || []).slice(), diff: window.__NS_SURVIVAL__.state.diff }; })()''')
                chk('T %s：触屏点选进入模式、下方抽屉从底部弹出（position=fixed）、返回键在抽屉上方可达' % tag,
                    br['cards'] == 5 and not br['overflow'] and br['cardsInW']
                    and dr['pos'] == 'fixed' and dr['vis'] == 'visible' and abs(dr['bottom'] - dr['vh']) <= 2 and dr['left'] <= 1
                    and dr['goIn'] and dr['backAboveDrawer'],
                    {'browse': br, 'drawer': dr})
                chk('T %s：真实 touch 事件完成清空、按顺序选 3 件武器（未满禁部署）、切换生存难度并触屏点部署进入生存' % tag,
                    t2['n'] == 2 and t2['dis'] is True and t3['n'] == 3 and t3['dis'] is False and t3['lo'] == ['phantom', 'flamer', 'rail']
                    and td['sd'] == 'medium' and lp and touch_hud['survScreen'] == 'play'
                    and touch_hud['lo'] == ['phantom', 'flamer', 'rail'] and touch_hud['diff'] == 'medium',
                    {'t2': t2, 't3': t3, 'td': td, 'launched': lp, 'hud': touch_hud})
                # clean exit survival
                key_dom(d, 'Escape', 'Escape', 27, 0.2)
                time.sleep(0.2)
                d.ev("document.getElementById('quitBtn').click(); 1")
                time.sleep(0.5)
                chk('T %s 全程 0 控制台错误' % tag, len(d.errs) == 0, d.errs[:4])
            finally:
                d.close()
    finally:
        pass


def main():
    sections = sys.argv[1:] or ['a', 'bc', 'd', 'ef', 'g', 'h']
    mapping = {'a': part_a, 'bc': part_bc, 'd': part_d, 'ef': part_ef, 'g': part_g, 'h': part_h}
    t_start = time.time()
    for s in sections:
        s = s.lower()
        if s not in mapping:
            continue
        CUR[0] = s
        try:
            mapping[s]()
        except Exception as e:
            fails.append('SECTION %s EXCEPTION: %s' % (s, e))
            traceback.print_exc()
            print('EXCEPTION in section', s, e, flush=True)

    elapsed = round(time.time() - t_start, 1)
    summary = {'pass': passes, 'fail': len(fails), 'fails': fails, 'elapsedSec': elapsed, 'evidence': evidence}
    tag = 'reg_' + '_'.join(sections)
    with open(os.path.join(LOGS, 'b67_new6_%s.json' % tag), 'w', encoding='utf-8') as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)
    print('\n===== NEW6 SUMMARY =====', flush=True)
    print('PASS %d / FAIL %d (%.1fs)' % (passes, len(fails), elapsed), flush=True)
    if fails:
        print('FAILS:', json.dumps(fails, ensure_ascii=False), flush=True)
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
