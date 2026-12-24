#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
NOVA STRIKE B67 · NEW 5 可复现构建脚本

- 只读读取 `../32_B67双人修复与AI队友/nova_strike_B67.html`（校验原始 sha256，不修改 32 原文件，
  保证正在并行工作的主菜单重制构建脚本仍能校验通过）
- 产出 1：`nova_strike_B67.html`（B67 主游戏版：含红色敌弹辨识度优化 + 炸弹爆炸即移除 + 固定生存守卫）
- 产出 2：`nova_strike_survival.html`（生存挑战独立页：主游戏修复 + NEW 5 生存 harness 修复）
- `--sync34`：把修复同步回 `34_B67_生存挑战/nova_strike_survival.html`（原地文件同步修好），
  并更新 34 的 `survival_challenge.js` / `src/new5_core.js` / `new5_patches.py` / `build_survival.py`，
  使 34 仍可独立复现完全相同的 sha256（34 原版文件已备份于 `34/备份_NEW5前/`）。
"""
import argparse
import hashlib
import io
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from new5_patches import apply_core_patches, apply_survival_harness_patches

ROOT = os.path.abspath(os.path.join(HERE, '..'))
BASE = os.path.join(ROOT, '32_B67双人修复与AI队友', 'nova_strike_B67.html')
BASE_SHA = '0889e360961e0c76098eacc15e64e40f11f5e161dfb4f09403f79aba816cd928'
DIR34 = os.path.join(ROOT, '34_B67_生存挑战')

OUT_B67 = os.path.join(HERE, 'nova_strike_B67.html')
OUT_SURV = os.path.join(HERE, 'nova_strike_survival.html')

SURV_TOKENS = [
    'const WEAPONS={', 'const WIDS=Object.keys(WEAPONS);', 'function iconSvg(',
    'function newRun(', 'function spawnEnemy(', 'function arenaEdge(', 'function disposeEnemyVisual(',
    'function weaponVisual(', 'function updateHUD(', 'function setDifficulty(', 'function setAimMode(',
    'function clearAoeWarns(', 'function clearTelegraphs(', 'function clearHazards(', 'function clearShards(',
    'const B67AI =', 'const B66Input =', 'id="quitBtn"', 'id="fade"', 'id="boot"', 'id="hud"',
]


def sha256(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def build_survival_from_base(base_patched: str, harness_src: str) -> str:
    harness = apply_survival_harness_patches(harness_src)
    if '</script>' in harness.lower():
        raise SystemExit('harness must not contain a closing script tag')
    for t in SURV_TOKENS:
        if t not in base_patched:
            raise SystemExit('base missing token: ' + t)
    if base_patched.count('</body>') != 1:
        raise SystemExit('base must have exactly one </body>')
    inject = ('\n<!-- ===== B67 SURVIVAL CHALLENGE harness (NEW5 build; base nova_strike_B67.html is read-only) ===== -->\n'
              '<script>\n' + harness + '\n</script>\n')
    return base_patched.replace('</body>', inject + '</body>')


SURV_BUILD34 = '''#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
NOVA STRIKE B67 · 生存挑战 独立 HTML 构建脚本（NEW 5 更新版）

- 只读读取 `../32_B67双人修复与AI队友/nova_strike_B67.html`（校验原始 sha256 未变，不改动 32 原文件）
- 应用 NEW 5 核心补丁（红色敌弹可读性 / 炸弹爆炸即移除 / 固定场地清房守卫）+ NEW 5 生存脚本修复
- 写出本目录 `nova_strike_survival.html`；重复构建哈希一致；原版已备份在 `备份_NEW5前/`
"""
import hashlib
import io
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from new5_patches import apply_core_patches, apply_survival_harness_patches

