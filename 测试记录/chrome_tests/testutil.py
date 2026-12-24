#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Shared CDP helpers for NEW6 real-browser verification."""
import json
import time

import os
import shutil
from b48drv import Drv as _RawDrv  # noqa: F401


def _clean_close(self):
    prof = None
    try:
        for a in (self.proc.args or []):
            if isinstance(a, str) and a.startswith('--user-data-dir='):
                prof = a.split('=', 1)[1]
    except Exception:
        pass
    try:
        self.ws.close()
    except Exception:
        pass
    try:
        self.proc.terminate()
        try:
            self.proc.wait(timeout=6)
        except Exception:
            self.proc.kill()
            try:
                self.proc.wait(timeout=3)
            except Exception:
                pass
    except Exception:
        pass
    if prof and ('/T/b48c' in prof or '/tmp/b48c' in prof):
        shutil.rmtree(prof, ignore_errors=True)


Drv = _RawDrv
Drv.close = _clean_close


def ev_raw(d, expression, await_promise=False, timeout=40):
    d.seq += 1
    mid = d.seq
    d.ws.send(json.dumps({
        'id': mid, 'method': 'Runtime.evaluate',
        'params': {'expression': expression, 'returnByValue': True, 'awaitPromise': await_promise}
    }))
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
                dd = r['exceptionDetails']
                raise RuntimeError('JS exception: %s' % str(dd.get('exception', {}).get('description') or dd.get('text'))[:600])
            return r.get('result', {}).get('value')
        d._on_event(m)
    raise RuntimeError('ev_raw timeout: %s' % expression[:120])


def evj(d, expr, timeout=40):
    if '(async' in expr or expr.lstrip().startswith('async'):
        r = ev_raw(d, '(async()=>{ return JSON.stringify(await (' + expr + ')); })()', await_promise=True, timeout=timeout)
    else:
        r = d.ev('JSON.stringify(' + expr + ')')
    if not isinstance(r, str):
        raise RuntimeError('evj returned non-string %r for %s' % (r, expr[:150]))
    return json.loads(r)


def rect_of(d, sel):
    r = evj(d, '''(() => {
      const el = document.querySelector(%s);
      if (!el) return { found: false };
      const b = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { found: true, x: b.left + b.width / 2, y: b.top + b.height / 2,
               left: b.left, top: b.top, right: b.right, bottom: b.bottom, w: b.width, h: b.height,
               display: cs.display, visibility: cs.visibility, disabled: !!el.disabled };
    })()''' % json.dumps(sel))
    if not r.get('found'):
        raise RuntimeError('selector not found: ' + sel)
    return r


def ensure_clickable_point(d, sel):
    """Scroll element into its visible scroll-container region and verify it is not covered by sticky bars."""
    for attempt in range(4):
        r = rect_of(d, sel)
        ok = d.ev('''(() => {
          const el = document.querySelector(%s);
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) return false;
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden') return false;
          const x = r.left + r.width / 2, y = r.top + r.height / 2;
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
          // also ensure point is inside nearest scrollable ancestor's visible box
          let p = el.parentElement;
          while (p && p !== document.body) {
            const pcs = getComputedStyle(p);
            if (/(auto|scroll|hidden)/.test(pcs.overflowY)) {
              const pr = p.getBoundingClientRect();
              if (y < pr.top + 2 || y > pr.bottom - 2) return false;
            }
            p = p.parentElement;
          }
          const hit = document.elementFromPoint(x, y);
          return !!(hit && (hit === el || el.contains(hit)));
        })()''' % json.dumps(sel))
        if ok:
            return rect_of(d, sel)
        # scroll only inside nearest scrollable container (avoid scrolling outer fixed page)
        d.ev('''(() => {
          const el = document.querySelector(%s);
          let p = el.parentElement;
          while (p && p !== document.body) {
            const pcs = getComputedStyle(p);
            if (/(auto|scroll)/.test(pcs.overflowY) && p.scrollHeight > p.clientHeight + 4) {
              const r = el.getBoundingClientRect(), pr = p.getBoundingClientRect();
              p.scrollTop += (r.top + r.height / 2) - (pr.top + pr.height / 2);
            }
            p = p.parentElement;
          }
        })()''' % json.dumps(sel))
        d.pump(0.08)
        time.sleep(0.1)
    return rect_of(d, sel)


def click_sel(d, sel, settle=0.12):
    """Real mouse click via CDP Input.dispatchMouseEvent at the element's visible, unoccluded center."""
    r = ensure_clickable_point(d, sel)
    d.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': r['x'], 'y': r['y']})
    d.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': r['x'], 'y': r['y'], 'button': 'left', 'clickCount': 1})
    d.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': r['x'], 'y': r['y'], 'button': 'left', 'clickCount': 1})
    d.pump(settle)
    time.sleep(settle)
    return r


def touch_tap(d, sel, settle=0.15):
    r = ensure_clickable_point(d, sel)
    x, y = r['x'], r['y']
    d.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y, 'id': 1}]})
    d.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    d.pump(settle)
    time.sleep(settle)
    return r


def key_dom(d, code, key=None, vk=0, settle=0.1):
    key = key if key is not None else code
    d.ev("window.dispatchEvent(new KeyboardEvent('keydown',{code:%s,key:%s,keyCode:%d,which:%d,bubbles:true,cancelable:true})); 1"
         % (json.dumps(code), json.dumps(key), vk, vk))
    d.ev("window.dispatchEvent(new KeyboardEvent('keyup',{code:%s,key:%s,keyCode:%d,which:%d,bubbles:true,cancelable:true})); 1"
         % (json.dumps(code), json.dumps(key), vk, vk))
    d.pump(settle)
    time.sleep(settle)


def wait_fn(d, js_expr, timeout=15, interval=0.2):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if d.ev(js_expr) is True:
                return True
        except Exception:
            pass
        d.pump(interval)
        time.sleep(0.08)
    return False
