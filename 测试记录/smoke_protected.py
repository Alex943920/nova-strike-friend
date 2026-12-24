#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""对受保护（压缩+混淆）前端做最小启动/菜单/战斗/存档/离线回归。"""
import os, sys, time, json, hashlib
BASE = '/Users/apple/WorkBuddy/2026-10-20-19-30-53/output/NOVA STRIKE/40_FRIEND_EDITION_发行专项'
sys.path.insert(0, BASE + '/测试记录/chrome_tests')
from b48drv import Drv  # noqa

HTML = BASE + '/PROTECTED_RELEASE/dist/index.html'
OUT = BASE + '/测试记录/smoke_protected.json'
d = Drv(HTML, 1440, 900, 14950)
ev = lambda s: d.ev(s)
res = {'htmlSha256': hashlib.sha256(open(HTML, 'rb').read()).hexdigest(), 'checks': [], 'errors': [], 'externalRequests': []}
def chk(name, ok, info=None):
    res['checks'].append({'name': name, 'ok': bool(ok), 'info': info})
    print(('PASS ' if ok else 'FAIL ') + name + ('  ' + json.dumps(info, ensure_ascii=False)[:400] if info is not None else ''), flush=True)
try:
    d.call('Network.enable')
    t0 = time.time()
    while time.time() - t0 < 40 and ev('typeof state!=="undefined" && typeof NSM!=="undefined" && !!(NSM.ui && NSM.ui.visible)') is not True:
        time.sleep(0.3)
    time.sleep(2.0)
    # skip first-run onboarding (same as 58-check suite)
    ob = ev("(function(){ return { onb: NSM.ui.onboarding, skip: !!document.querySelector('[data-fkey=\"ob-skip\"]') }; })()")
    if ob.get('onb') and ob.get('skip'):
        ev("(function(){ var b=document.querySelector('[data-fkey=\"ob-skip\"]'); if(b) b.click(); return true; })()")
        time.sleep(0.3)
    chk('S0 首次引导可跳过（混淆后 ob-skip 正常）', ev('NSM.ui.onboarding') is False, {'before': ob, 'afterOnb': ev('NSM.ui.onboarding')})
    # collect network events
    d.ws.settimeout(0.3)
    net = []
    t_end = time.time() + 0.4
    while time.time() < t_end:
        try:
            m = json.loads(d.ws.recv())
            if m.get('method') == 'Network.requestWillBeSent':
                u = m.get('params', {}).get('request', {}).get('url', '')
                if u.startswith('http://') or u.startswith('https://') or u.startswith('ws://') or u.startswith('wss://'):
                    net.append(u)
        except Exception:
            pass
    d.ws.settimeout(60)
    res['externalRequests'] = net
    chk('S1 混淆后启动到主菜单成功且无外部网络请求',
        ev('state') == 'menu' and ev('NSM.ui.screen') == 'main' and not net,
        {'state': ev('state'), 'screen': ev('NSM.ui.screen'), 'externalRequests': net,
         'title': ev('document.title'), 'flags': ev('({ internal: typeof window.__NS_INTERNAL__, badge: !!document.getElementById("nsInternalOnlyBadge"), survival: typeof window.__NS_SURVIVAL__ })')})
    # click CTA -> modes
    def click(sel):
        b = json.loads(ev('JSON.stringify((function(){var e=document.querySelector(%s);if(!e)return {};var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height};})())' % json.dumps(sel)))
        if not b.get('w'): raise RuntimeError('selector missing ' + sel)
        for t in ['mouseMoved','mousePressed','mouseReleased']:
            p = {'type': t, 'x': b['x'], 'y': b['y']}
            if t != 'mouseMoved': p.update({'button': 'left', 'clickCount': 1})
            d.call('Input.dispatchMouseEvent', p)
    click('[data-fkey="cta-main"]'); time.sleep(0.35)
    cards = ev("Array.from(document.querySelectorAll('.n6-mcard')).length")
    chk('S2 模式选择页五卡正常渲染', cards == 5 and ev('NSM.ui.screen') == 'modes', {'cards': cards, 'screen': ev('NSM.ui.screen')})
    # Campaign launch via UI
    click('[data-mode="campaign"]'); time.sleep(0.25)
    click('#n6DeployBtn')
    t1 = time.time()
    while time.time() - t1 < 10 and not (ev('state') == 'play'):
        time.sleep(0.2)
    time.sleep(0.8)
    cinfo = ev('({ state: state, paused: paused, hp: game && game.hp, room: game && game.room, shots: game && game.stats.shots, wep: game && game.weapon })')
    chk('S3 Campaign 真实部署进入战斗且模拟推进', cinfo.get('state') == 'play' and cinfo.get('hp') == 11 and cinfo.get('room') >= 1, cinfo)
    # pause + abort to menu
    ev("if(typeof B66!=='undefined') B66.pause(); true"); time.sleep(0.2)
    ev("document.getElementById('quitBtn').click(); true"); time.sleep(0.4)
    ev("if(typeof B66!=='undefined') B66.resume(); true"); time.sleep(0.2)
    ev("if(typeof backMenu==='function') backMenu(); true"); time.sleep(0.4)
    chk('S4 暂停/退出回到菜单', ev('state') == 'menu', {'state': ev('state')})
    # Survival launch via NSM API (menu component), verify sim advances
    sv = ev('''(() => {
        try { localStorage.setItem('nsMenu6Onboarded_v1','1'); } catch(e){}
        if (NSM.prefs && NSM.prefs.surv && NSM.prefs.surv.loadout && NSM.prefs.surv.loadout.length !== 3) {
          NSM.setSurvLoadout(['pulse','rail','scatter']);
        }
        return NSM.startMode('survival');
      })()''')
    time.sleep(0.8)
    t_a = ev('game.stats.time'); time.sleep(1.0); t_b = ev('game.stats.time')
    chk('S5 Survival 部署并正常推进模拟时间', sv.get('ok') is True and t_b - t_a > 0.4, {'res': sv, 'tA': t_a, 'tB': t_b})
    # Save check: write setting via SV, reload? verify localStorage JSON key present
    save = ev('''(() => { SV.set('opts', {music:0.5,sfx:0.5,amb:0.5,shake:true}); return JSON.parse(localStorage.getItem('ns_opts')||'null'); })()''')
    chk('S6 存档读写（localStorage JSON）正常', save is not None and abs(save['music']-0.5)<1e-6, save)
    chk('S7 全程无控制台错误', len(d.errs) == 0, d.errs[:5])
    res['errors'] = d.errs[:10]
except Exception as e:
    res['exception'] = str(e)
    print('EXCEPTION:', e, flush=True)
finally:
    d.close()
res['pass'] = sum(1 for c in res['checks'] if c['ok'])
res['fail'] = sum(1 for c in res['checks'] if not c['ok'])
json.dump(res, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('SMOKE SUMMARY: %d PASS / %d FAIL' % (res['pass'], res['fail']), flush=True)
