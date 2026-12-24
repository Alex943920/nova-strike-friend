import os
import subprocess, tempfile, time, json, urllib.request, base64, os, sys, shutil, io
import websocket

CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'


class Drv:
    def __init__(self, src, w=1280, h=720, port=9781, dsf=1, mobile=False):
        self.tmp = f'/tmp/b48cap_{port}.html'
        shutil.copyfile(src, self.tmp)
        # offline test driver: strip the external CrazyGames SDK <script src> so a slow/blocked CDN can
        # never block HTML parsing during automated runs (the game falls back to local mode)
        try:
            _h = io.open(self.tmp, encoding='utf-8').read()
            _tag = '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>'
            if _tag in _h:
                io.open(self.tmp, 'w', encoding='utf-8').write(_h.replace(_tag, '<!-- b48drv: external CrazyGames SDK stripped -->'))
        except Exception:
            pass
        prof = tempfile.mkdtemp(prefix=f'b48c{port}-')
        args = [CHROME, '--headless=new', '--no-sandbox', '--disable-background-networking', '--disable-component-update',
                '--no-first-run', '--no-default-browser-check', '--mute-audio', '--disable-sync', '--hide-scrollbars', '--enable-precise-memory-info',
                '--host-resolver-rules=MAP sdk.crazygames.com ~NOTFOUND',
                f'--force-device-scale-factor={dsf}', f'--user-data-dir={prof}', f'--window-size={w},{h}',
                f'--remote-debugging-port={port}', 'about:blank']
        self.chrome_stderr_path = '/tmp/ns_chrome_stderr_%d.log' % port
        self._stderr_fh = open(self.chrome_stderr_path, 'wb')
        self.proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=self._stderr_fh)
        wsurl = None
        for _ in range(160):
            try:
                d = json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json', timeout=2))
                wsurl = next(t['webSocketDebuggerUrl'] for t in d if t.get('type') == 'page')
                break
            except Exception:
                time.sleep(0.25)
        if not wsurl:
            raise RuntimeError('chrome devtools not reachable')
        self.ws = websocket.create_connection(wsurl, timeout=60)
        self.seq = 0
        self.errs = []
        self.call('Runtime.enable')
        self.call('Log.enable')
        self.call('Page.enable')
        from audio_mute import TEST_MUTE_JS
        self.call('Page.addScriptToEvaluateOnNewDocument', {'source': TEST_MUTE_JS})
        self.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': dsf, 'mobile': bool(mobile)})
        self.call('Page.navigate', {'url': 'file://' + self.tmp})

    def call(self, method, params=None):
        self.seq += 1
        mid = self.seq
        self.ws.send(json.dumps({'id': mid, 'method': method, 'params': params or {}}))
        return mid

    def _on_event(self, m):
        if m.get('method') == 'Runtime.exceptionThrown':
            dd = m['params']['exceptionDetails']
            self.errs.append('EX:' + str(dd.get('exception', {}).get('description') or dd.get('text'))[:400])
        if m.get('method') == 'Runtime.consoleAPICalled' and m['params'].get('type') == 'error':
            self.errs.append('CON:' + ' '.join(str(a.get('value') or a.get('description') or '') for a in m['params'].get('args', []))[:400])

    def ev(self, expr, timeout=90):
        mid = self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
        t = time.time()
        self.ws.settimeout(1.0)
        while time.time() - t < timeout:
            try:
                m = json.loads(self.ws.recv())
            except Exception:
                continue
            if m.get('id') == mid:
                r = m.get('result', {})
                if 'exceptionDetails' in r:
                    dd = r['exceptionDetails']
                    return 'ERR:' + str(dd.get('exception', {}).get('description') or dd.get('text'))[:700]
                return r.get('result', {}).get('value')
            self._on_event(m)
        return 'TIMEOUT'

    def shot(self, path=None, fmt='png', quality=None, timeout=40):
        p = {'format': fmt}
        if fmt == 'jpeg':
            p['quality'] = quality or 94
        mid = self.call('Page.captureScreenshot', p)
        t = time.time()
        self.ws.settimeout(1.0)
        while time.time() - t < timeout:
            try:
                m = json.loads(self.ws.recv())
            except Exception:
                continue
            if m.get('id') == mid:
                data = base64.b64decode(m['result']['data'])
                if path:
                    open(path, 'wb').write(data)
                return data
            self._on_event(m)
        return None

    def pump(self, sec=0.3):
        t = time.time()
        self.ws.settimeout(0.05)
        while time.time() - t < sec:
            try:
                self._on_event(json.loads(self.ws.recv()))
            except Exception:
                pass
        self.ws.settimeout(1.0)

    def wait_boot(self, sec=8.5):
        self.pump(sec)
        time.sleep(0.2)

    def close(self):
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
        try:
            if self._stderr_fh and not self._stderr_fh.closed:
                self._stderr_fh.close()
        except Exception:
            pass
        # 若 Chrome 异常退出（非主动 terminate 前正常退出），保留 stderr 供崩溃诊断
        try:
            rc = self.proc.returncode
            if rc is None or (isinstance(rc, int) and rc < 0 and rc not in (-15, -9, -2)):
                import shutil as _sh, time as _tm
                _dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '日志', 'chrome_crash_stderr_%d.log' % int(time.time()))
                os.makedirs(os.path.dirname(_dst), exist_ok=True)
                _sh.copyfile(self.chrome_stderr_path, _dst)
            else:
                try:
                    os.remove(self.chrome_stderr_path)
                except Exception:
                    pass
        except Exception:
            pass
        try:
            if getattr(self, 'tmp', None) and str(self.tmp).startswith('/tmp/') and os.path.exists(self.tmp):
                os.remove(self.tmp)
        except Exception:
            pass
