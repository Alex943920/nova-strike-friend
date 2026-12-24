#!/usr/bin/env node
/**
 * NOVA STRIKE FRIEND EDITION — protected frontend build
 * Input : DEVELOPMENT/source_39_r5/nova_strike_NEW6_INTERNAL.html (r5, sha256 verified)
 * Output: dist/index.html (offline, no external resources, minified + obfuscated, no source maps)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { minify } from 'terser';
import JavaScriptObfuscator from 'javascript-obfuscator';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_HTML = path.resolve(ROOT, '..', 'DEVELOPMENT', 'source_39_r5', 'nova_strike_NEW6_INTERNAL.html');
const EXPECT_SHA = 'a027af46954310cb37257b715fb1ab94fee97574d6da9e1631bda906a2c4fc32';
const DIST = path.join(ROOT, 'dist');
const OUT_HTML = path.join(DIST, 'index.html');
const RELEASE_VERSION = '1.0.0-friend';

const OB_OPTS = {
  compact: true,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  debugProtection: false,
  disableConsoleOutput: false,
  identifierNamesGenerator: 'hexadecimal',
  log: false,
  numbersToExpressions: false,
  renameGlobals: false,
  selfDefending: false,
  simplify: true,
  splitStrings: false,
  stringArray: true,
  stringArrayCallsTransform: false,
  stringArrayEncoding: ['base64'],
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 1,
  stringArrayWrappersChainedCalls: false,
  stringArrayWrappersParametersMaxCount: 2,
  stringArrayWrappersType: 'variable',
  stringArrayThreshold: 0.55,
  transformObjectKeys: false,
  unicodeEscapeSequence: false,
  seed: 20261224
};

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function countOf(s, sub) { let n = 0, i = 0; while ((i = s.indexOf(sub, i)) >= 0) { n++; i += sub.length; } return n; }
function replaceExact(s, from, to, label) {
  const c = countOf(s, from);
  if (c !== 1) throw new Error(`[pre-transform] anchor count ${c} (expected 1) for ${label}`);
  return s.replace(from, to);
}

async function main() {
  const t0 = Date.now();
  const raw = fs.readFileSync(SRC_HTML);
  const srcSha = sha256(raw);
  if (srcSha !== EXPECT_SHA) throw new Error(`source sha mismatch: ${srcSha}`);
  let html = raw.toString('utf8');
  const origBytes = raw.length;

  // ---------- 1. offline + release marker cleanup ----------
  html = replaceExact(html,
    '<!-- CrazyGames HTML5 SDK v3. The game remains fully playable when the SDK is unavailable. -->\n<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>\n',
    '', 'remove CrazyGames external script');
  html = replaceExact(html,
    '<title>NOVA STRIKE · NEW6 专项治理 r5 · INTERNAL ONLY</title>\n<meta name="ns-internal-version" content="NS-INTERNAL-2026.12.24-r5">',
    `<title>NOVA STRIKE</title>\n<meta name="ns-build-version" content="${RELEASE_VERSION}">`, 'title + version meta');
  html = replaceExact(html,
    '<meta name="ns-build-tag" content="INTERNAL ONLY">\n<script>window.__NS_INTERNAL__ = "INTERNAL ONLY";</script>\n',
    '', 'remove INTERNAL ONLY head tag/flag');
  // badge div (single line)
  const badgeRe = /<div id="nsInternalOnlyBadge"[\s\S]*?<\/div>\n/;
  if (!badgeRe.test(html)) throw new Error('badge div not found');
  html = html.replace(badgeRe, '');
  // F3 dev diagnostics toggle disabled
  html = replaceExact(html,
    "if(e.code==='F3'){e.preventDefault();showPerfDiag();return}",
    "if(e.code==='F3'){e.preventDefault();return}", 'disable F3 perf diag toggle');
  // remove debug stats exports (only definitions exist)
  const statsRe = /window\.__NS_(?:INST|OB|ENV)_STATS__\s*=\s*function\s*\(\)\s*\{[\s\S]*?\n    \};\n/g;
  const statsHits = (html.match(statsRe) || []).length;
  if (statsHits !== 3) throw new Error(`expected 3 debug stats exports, removed ${statsHits}`);
  html = html.replace(statsRe, '');
  // Three.js deprecation console.warn -> 0 (keep comma-expression + MIT license comment intact)
  const threeWarn = `console.warn('Scripts "build/three.js" and "build/three.min.js" are deprecated with r150+, and will be removed with r160. Please use ES Modules or alternatives: https://threejs.org/docs/index.html#manual/en/introduction/Installation'),`;
  html = replaceExact(html, threeWarn, '0,', 'silence Three.js deprecation warning');

  // ---------- 2. transform every inline <script> ----------
  const scriptRe = /<script([^>]*)>([\s\S]*?)<\/script>/g;
  const blocks = [];
  let m;
  while ((m = scriptRe.exec(html)) !== null) {
    blocks.push({ start: m.index, end: scriptRe.lastIndex, attrs: m[1], body: m[2], full: m[0] });
  }
  if (blocks.length !== 12) throw new Error(`expected 12 inline scripts after external removal, got ${blocks.length}`);
  const stats = [];
  let out = '', last = 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    out += html.slice(last, b.start);
    last = b.end;
    const body = b.body;
    const isThree = body.includes('Copyright 2010-2023 Three.js Authors') && body.includes('@license');
    let newBody, mode;
    if (isThree) {
      // already minified; keep verbatim (license comment preserved)
      newBody = body; mode = 'three-verbatim';
      new vm.Script(newBody, { filename: `script#${i}` }); // syntax check
    } else if (body.trim() === '') {
      newBody = body; mode = 'empty';
    } else {
      // tiny flag scripts like window.NSM_HOST_SURVIVAL = true stay readable? obfuscate anyway.
      const min = await minify(body, {
        ecma: 2020,
        compress: { passes: 2, drop_console: true, drop_debugger: true },
        mangle: { toplevel: false },
        format: { comments: false }
      });
      if (!min.code) throw new Error(`terser produced empty code for script#${i}`);
      new vm.Script(min.code, { filename: `script#${i}-min` }); // syntax check
      let obf;
      try {
        obf = JavaScriptObfuscator.obfuscate(min.code, OB_OPTS).getObfuscatedCode();
      } catch (e) {
        throw new Error(`obfuscator failed on script#${i}: ${e.message}`);
      }
      new vm.Script(obf, { filename: `script#${i}-obf` }); // syntax check
      newBody = '\n' + obf + '\n';
      mode = 'min+obfuscate';
      stats.push({ scriptIndex: i, before: body.length, afterMin: min.code.length, afterObf: obf.length });
    }
    out += `<script${b.attrs}>${newBody}</script>`;
  }
  out += html.slice(last);

  // ---------- 2b. inject F11 / Ctrl+Cmd+F fullscreen toggle (Tauri window API, no game logic changes) ----------
  const fsScript = `<script>(function(){document.addEventListener('keydown',function(e){if(e.key==='F11'||(e.ctrlKey&&e.metaKey&&(e.key==='f'||e.key==='F'))){e.preventDefault();try{if(window.__TAURI__&&window.__TAURI__.window){var w=window.__TAURI__.window.getCurrentWindow();w.isFullscreen().then(function(fs){w.setFullscreen(!fs)}).catch(function(){})}}catch(err){}}},true);})();</script>\n`;
  if (out.includes('</body>')) out = out.replace('</body>', fsScript + '</body>'); else out += fsScript;
  stats.push({ scriptIndex: 'injected-fullscreen-helper', before: 0, afterMin: fsScript.length, afterObf: fsScript.length });

  // ---------- 3. post-build assertions ----------
  const forbidden = [
    ['sdk.crazygames.com', 'external SDK URL'],
    ['INTERNAL ONLY', 'internal marker'],
    ['nsInternalOnlyBadge', 'internal badge'],
    ['window.__NS_INTERNAL__', 'internal flag'],
    ['sourceMappingURL', 'source map reference'],
    ['__NS_INST_STATS__', 'debug stats export'],
    ['__NS_OB_STATS__', 'debug stats export'],
    ['__NS_ENV_STATS__', 'debug stats export'],
    ['NS-INTERNAL-2026.12.24-r5', 'internal version string']
  ];
  for (const [needle, why] of forbidden) {
    if (out.includes(needle)) throw new Error(`post-build check failed: found ${why} (${needle})`);
  }
  if (/<script[^>]+src=/.test(out)) throw new Error('external script src remains');
  if (/<link[^>]+href="https?:\/\//.test(out)) throw new Error('external link remains');
  // ensure Three.js MIT license preserved
  if (!out.includes('SPDX-License-Identifier: MIT')) throw new Error('Three.js MIT license comment missing');
  // runtime-critical globals still present (spot checks; names preserved because renameGlobals=false)
  for (const token of ['window.__NS_SURVIVAL__', 'NSM_ART', 'NSM_HOST_SURVIVAL', 'B66Loop', 'initThree']) {
    // note: some may be obfuscated only inside strings? renameGlobals=false keeps identifiers but property names stay
    if (!out.includes(token)) console.warn(`[warn] token not found after build (verify runtime): ${token}`);
  }

  fs.mkdirSync(DIST, { recursive: true });
  fs.writeFileSync(OUT_HTML, out, 'utf8');
  const outBuf = fs.readFileSync(OUT_HTML);
  const report = {
    releaseVersion: RELEASE_VERSION,
    sourceFile: path.relative(ROOT, SRC_HTML),
    sourceSha256: srcSha,
    outputFile: 'dist/index.html',
    outputBytes: outBuf.length,
    outputSha256: sha256(outBuf),
    originalBytes: origBytes,
    elapsedMs: Date.now() - t0,
    transforms: [
      'removed external CrazyGames SDK <script src="https://sdk.crazygames.com/crazygames-sdk-v3.js">',
      'removed INTERNAL ONLY title/meta/flag/badge; title=NOVA STRIKE; meta ns-build-version=' + RELEASE_VERSION,
      'disabled F3 dev perf diagnostics toggle',
      'removed debug stats exports __NS_INST_STATS__/__NS_OB_STATS__/__NS_ENV_STATS__',
      'silenced Three.js deprecation console.warn; preserved MIT license comment',
      'Terser compress+mangle (drop_console/drop_debugger, toplevel:false) per inline script',
      'javascript-obfuscator (hexadecimal identifiers, base64 string array, seed=20261224, no controlFlowFlattening/selfDefending/deadCode)',
      'injected F11 / Ctrl+Cmd+F fullscreen toggle via Tauri window API (no game logic change)'
    ],
    scriptStats: stats
  };
  fs.writeFileSync(path.join(DIST, 'build_info.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
main().catch((e) => { console.error('BUILD FAILED:', e.stack || e); process.exit(1); });
