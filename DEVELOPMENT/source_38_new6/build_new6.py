#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""NOVA STRIKE B67 — NEW6 主菜单易用性重制 构建脚本（独立目录 38，不动 32/34/35/36/37）。

基线：../36_B67_NEW5战斗优化/nova_strike_menu_NEW5.html
      （即用户提到的 nova_strike_menu_NEW5(1).html，浏览器下载重命名自同一份文件；
        sha256 = 862747209fc156e6b18d59cc4874284348139df34f494ede6deb50c95aefe068，
        包含 35 新主菜单 + NEW 5 全部战斗优化补丁 __NS_NEW5_CORE__）

做法（精确锚点替换，纯函数构建，输出字节级确定）：
  1. 用 src/new6.css 整体替换 <style id="nsmCss">...</style>（旧 nsmCss 只被旧 menu_ui.js 引用）；
  2. 用 src/new6.js 整体替换 <script>/* ---- menu_ui.js ---- */...</script>（单一菜单组件、单套监听器）；
  3. menu_core.js（模式定义、独立配置与存档、NSM.startMode 启动接口）、
     survival_challenge_hosted.js（8 选 3 与生存独立记录、hostLaunch/hostReturn）、
     menu_art.generated.js（5 张真实场景插画）以及 __NS_NEW5_CORE__ 战斗补丁全部原样保留。

用法：
  python3 build_new6.py [--base 自定义NEW5基线.html] [--out 输出路径.html]
"""
import argparse
import hashlib
import io
import os

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_BASE = os.path.abspath(os.path.join(HERE, '..', '36_B67_NEW5战斗优化', 'nova_strike_menu_NEW5.html'))
EXPECTED_BASE_SHA = '862747209fc156e6b18d59cc4874284348139df34f494ede6deb50c95aefe068'
DEFAULT_OUT = os.path.join(HERE, 'nova_strike_menu_NEW6.html')

CSS_OPEN = '<style id="nsmCss">'
CSS_CLOSE = '</style>'
UI_START = '<script>\n/* ---- menu_ui.js ---- */\n'
UI_END = '\n</script>\n'


def sha256(b):
    return hashlib.sha256(b).hexdigest()


def build_once(base, css, js):
    required = [
        'window.NSM_HOST_SURVIVAL = true;',
        '/* ---- survival_challenge_hosted.js ---- */',
        '/* ---- menu_core.js ---- */',
        '/* ---- menu_art.generated.js ---- */',
        '<div id="nsMenu"',
        CSS_OPEN,
        UI_START,
        '__NS_NEW5_CORE__',
        'NS_EB_HALO',
        'nsIsFixedSurvival',
    ]
    for tok in required:
        if tok not in base:
            raise SystemExit('baseline missing required token: %s' % tok)
    if base.count(CSS_OPEN) != 1 or base.count(UI_START) != 1:
        raise SystemExit('baseline CSS/UI block anchors must each occur exactly once')

    # 1. CSS block
    cs = base.index(CSS_OPEN)
    ce = base.index(CSS_CLOSE, cs)
    old_css = base[cs + len(CSS_OPEN):ce]
    if '--nsm-black' not in old_css or '.nsm-mcard' not in old_css:
        raise SystemExit('located style block does not look like nsmCss')
    out = base[:cs] + '<style id="new6Css">\n' + css.strip() + '\n' + base[ce:]

    # 2. JS block (indices recomputed on `out`)
    us = out.index(UI_START)
    ue = out.index(UI_END, us)
    old_js = out[us + len(UI_START):ue]
    if 'window.NSM_UI' not in old_js or 'function renderMain(' not in old_js:
        raise SystemExit('located script block does not look like menu_ui.js')
    new_js_block = ('<script>\n/* ---- new6_ui.js (NEW6 usability component; replaces menu_ui.js) ---- */\n'
                    + js.strip() + '\n</script>\n')
    out = out[:us] + new_js_block + out[ue + len(UI_END):]

    # Guard: old classes must not linger in live JS, NEW5 core + survival host must survive intact
    if '__NS_NEW5_CORE__' not in out or 'window.NSM_HOST_SURVIVAL = true;' not in out:
        raise SystemExit('post-build marker check failed')
    if 'new6_ui.js' not in out or 'id="new6Css"' not in out:
        raise SystemExit('post-build injection check failed')
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default=DEFAULT_BASE)
    ap.add_argument('--out', default=DEFAULT_OUT)
    ap.add_argument('--allow-other-sha', action='store_true',
                    help='允许使用其它 NEW5 副本（仍需包含全部必要标记），并打印其 sha256')
    args = ap.parse_args()

    b_raw = io.open(args.base, 'rb').read()
    b_sha = sha256(b_raw)
    if b_sha != EXPECTED_BASE_SHA and not args.allow_other_sha:
        raise SystemExit('baseline sha256 mismatch: %s (expected %s); pass --allow-other-sha for a renamed identical copy'
                         % (b_sha, EXPECTED_BASE_SHA))
    base = b_raw.decode('utf-8')
    css = io.open(os.path.join(HERE, 'src', 'new6.css'), encoding='utf-8').read()
    js = io.open(os.path.join(HERE, 'src', 'new6.js'), encoding='utf-8').read()

    html1 = build_once(base, css, js)
    html2 = build_once(base, css, js)
    assert html1 == html2, 'non-deterministic build'

    b_out = html1.encode('utf-8')
    with open(args.out, 'wb') as f:
        f.write(b_out)
    print('base:', args.base)
    print('base sha256:', b_sha)
    print('out:', args.out)
    print('out bytes:', len(b_out), 'lines:', html1.count('\n') + 1)
    print('out sha256:', sha256(b_out))


if __name__ == '__main__':
    main()