BASE = os.path.abspath(os.path.join(HERE, '..', '32_B67双人修复与AI队友', 'nova_strike_B67.html'))
BASE_SHA = '0889e360961e0c76098eacc15e64e40f11f5e161dfb4f09403f79aba816cd928'
HARNESS = os.path.join(HERE, 'survival_challenge.js')
OUT = os.path.join(HERE, 'nova_strike_survival.html')


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def main():
    raw_base = open(BASE, 'rb').read()
    base_sha = sha256(raw_base)
    if base_sha != BASE_SHA:
        raise SystemExit('B67 base changed: %s (expected %s)' % (base_sha, BASE_SHA))
    base = apply_core_patches(raw_base.decode('utf-8'))
    harness = apply_survival_harness_patches(io.open(HARNESS, encoding='utf-8').read())
    if '</script>' in harness.lower():
        raise SystemExit('harness must not contain a closing script tag')
    if base.count('</body>') != 1:
        raise SystemExit('base must have exactly one </body>')
    inject = ('\\n<!-- ===== B67 SURVIVAL CHALLENGE harness (NEW5 build; base nova_strike_B67.html is read-only) ===== -->\\n'
              '<script>\\n' + harness + '\\n</script>\\n')
    out = base.replace('</body>', inject + '</body>')
    data = out.encode('utf-8')
    with open(OUT, 'wb') as f:
        f.write(data)
    print('built', OUT)
    print('base   sha256', base_sha, '(original 32 base, unchanged)')
    print('output sha256', sha256(data), '(%d bytes, %d lines)' % (len(data), out.count('\\n') + 1))


if __name__ == '__main__':
    main()
'''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--sync34', action='store_true', help='also update 34_B67_生存挑战 in place (backups already created)')
    args = ap.parse_args()

    raw_base = open(BASE, 'rb').read()
    if sha256(raw_base) != BASE_SHA:
        raise SystemExit('32 base sha256 mismatch!')
    base_patched = apply_core_patches(raw_base.decode('utf-8'))
    b67_data = base_patched.encode('utf-8')
    with open(OUT_B67, 'wb') as f:
        f.write(b67_data)
    print('built', OUT_B67, len(b67_data), 'bytes sha256', sha256(b67_data))

    harness_raw = io.open(os.path.join(HERE, 'src', 'survival_challenge.js'), encoding='utf-8').read()
    surv_html = build_survival_from_base(base_patched, harness_raw)
    surv_data = surv_html.encode('utf-8')
    with open(OUT_SURV, 'wb') as f:
        f.write(surv_data)
    print('built', OUT_SURV, len(surv_data), 'bytes sha256', sha256(surv_data))

    # determinism check: run pipeline twice in memory
    again_b67 = apply_core_patches(raw_base.decode('utf-8')).encode('utf-8')
    again_surv = build_survival_from_base(apply_core_patches(raw_base.decode('utf-8')), harness_raw).encode('utf-8')
    assert again_b67 == b67_data and again_surv == surv_data, 'non-deterministic build!'
    print('determinism check: OK (byte-identical rebuild)')

    if args.sync34:
        bak = os.path.join(DIR34, '备份_NEW5前', 'nova_strike_survival_before_NEW5.html')
        if not os.path.exists(bak):
            raise SystemExit('refuse to sync34 without backup present: ' + bak)
        os.makedirs(os.path.join(DIR34, 'src'), exist_ok=True)
        with open(os.path.join(DIR34, 'src', 'new5_core.js'), 'wb') as f:
            f.write(open(os.path.join(HERE, 'src', 'new5_core.js'), 'rb').read())
        with open(os.path.join(DIR34, 'new5_patches.py'), 'wb') as f:
            f.write(open(os.path.join(HERE, 'new5_patches.py'), 'rb').read())
        with open(os.path.join(DIR34, 'survival_challenge.js'), 'wb') as f:
            f.write(apply_survival_harness_patches(harness_raw).encode('utf-8'))
        with open(os.path.join(DIR34, 'build_survival.py'), 'w', encoding='utf-8') as f:
            f.write(SURV_BUILD34)
        out34 = os.path.join(DIR34, 'nova_strike_survival.html')
        with open(out34, 'wb') as f:
            f.write(surv_data)
        print('synced34', out34, 'sha256', sha256(surv_data), '(matches 36 survival:', sha256(surv_data) == sha256(open(out34, 'rb').read()), ')')


if __name__ == '__main__':
    main()
