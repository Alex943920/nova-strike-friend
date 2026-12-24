#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
NOVA STRIKE B67 · 主菜单重制 构建脚本
- 只读读取 32_B67双人修复与AI队友/nova_strike_B67.html（校验 sha256 未变）
- 注入：menu_overhaul.css（</head> 前）
        #nsMenu 容器 + 生存挑战 hosted 注入脚本 + 可选场景图 + menu_core.js + menu_ui.js（</body> 前）
- 写出 nova_strike_B67_menu.html；重复构建哈希一致
- 不改 32 / 33 / 34 的已有成品与 34 的独立生存挑战页
"""
import hashlib
import io
import os

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.abspath(os.path.join(HERE, '..', '32_B67双人修复与AI队友', 'nova_strike_B67.html'))
BASE_SHA = '0889e360961e0c76098eacc15e64e40f11f5e161dfb4f09403f79aba816cd928'
SRC = os.path.join(HERE, 'src')
OUT = os.path.join(HERE, 'nova_strike_B67_menu.html')

TOKENS = [
    'id="menu"', 'id="fade"', 'id="boot"', 'id="hud"', 'id="settings"', 'id="b66keys"',
    'id="playBtn"', 'id="setBtn"', 'id="shopBtn"', 'id="aiMateStd"', 'id="diffExtreme"',
    'const B67AI =', 'const WEAPONS={', 'function newRun(', 'function backMenu(', 'function showShop(',
    'function openSettings(', 'function setDifficulty(', 'function setAimMode('
]
MUST_NOT_HAVE = ['NSM_HOST_SURVIVAL', 'id="nsMenu"', 'nsmCss', 'window.NSM']


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read(name: str) -> str:
    return io.open(os.path.join(SRC, name), encoding='utf-8').read()


def main():
    raw_base = open(BASE, 'rb').read()
    base_sha = sha256(raw_base)
    if base_sha != BASE_SHA:
        raise SystemExit('B67 base changed: %s (expected %s)' % (base_sha, BASE_SHA))
    base = raw_base.decode('utf-8')

    for t in TOKENS:
        if base.count(t) < 1:
            raise SystemExit('base missing token: ' + t)
    # 生存挑战不在 B67 原版中：确认它由本构建的 hosted harness 注入（不是假入口）
    if 'window.__NS_SURVIVAL__' in base:
        raise SystemExit('unexpected: B67 base already contains survival harness')
    for b in MUST_NOT_HAVE:
        if b in base:
            raise SystemExit('base already contains menu overhaul marker: ' + b)
    if base.count('</head>') != 1 or base.count('</body>') != 1:
        raise SystemExit('base must have exactly one </head> and one </body>')

    css = read('menu_overhaul.css')
    surv = read('survival_challenge_hosted.js')
    core = read('menu_core.js')
    ui = read('menu_ui.js')
    art_path = os.path.join(SRC, 'menu_art.generated.js')
    art = io.open(art_path, encoding='utf-8').read() if os.path.exists(art_path) else 'window.NSM_ART = window.NSM_ART || {};'

    for name, js in (('survival', surv), ('core', core), ('ui', ui), ('art', art)):
        low = js.lower()
        if '</script' in low:
            raise SystemExit('%s source must not contain a closing script tag' % name)
    if '</style' in css.lower():
        raise SystemExit('css must not contain a closing style tag')

    head_inject = ('\n<!-- ===== B67 MENU OVERHAUL: styles (injected by build_menu.py; base B67 HTML stays read-only) ===== -->\n'
                   '<style id="nsmCss">\n' + css + '\n</style>\n')
    body_inject = (
        '\n<!-- ===== B67 MENU OVERHAUL: hosted survival harness + NSM menu component (injected at build time) ===== -->\n'
        '<div id="nsMenu" class="nsm-hidden" aria-hidden="true"></div>\n'
        '<script>\n/* hosted mode flag is read lazily by survival_challenge_hosted.js */\nwindow.NSM_HOST_SURVIVAL = true;\n</script>\n'
        '<script>\n/* ---- survival_challenge_hosted.js ---- */\n' + surv + '\n</script>\n'
        '<script>\n/* ---- menu_art.generated.js ---- */\n' + art + '\n</script>\n'
        '<script>\n/* ---- menu_core.js ---- */\n' + core + '\n</script>\n'
        '<script>\n/* ---- menu_ui.js ---- */\n' + ui + '\n</script>\n'
    )

    out = base.replace('</head>', head_inject + '</head>', 1)
    out = out.replace('</body>', body_inject + '</body>', 1)
    data = out.encode('utf-8')
    with open(OUT, 'wb') as f:
        f.write(data)
    print('built', OUT)
    print('base   sha256', base_sha, '(%d bytes, %d lines)' % (len(raw_base), base.count('\n') + 1))
    print('output sha256', sha256(data), '(%d bytes, %d lines)' % (len(data), out.count('\n') + 1))
    print('inject: css %d B, survival %d B, core %d B, ui %d B, art %d B' % (
        len(css.encode('utf-8')), len(surv.encode('utf-8')), len(core.encode('utf-8')), len(ui.encode('utf-8')), len(art.encode('utf-8'))))


if __name__ == '__main__':
    main()
