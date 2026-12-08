#!/usr/bin/env node
// Test suite for tools/keyboard_tester.html (Keyboard Tester).
//
// Runs the page's DOM-free <script id="core"> block in Node. A keyboard tester promises that the map
// it draws is a real keyboard (ANSI 104 / ISO 105 keys full size, no key twice, nothing overlapping,
// every code a W3C UI Events KeyboardEvent.code), that a key counts as working once a press or a lone
// release is seen, that auto-repeat is not a press, that two presses of one key inside 80 ms are
// flagged as chatter and a human double tap is not, that rollover counts keys held at once and a blur
// releases them, and that the labels match the four layouts the page has offered since 2024.
// No browser, no server.
//
//   node test/keyboard_tester.mjs                 # everything
//   node test/keyboard_tester.mjs layout session  # named suites only
//
// Suites: layout, legends, session, settings.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'keyboard_tester.html');
const ALL = ['layout', 'legends', 'session', 'settings'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const K = ctx.module.exports;

// The W3C "UI Events KeyboardEvent code Values" names for the keys a full-size board has.
const W3C = new Set(('Backquote Backslash BracketLeft BracketRight Comma Digit0 Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 ' +
  'Equal IntlBackslash KeyA KeyB KeyC KeyD KeyE KeyF KeyG KeyH KeyI KeyJ KeyK KeyL KeyM KeyN KeyO KeyP KeyQ KeyR KeyS KeyT KeyU KeyV KeyW KeyX KeyY KeyZ ' +
  'Minus Period Quote Semicolon Slash AltLeft AltRight Backspace CapsLock ContextMenu ControlLeft ControlRight Enter MetaLeft MetaRight ShiftLeft ShiftRight Space Tab ' +
  'Delete End Home Insert PageDown PageUp ArrowDown ArrowLeft ArrowRight ArrowUp NumLock Numpad0 Numpad1 Numpad2 Numpad3 Numpad4 Numpad5 Numpad6 Numpad7 Numpad8 Numpad9 ' +
  'NumpadAdd NumpadDecimal NumpadDivide NumpadEnter NumpadMultiply NumpadSubtract Escape F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 PrintScreen ScrollLock Pause').split(' '));

if (suites.includes('layout')) {
  section('layout');
  const counts = {ansi: {full: 104, tkl: 87, main: 74}, iso: {full: 105, tkl: 88, main: 75}};
  for (const form of ['ansi', 'iso']) for (const size of ['full', 'tkl', 'main']) {
    const L = K.buildLayout(form, size), tag = `${form}/${size}`;
    eq(L.keys.length, counts[form][size], `${tag} key count`);
    const codes = L.keys.map(k => k.code);
    eq(new Set(codes).size, codes.length, `${tag} no code twice`);
    check(codes.every(c => W3C.has(c)), `${tag} every code is a W3C code`, codes.filter(c => !W3C.has(c)).join(','));
    check(L.keys.every(k => k.x >= 0 && k.y >= 0 && k.x + k.w <= L.width + 1e-9 && k.y + k.h <= L.height + 1e-9), `${tag} inside the board`);
    let overlap = null;
    for (let i = 0; i < L.keys.length; i++) for (let j = i + 1; j < L.keys.length; j++) {
      const a = L.keys[i], b = L.keys[j];
      if (a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9) {
        // the ISO Enter's bounding box covers the gap left of its lower half, where nothing sits
        if (!(a.shape === 'iso' || b.shape === 'iso') || !isoOk(a.shape === 'iso' ? a : b, a.shape === 'iso' ? b : a)) overlap = overlap || `${a.code}/${b.code}`;
      }
    }
    eq(overlap, null, `${tag} no keys overlap`);
    // each main row is 15u wide, as on a real board
    for (const y of [1.25, 2.25, 3.25, 4.25, 5.25]) {
      const row = L.keys.filter(k => k.y <= y && k.y + k.h > y && k.x < 15);
      const right = Math.max(...row.map(k => k.x + k.w));
      eq(right, 15, `${tag} row ${y} ends at 15u`);
    }
  }
  function isoOk(enter, other) { return !(other.x < enter.x + 0.25 && other.y >= enter.y + 1 - 1e-9) ? false : true; }
  eq(K.buildLayout('ansi', 'full').keys.find(k => k.code === 'Space').w, 6.25, 'space bar is 6.25u');
  eq(K.buildLayout('xyz', 'nonsense').form, 'ansi', 'unknown form falls back to ANSI');
  eq(K.buildLayout('xyz', 'nonsense').keys.length, 104, 'unknown size falls back to full');
}

if (suites.includes('legends')) {
  section('legends');
  const lab = (c, s, o) => K.label(c, s, o);
  eq(['KeyQ', 'KeyW', 'KeyY', 'KeyZ'].map(c => lab(c, 'qwerty')), ['Q', 'W', 'Y', 'Z'], 'qwerty letters');
  eq(['KeyY', 'KeyZ', 'Semicolon', 'Minus'].map(c => lab(c, 'qwertz')), ['Z', 'Y', 'Ö', 'ß'], 'qwertz swaps Y/Z and has umlauts');
  eq(['KeyQ', 'KeyA', 'KeyW', 'Semicolon', 'KeyM', 'Digit2'].map(c => lab(c, 'azerty')), ['A', 'Q', 'Z', 'M', ',', 'é'], 'azerty');
  eq(['KeyQ', 'KeyE', 'KeyS', 'KeyL', 'Semicolon', 'Slash'].map(c => lab(c, 'dvorak')), ["'", '.', 'O', 'N', 'S', 'Z'], 'dvorak');
  eq(lab('MetaLeft', 'qwerty'), 'Win', 'Meta is Win off a Mac');
  eq(lab('MetaLeft', 'qwerty', {mac: true}), '⌘', 'Meta is ⌘ on a Mac');
  eq(lab('KeyZ', 'auto', {map: {KeyZ: 'y'}}), 'Y', 'the system layout map wins');
  eq(lab('Numpad7', 'qwerty'), '7', 'numpad digit');
  eq(lab('F11', 'qwerty'), 'F11', 'F key');
  eq(lab('Lang1', 'qwerty'), 'Lang1', 'unknown code shows its name');
  eq(lab('KeyA', 'klingon'), 'A', 'unknown layout falls back to qwerty');
  // learn(): the legend a keypress reveals
  eq(K.learn({code: 'KeyZ', key: 'y'}), 'Y', 'learn a letter');
  eq(K.learn({code: 'KeyA', key: 'a', ctrlKey: true}), null, 'no learning under Ctrl');
  eq(K.learn({code: 'Digit2', key: '"', shiftKey: true}), null, 'no learning from shifted digits');
  eq(K.learn({code: 'Space', key: ' '}), null, 'space is not a legend');
  eq(K.learn({code: 'Enter', key: 'Enter'}), null, 'named keys are not legends');
  eq(K.learn({code: 'Semicolon', key: 'ö'}), 'Ö', 'non-ASCII legend');
  eq(K.learn({code: 'KeyA', key: '😀'}), '😀', 'astral character counts as one');
  eq(K.learn({code: '', key: 'a'}), null, 'no code, nothing to learn');
  eq(['de-DE', 'de-CH', 'fr-FR', 'fr-CA', 'en-US', 'cs'].map(K.guessLegend), ['qwertz', 'qwertz', 'azerty', 'qwerty', 'qwerty', 'qwertz'], 'legend from language');
  eq(['en-US', 'en-GB', 'de-DE', 'ja-JP', ''].map(K.guessForm), ['ansi', 'iso', 'iso', 'ansi', 'iso'], 'shape from language');
  // the info line the old page showed, kept for Copy
  eq(K.infoLine({key: 'a', code: 'KeyA', keyCode: 65}), 'Key: a | Code: KeyA | Key Code: 65', 'info line');
  eq(K.infoLine({key: ' ', code: 'Space', keyCode: 32}), 'Key: Space | Code: Space | Key Code: 32', 'space is named');
  eq(K.infoLine({key: 'Unidentified', code: '', keyCode: 229}), 'Key: Unidentified | Code: (none) | Key Code: 229', 'on-screen keyboard event');
}

if (suites.includes('session')) {
  section('session');
  const s = new K.Session(), full = K.buildLayout('ansi', 'full');
  const d = (code, t, o) => s.keydown(Object.assign({code}, o), t), u = (code, t) => s.keyup({code}, t);
  eq(s.progress(full).tested, 0, 'nothing tested at start');
  eq(d('KeyA', 0).kind, 'press', 'first press');
  eq(d('KeyA', 30, {repeat: true}).kind, 'repeat', 'auto-repeat is not a press');
  eq(d('KeyA', 60).kind, 'repeat', 'a second keydown with no keyup between is not a press');
  eq(u('KeyA', 500).held, 500, 'held time');
  eq(s.counts.KeyA, 1, 'counted once');
  // human double tap: ~120 ms apart
  d('KeyB', 1000); u('KeyB', 1050); const tap = d('KeyB', 1130); u('KeyB', 1180);
  eq(tap.chatter, false, 'a 130 ms double tap is a person');
  // chatter: bounce 20 ms after release
  d('KeyC', 2000); u('KeyC', 2030); const ch = d('KeyC', 2045); u('KeyC', 2100);
  eq(ch.chatter, true, 'second press 45 ms later is chatter');
  eq(ch.gap, 45, 'chatter gap');
  eq(s.chatterCount, 1, 'one chatter');
  d('KeyD', 3000); u('KeyD', 3079.9); eq(d('KeyD', 3079.99).chatter, true, 'just under 80 ms is chatter'); u('KeyD', 3100);
  d('KeyE', 4000); u('KeyE', 4040); eq(d('KeyE', 4080).chatter, false, 'exactly 80 ms is not'); u('KeyE', 4100);
  // rollover
  ['ShiftLeft', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT'].forEach((c, i) => d(c, 5000 + i));
  eq(s.maxRoll, 6, 'six held at once');
  eq(s.heldCodes().length, 6, 'six held now');
  eq(s.blur().length, 6, 'blur releases what was held');
  eq(s.heldCodes().length, 0, 'nothing stuck after blur');
  eq(s.maxRoll, 6, 'the record survives a blur');
  // Print Screen on Windows: only a keyup
  eq(u('PrintScreen', 6000).kind, 'orphan', 'release without press');
  check(s.tested.PrintScreen, 'a lone release proves the key');
  eq(s.counts.PrintScreen, 1, 'a lone release counts once');
  u('PrintScreen', 6100); eq(s.counts.PrintScreen, 1, 'a second lone release does not count again');
  // keys not on the map
  d('Numpad5', 7000); u('Numpad5', 7010);
  const tkl = K.buildLayout('ansi', 'tkl'), p = s.progress(tkl);
  check(p.tested <= p.total, 'tested never exceeds total (old page went over 100%)');
  eq(p.extras, ['Numpad5'], 'off-map keys listed separately');
  eq(s.progress(full).extras, [], 'on the full map it is not extra');
  eq(s.keydown({code: ''}, 8000).kind, 'ignored', 'empty code ignored');
  eq(s.keyup({code: ''}, 8000).kind, 'ignored', 'empty code release ignored');
  d('MediaPlayPause', 9000); eq(s.progress(full).extras.includes('MediaPlayPause'), true, 'media key listed');
  // every key once -> 100%
  const t = new K.Session(); full.keys.forEach((k, i) => { t.keydown({code: k.code}, i * 200); t.keyup({code: k.code}, i * 200 + 50); });
  eq(t.progress(full).pct, 100, 'all 104 -> 100%');
  eq(t.chatterCount, 0, 'no chatter in a clean pass');
  t.reset(); eq(t.progress(full).tested, 0, 'reset clears');
  // clock going backwards (timeStamp from another origin) must not flag chatter
  const r = new K.Session(); r.keydown({code: 'KeyA'}, 1000); r.keyup({code: 'KeyA'}, 1010);
  eq(r.keydown({code: 'KeyA'}, 5).chatter, false, 'negative gap is not chatter');
}

if (suites.includes('settings')) {
  section('settings');
  eq(K.parseSettings({layout: 'QWERTZ'}), {legend: 'qwertz'}, 'URL layout, any case');
  eq(K.parseSettings({layout: 'colemak', form: 'jis', size: '60'}), {}, 'unknown values dropped');
  eq(K.parseSettings({legend: 'auto', form: 'iso', size: 'tkl', theme: 'dark'}), {legend: 'auto', form: 'iso', size: 'tkl', theme: 'dark'}, 'saved shape');
  eq(K.parseSettings(null), {}, 'nothing');
  eq(K.parseSettings({layout: '<script>'}), {}, 'garbage');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
