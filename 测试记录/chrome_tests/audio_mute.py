# -*- coding: utf-8 -*-
"""Automated test unified mute — TEST HARNESS ONLY (never shipped in game HTML).

Mechanism:
1) Browser output layer: Chrome '--mute-audio' flag on all automated Chrome instances.
2) In-page Web Audio layer (injected at documentStart):
   Intercepts AudioNode.prototype.connect so every connection destined for ctx.destination
   (speakers) is rerouted through a dedicated per-context silent GainNode (gain.value === 0).
   Game's internal buses (sfxBus, musicBus, BGM, ambience, reverb, master) and volume params
   (OPTS.music/sfx/amb, SV opts) run and update 100% unchanged -> Web Audio CPU processing and
   game audio logic are preserved identically (critical for fair A/B perf). Speaker amplitude = 0.
   Applies to any future/re-created AudioContext and survives resume()/scene switches.
3) HTMLMediaElement (HTMLAudioElement etc.) play() forced muted=true, volume=0.
"""

TEST_MUTE_JS = r"""(function () {
  if (window.__NS_TEST_MUTE_INIT__) return;
  window.__NS_TEST_MUTE_INIT__ = true;
  var stats = { version: 'TEST-MUTE-1.0', enabled: true, connectCalls: 0, interceptedToDest: 0,
                contextsCreated: 0, resumeCalls: 0, htmlPlayMuted: 0 };
  var silentMap = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;
  var ctxList = [];
  var OrigAC = window.AudioContext || null;
  var origConnect = (window.AudioNode && AudioNode.prototype.connect) ? AudioNode.prototype.connect : null;

  function getSilentBus(ctx) {
    if (!ctx || !origConnect) return null;
    var b = silentMap ? silentMap.get(ctx) : ctx.__nsTestSilentBus;
    if (!b) {
      b = ctx.createGain();
      b.gain.value = 0; // owned only by test harness; game never holds a reference
      origConnect.call(b, ctx.destination);
      if (silentMap) silentMap.set(ctx, b); else try { Object.defineProperty(ctx, '__nsTestSilentBus', { value: b, configurable: false }); } catch (e) { ctx.__nsTestSilentBus = b; }
    }
    return b;
  }

  if (origConnect) {
    AudioNode.prototype.connect = function (destination) {
      stats.connectCalls++;
      var ctx = null;
      try { ctx = this.context; } catch (e) {}
      if (ctx && destination && destination === ctx.destination) {
        stats.interceptedToDest++;
        var bus = getSilentBus(ctx);
        var rest = Array.prototype.slice.call(arguments, 1);
        return origConnect.apply(this, [bus].concat(rest));
      }
      return origConnect.apply(this, arguments);
    };
  }

  function wrapAC(C) {
    if (!C) return C;
    function Wrapped() {
      var a = Array.prototype.slice.call(arguments);
      var ctx;
      if (a.length === 0) ctx = new C();
      else ctx = new C(a[0]);
      stats.contextsCreated++;
      ctxList.push(ctx);
      try { getSilentBus(ctx); } catch (e) {}
      return ctx;
    }
    Wrapped.prototype = C.prototype;
    try { if (Object.setPrototypeOf) Object.setPrototypeOf(Wrapped, C); } catch (e) {}
    return Wrapped;
  }
  if (window.AudioContext) window.AudioContext = wrapAC(window.AudioContext);
  if (window.webkitAudioContext) window.webkitAudioContext = wrapAC(window.webkitAudioContext);

  if (NativeACProto()) {
    var origResume = NativeACProto().resume;
    if (origResume) NativeACProto().resume = function () {
      stats.resumeCalls++;
      try { var b = getSilentBus(this); if (b) b.gain.value = 0; } catch (e) {}
      return origResume.apply(this, arguments);
    };
  }
  function NativeACProto() { return OrigAC && OrigAC.prototype; }

  if (window.HTMLMediaElement && window.HTMLMediaElement.prototype.play) {
    var op = window.HTMLMediaElement.prototype.play;
    window.HTMLMediaElement.prototype.play = function () {
      stats.htmlPlayMuted++;
      try { this.muted = true; this.volume = 0; } catch (e) {}
      return op.apply(this, arguments);
    };
  }

  window.__NS_TEST_AUDIO__ = {
    stats: stats,
    snapshot: function () {
      var out = [];
      for (var i = 0; i < ctxList.length; i++) {
        var c = ctxList[i], b = getSilentBus(c);
        out.push({ state: c.state, silentGain: b ? b.gain.value : null });
      }
      return { stats: stats, contexts: out };
    },
    // test-only verification: create a probe oscillator straight to destination and check it routes to silent bus
    probeDirectToDestination: function () {
      var c = ctxList[0] || new window.AudioContext();
      var before = stats.interceptedToDest;
      var o = c.createOscillator(), g = c.createGain();
      g.gain.value = 0.0001; o.connect(g); var r = g.connect(c.destination); o.start();
      var after = stats.interceptedToDest;
      setTimeout(function () { try { o.stop(); } catch (e) {} }, 30);
      return { interceptedIncrement: after - before, silentGain: getSilentBus(c).gain.value, ctxState: c.state };
    }
  };
})();
"""
