// A stand-in for the browser's speechSynthesis, for headless Chromium, which has no voices on Linux.
// Injected with page.addInitScript before tools/text_to_speech.html loads. It behaves like Chrome's: voices arrive a
// moment after load with a voiceschanged event, an utterance fires start, a word boundary (with charLength) for every
// word at the pace of its rate, then end; cancel() ends the current utterance with error 'interrupted' and drops the
// queue. window.__tts records every utterance spoken: {text, voice, lang, rate, pitch, volume}.
// Options before load: window.__ttsVoices = [...] replaces the voice list, window.__ttsMsPerWord sets the pace at 1x.
(function () {
  const VOICES = window.__ttsVoices || [
    {name: 'Samantha', lang: 'en-US', localService: true, default: true},
    {name: 'Daniel', lang: 'en-GB', localService: true},
    {name: 'Anna', lang: 'de-DE', localService: true},
    {name: 'Amélie', lang: 'fr-CA', localService: true},
    {name: 'Kyoko', lang: 'ja-JP', localService: true},
    {name: 'Google US English', lang: 'en-US', localService: false},
    {name: 'Google Deutsch', lang: 'de-DE', localService: false},
    {name: 'Google español', lang: 'es-ES', localService: false}
  ];
  class Voice { constructor(o) { Object.assign(this, {voiceURI: o.name, default: false}, o); } }
  const voices = VOICES.map(v => new Voice(v));
  let ready = false, queue = [], cur = null, timers = [], paused = false;
  const listeners = {};
  const fire = (u, type, extra) => { const e = Object.assign({type, utterance: u, charIndex: 0, charLength: 0, elapsedTime: 0, name: ''}, extra || {}); if (typeof u['on' + type] === 'function') u['on' + type](e); };
  window.__tts = [];
  function run() {
    if (cur || paused || !queue.length) return;
    cur = queue.shift();
    const u = cur;
    window.__tts.push({text: u.text, voice: u.voice && u.voice.name, lang: u.lang, rate: u.rate, pitch: u.pitch, volume: u.volume});
    const ms = (window.__ttsMsPerWord || 330) / (u.rate || 1);
    const words = [...u.text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’\-]*/gu)];
    timers.push(setTimeout(() => {
      if (cur !== u) return;
      fire(u, 'start');
      words.forEach((m, k) => timers.push(setTimeout(() => { if (cur === u) fire(u, 'boundary', {name: 'word', charIndex: m.index, charLength: m[0].length}); }, k * ms)));
      timers.push(setTimeout(() => { if (cur !== u) return; cur = null; fire(u, 'end'); run(); }, Math.max(1, words.length) * ms + 20));
    }, 10));
  }
  const synth = {
    get speaking() { return !!cur; }, get pending() { return queue.length > 0; }, get paused() { return paused; },
    getVoices() { return ready ? voices.slice() : []; },
    speak(u) { queue.push(u); run(); },
    cancel() { const u = cur; queue = []; cur = null; timers.forEach(clearTimeout); timers = []; if (u) fire(u, 'error', {error: 'interrupted'}); },
    pause() { paused = true; }, resume() { paused = false; run(); },
    addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); },
    removeEventListener(t, f) { listeners[t] = (listeners[t] || []).filter(x => x !== f); },
    onvoiceschanged: null
  };
  class Utterance { constructor(text) { this.text = text || ''; this.lang = ''; this.voice = null; this.rate = 1; this.pitch = 1; this.volume = 1; } }
  Object.defineProperty(window, 'speechSynthesis', {value: synth, configurable: true});
  window.SpeechSynthesisUtterance = Utterance;
  setTimeout(() => { ready = true; (listeners.voiceschanged || []).forEach(f => f({type: 'voiceschanged'})); if (synth.onvoiceschanged) synth.onvoiceschanged({}); }, 50);
})();
