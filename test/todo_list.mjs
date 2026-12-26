#!/usr/bin/env node
// Test suite for tools/todo_list.html (ToDo List).
//
//   node test/todo_list.mjs              # everything, about 15 seconds
//   node test/todo_list.mjs core tabs    # named suites only
//
// Suites: core, tabs, undo, order, touch, timer, files, safe.
//
// What it promises: a task is never lost, not with the list open in two tabs, not to a damaged save, not to a file
// that is no backup; every change can be undone, and undoing it leaves alone what another tab did since; a task dragged
// to a place stays there, by mouse, by finger and by arrow keys; the timer ends when its minutes have passed on the
// clock, in a held-back tab and over a reload, and says so once. A list saved by the page before 2026-12-23 loads unchanged.
// `core` runs the DOM-free <script id="core"> in Node; the rest needs Playwright's Chromium, no server and no network.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync, writeFileSync, mkdtempSync} from 'node:fs';
import {join, extname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const picked = process.argv.slice(2);
let passes = 0, failures = 0;
const eq = (got, want, what) => {
    if (JSON.stringify(got) === JSON.stringify(want)) return passes++;
    failures++;
    console.log(`  FAIL  ${what}\n          got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ok = (v, what) => eq(!!v, true, what);

const suites = {};
let browser, base;
const MIN = 60000, NOON = new Date('2026-12-23T12:00:00Z');

suites.core = () => {
    const html = readFileSync(join(ROOT, 'tools/todo_list.html'), 'utf8');
    const C = vm.runInNewContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';TodoCore', {crypto, Date, JSON});
    const T = (id, o = {}) => ({id, title: id, notes: '', priority: 'medium', status: 'todo', dueDate: null, tags: [], subtasks: [], createdAt: '2026-01-01T00:00:00.000Z', order: 0, ...o});
    const ids = l => l.map(t => t.id).join(' ');
    // a list as the old page wrote it, nothing touched
    const old = [T('0b6f-1', {tags: ['a&b'], subtasks: [{text: 'x', done: true}], dueDate: '2026-12-24', status: 'progress', priority: 'urgent'}), T('m1abc', {order: 1, status: 'done'})];
    eq(C.tidy(old), old, 'a list of the old page loads unchanged');
    const odd = C.tidy([{title: 5}, null, 'x', {title: '', id: 'a'}, {title: 'b', id: 'a', priority: 'x', status: 9, dueDate: 'soon', tags: 'no', subtasks: [null, {}]}, {id: '1\');alert(1)//', title: 'c'}]);
    eq(odd.map(t => t.title), ['5', '', 'b', 'c'], 'a task with parts missing is kept');
    eq(new Set(odd.map(t => t.id)).size, 4, 'ids are unique');
    ok(odd.every(t => /^[\w-]+$/.test(t.id)), 'ids are safe to write into the page');
    eq([odd[2].priority, odd[2].status, odd[2].dueDate, odd[2].tags, odd[2].subtasks], ['medium', 'todo', null, [], [{text: '', done: false}]], 'unknown values become plain ones');
    for (const bad of ['', '{}', '[]', '[1]', '{"title":"x"}', '[{"name":"x"}]']) { let threw = 0; try { C.readBackup(bad); } catch { threw = 1; } eq(threw, 1, `not a backup: ${bad}`); }
    eq(C.readBackup('\uFEFF[{"title":"x"}]').length, 1, 'a byte order mark does no harm');

    const l = [T('low', {priority: 'low', dueDate: '2026-01-01'}), T('done', {priority: 'urgent', status: 'done'}), T('late', {dueDate: '2027-01-02', order: 1}), T('soon', {dueDate: '2026-12-31', order: 2}), T('none', {order: 3}), T('top', {priority: 'urgent', order: 4})];
    eq(ids(C.sorted(l, 'priority')), 'top soon late none low done', 'by priority, then date, then order');
    eq(ids(C.sorted(l, 'due')), 'low soon late top none done', 'by date, then priority');
    C.move(l, 'priority', 'low', 'top', false);
    eq(ids(C.sorted(l, 'mine')), 'low top soon late none done', 'moved before another one, the rest as it stood');
    C.move(l, 'mine', 'top', 'none', true);
    eq(ids(C.sorted(l, 'mine')), 'low soon late none top done', 'moved after another one');

    const a = [T('a'), T('b'), T('c')], before = C.snapshot(a);
    a[0].title = 'A!'; a.splice(1, 1); a.push(T('d'));
    const ch = C.diff(before, a);
    a[0].notes = 'from another tab'; a.push(T('e'));
    const back = C.undo(a, ch);
    eq(back.map(t => t.id).sort(), ['a', 'b', 'c', 'e'], 'undo: added goes, deleted returns, other tasks stay');
    eq([back[0].title, back[0].notes], ['a', 'from another tab'], 'undo touches only the field that was changed');
    eq(C.joined([{id: 'a', was: {title: ''}}], [{id: 'a', was: {title: 'x', notes: 'n'}}]), [{id: 'a', was: {title: '', notes: 'n'}}], 'joined steps go back to the first');

    const t = C.newTimer(), now = +NOON;
    t.endsAt = now + 25 * MIN;
    eq([C.timeLeft(t, now), C.timeLeft(t, now + 24.5 * MIN), C.settle(t, now + 25 * MIN - 1)], [1500, 30, null], 'the time left comes from the clock');
    eq([C.settle(t, now + 40 * MIN).at, t.phase, t.left, t.endsAt, t.sessions], [now + 25 * MIN, 'break', 300, null, 1], 'after work a break waits');
    const seq = [];
    for (let i = 0; i < 7; i++) { t.endsAt = now; C.settle(t, now); seq.push(t.phase); }
    eq(seq.join(' '), 'work break work break work longBreak work', 'every fourth break is a long one');
    eq(C.tidyTimer(JSON.stringify({...t, day: '2020-01-01'}), now).sessions, 0, 'the count starts again on another day');
    eq(C.timeLeft(C.tidyTimer(JSON.stringify({...t, phase: 'work', endsAt: now + 1e9}), now), now), 1500, 'a clock set back gives at most one full phase');
    eq(C.tidyTimer('{oops', now), C.newTimer(), 'a damaged timer is a new one');
};

const URL_ = 'tools/todo_list.html', errors = [];
async function visit(options = {}) {
    const c = await browser.newContext({viewport: {width: 1100, height: 800}, ...options});
    await c.route(u => u.hostname !== '127.0.0.1' && u.protocol.startsWith('http'), r => r.abort());
    c.setDefaultTimeout(5000);
    c.tab = async (before) => {
        const p = await c.newPage();
        p.on('pageerror', e => errors.push(e.message));
        if (before) await before(p);
        await p.goto(base + URL_, {waitUntil: 'load'});
        return p;
    };
    return c;
}
const add = async (p, title, prio) => { if (prio) await p.selectOption('#addPriority', prio); await p.fill('#addInput', title); await p.click('#addBtn'); };
const shown = p => p.locator('#contentArea .task-title').allInnerTexts();
const saved = p => p.evaluate(() => JSON.parse(localStorage.todo_v2_tasks || '[]'));
const row = (p, title) => p.locator('[data-task-id]', {hasText: title});
const undoKey = async p => { await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('Control+z'); };
const still = p => p.waitForTimeout(260); // tasks glide for 220 ms

suites.tabs = async () => {
    const c = await visit(), a = await c.tab();
    await add(a, 'milk');
    const b = await c.tab();
    await add(a, 'rent');
    await b.waitForFunction(() => document.body.innerText.includes('rent'), null, {timeout: 3000});
    await add(b, 'dentist');
    await a.waitForFunction(() => document.body.innerText.includes('dentist'), null, {timeout: 3000});
    eq((await saved(a)).map(t => t.title), ['milk', 'rent', 'dentist'], 'two tabs: every task is kept');
    // a tab that was frozen gets no message: it still must not write over the other one
    await b.evaluate(() => addEventListener('storage', e => e.stopImmediatePropagation(), true));
    await a.evaluate(() => { const l = JSON.parse(localStorage.todo_v2_tasks); l.push({...l[0], id: 'zz', title: 'written while b slept', order: 9}); localStorage.todo_v2_tasks = JSON.stringify(l); });
    await add(b, 'last');
    eq((await saved(b)).map(t => t.title), ['milk', 'rent', 'dentist', 'written while b slept', 'last'], 'a tab that slept adds to the stored list');
    // typing in the panel while the other tab adds something
    await row(a, 'milk').locator('[data-act=open]').click();
    await a.fill('#detailNotes', 'oat');
    await add(b, 'more');
    await a.waitForFunction(() => document.getElementById('contentArea').innerText.includes('more'));
    await a.press('#detailNotes', 'End');
    await a.keyboard.type(' milk');
    const l = await saved(a);
    eq([l.find(t => t.title === 'milk').notes, l.length], ['oat milk', 6], 'typing goes on while another tab adds');
    await c.close();
};

suites.undo = async () => {
    const c = await visit(), p = await c.tab();
    await add(p, 'one'); await add(p, 'two');
    const open = async t => { await row(p, t).locator('[data-act=open]').click(); };
    await open('one');
    await p.click('#detailTitle'); await p.keyboard.press('End'); await p.keyboard.type(' and more');
    await p.click('#detailNotes'); await p.keyboard.type('a note');
    await p.fill('#tagInput', '<b>x'); await p.press('#tagInput', 'Enter');
    await p.click('.subtask-add'); await p.keyboard.type('first'); await p.keyboard.press('Enter'); await p.keyboard.type('second');
    await p.click('.priority-option:has-text("urgent")');
    await p.click('.priority-option:has-text("In Progress")');
    let t = (await saved(p)).find(x => x.title.startsWith('one'));
    eq([t.title, t.notes, t.tags, t.subtasks.map(s => s.text), t.priority, t.status], ['one and more', 'a note', ['<b>x'], ['first', 'second'], 'urgent', 'progress'], 'the panel saves as one types');
    eq(await p.locator('.task-tag').innerText(), '<b>x', 'a tag is shown as text');
    // a tag typed and not confirmed: the next click adds it and still does its own work
    await p.fill('#tagInput', 'later'); await p.click('.priority-option:has-text("low")');
    t = (await saved(p)).find(x => x.id === t.id);
    eq([t.tags, t.priority], [['<b>x', 'later'], 'low'], 'the click that leaves the tag field counts');
    await undoKey(p); await undoKey(p);
    await p.keyboard.press('Escape');
    await p.locator('#overlay').waitFor({state: 'hidden'});
    await row(p, 'one').locator('[data-act=tick]').click();
    eq((await saved(p)).find(x => x.id === t.id).status, 'done', 'ticked');
    await undoKey(p);
    eq((await saved(p)).find(x => x.id === t.id).status, 'progress', 'undone tick: in progress as before');
    for (let i = 0; i < 2; i++) await undoKey(p);
    t = (await saved(p)).find(x => x.id === t.id);
    eq([t.status, t.priority, t.subtasks.length], ['todo', 'medium', 2], 'status and priority undone, one step each');
    for (let i = 0; i < 8; i++) await undoKey(p); // 7 steps in the panel, then the second task
    eq((await saved(p)).map(x => [x.title, x.notes, x.tags.length, x.subtasks.length]), [['one', '', 0, 0]], 'back to the start: a run of typing is one step');
    // the notice's own Undo, after something else was done
    await add(p, 'gone'); await row(p, 'gone').hover(); await row(p, 'gone').locator('[data-act=delete]').click();
    await add(p, 'later');
    await p.locator('.toast', {hasText: 'deleted'}).locator('.toast-undo').click();
    eq((await shown(p)).sort(), ['gone', 'later', 'one'], 'Undo on a notice undoes what the notice says');
    await c.close();
};

const drag = async (p, from, to, below) => {
    await still(p);
    const a = await row(p, from).boundingBox(), b = await row(p, to).boundingBox();
    await p.mouse.move(a.x + 150, a.y + 12); await p.mouse.down();
    await p.mouse.move(a.x + 155, a.y + 20, {steps: 3}); await p.mouse.move(b.x + 150, b.y + (below ? b.height - 4 : 4), {steps: 6});
    await p.mouse.up(); await still(p);
};
suites.order = async () => {
    const c = await visit(), p = await c.tab();
    for (const [t, prio] of [['one'], ['two'], ['three'], ['HIGH', 'high']]) await add(p, t, prio);
    eq(await shown(p), ['HIGH', 'one', 'two', 'three'], 'by priority first');
    await drag(p, 'three', 'HIGH');
    eq([await shown(p), await p.inputValue('#sortBy')], [['three', 'HIGH', 'one', 'two'], 'mine'], 'dragged over a higher priority and stays');
    ok(!await p.locator('.detail-panel.open').count(), 'a drag opens nothing');
    await p.reload();
    eq(await shown(p), ['three', 'HIGH', 'one', 'two'], 'the order is there after a reload');
    await add(p, 'four');
    await drag(p, 'three', 'two', true);
    eq(await shown(p), ['HIGH', 'one', 'two', 'three', 'four'], 'a new task goes last; dropped below another one');
    await undoKey(p);
    eq(await shown(p), ['three', 'HIGH', 'one', 'two', 'four'], 'a drag can be undone');
    await row(p, 'one').locator('.grip').focus(); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp');
    eq(await shown(p), ['one', 'three', 'HIGH', 'two', 'four'], 'arrow keys move it, and the handle keeps the focus');
    await p.locator('.checkbox-wrap input').first().focus(); await p.keyboard.press('Space');
    eq([await shown(p), await p.evaluate(() => document.activeElement.closest('[data-task-id]').innerText.trim())], [['three', 'HIGH', 'two', 'four', 'one'], 'three'], 'ticked by keyboard: the focus stays in its place');
    await drag(p, 'three', 'one', true);
    eq(await shown(p), ['HIGH', 'two', 'four', 'three', 'one'], 'dropped below a finished task: last of the open ones');
    await undoKey(p); await undoKey(p);
    await p.selectOption('#sortBy', 'priority');
    eq((await shown(p))[0], 'HIGH', 'back to priority');
    for (let i = 0; i < 20; i++) await add(p, 'filler ' + i, 'low');
    await row(p, 'HIGH').locator('.grip').focus();
    for (let i = 0; i < 16; i++) await p.keyboard.press('ArrowDown');
    ok(await p.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return document.activeElement.dataset.act === 'move' && r.top > 0 && r.bottom < document.querySelector('.add-bar').getBoundingClientRect().top; }), 'moved far by arrow keys, still in sight');
    await p.evaluate(() => { const l = JSON.parse(localStorage.todo_v2_tasks).filter(t => !t.title.startsWith('filler')); localStorage.todo_v2_tasks = JSON.stringify(l); });
    await p.reload();
    await p.selectOption('#sortBy', 'priority');
    // board
    await p.click('#viewBoard');
    await still(p);
    const a = await row(p, 'two').boundingBox(), col = await p.locator('[data-status=progress]').boundingBox();
    await p.mouse.move(a.x + 40, a.y + 12); await p.mouse.down(); await p.mouse.move(col.x + 60, col.y + 30, {steps: 6}); await p.mouse.up();
    eq([await p.locator('[data-status=progress] .task-title').allInnerTexts(), await p.inputValue('#sortBy')], [['two'], 'priority'], 'a card into an empty column; the order stays by priority');
    await row(p, 'two').locator('.grip').focus(); await p.keyboard.press('ArrowRight');
    eq((await saved(p)).find(t => t.title === 'two').status, 'done', 'arrow right: next column');
    const b = await row(p, 'one').boundingBox();
    await p.mouse.move(b.x + 40, b.y + 12); await p.mouse.down(); await p.mouse.move(col.x + 60, col.y + 30, {steps: 6}); await p.keyboard.press('Escape'); await p.mouse.up();
    eq([(await saved(p)).find(t => t.title === 'one').status, await p.locator('.ghost, .drop-line').count()], ['todo', 0], 'Escape lets go');
    await c.close();
};

suites.touch = async () => {
    const c = await visit({viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true}), p = await c.tab(), cdp = await c.newCDPSession(p);
    for (const t of ['one', 'two', 'three']) await add(p, t);
    await still(p);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y}]});
    const pull = async (from, x, y) => {
        const r = await from.boundingBox(), sx = r.x + r.width / 2, sy = r.y + r.height / 2;
        await touch('touchStart', sx, sy);
        for (let i = 1; i <= 8; i++) { await touch('touchMove', sx + (x - sx) * i / 8, sy + (y - sy) * i / 8); await p.waitForTimeout(16); }
        await touch('touchEnd'); await still(p);
    };
    const top = await row(p, 'one').boundingBox();
    await pull(row(p, 'three').locator('.grip'), 200, top.y + 4);
    eq(await shown(p), ['three', 'one', 'two'], 'a finger moves a task by its handle');
    await p.tap('#viewBoard'); await still(p);
    await p.evaluate(() => document.querySelector('.col-progress').scrollIntoView({block: 'end'}));
    await p.evaluate(() => scrollBy(0, 140)); await still(p);
    const col = await p.locator('.col-progress').boundingBox();
    await pull(row(p, 'two').locator('.grip'), 200, col.y + 40);
    eq((await saved(p)).find(t => t.title === 'two').status, 'progress', 'a finger moves a card to the next column');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing wider than the phone');
    // held at the lower edge the page moves along, but not past the board, and the card can be brought back
    for (let i = 0; i < 4; i++) await add(p, 'more ' + i);
    await p.evaluate(() => scrollTo(0, 0)); await still(p);
    const g = await row(p, 'one').locator('.grip').boundingBox();
    await touch('touchStart', g.x + 10, g.y + 10); await touch('touchMove', g.x, g.y + 40); await touch('touchMove', 200, 545);
    await p.waitForTimeout(3500);
    const end = await p.evaluate(() => [document.querySelector('.col-done').getBoundingClientRect().bottom, document.querySelector('.add-bar').getBoundingClientRect().top]);
    ok(end[0] > 300 && end[0] <= end[1], `the page stops at the end of the board (${end})`);
    const mid = await p.locator('.col-progress').boundingBox();
    await touch('touchMove', 200, mid.y + 60);
    await p.waitForTimeout(100);
    const card = await p.locator('.ghost').boundingBox();
    ok(card.y < mid.y + 60 && card.y + card.height > mid.y + 60, `the card is under the finger (${[card.y, card.height, mid.y + 60]})`);
    await touch('touchEnd'); await still(p);
    eq((await saved(p)).find(t => t.title === 'one').status, 'progress', 'and lands in the column');
    // the panel: a subtask's delete button can be seen, says what it did, and gives it back
    await row(p, 'one').locator('[data-act=open]').tap();
    await p.tap('.subtask-add'); await p.keyboard.type('milk'); await p.keyboard.press('Enter'); await p.keyboard.type('coffee'); await p.keyboard.press('Enter');
    eq(await p.locator('.subtask-delete').first().evaluate(e => getComputedStyle(e).opacity), '1', 'the delete button shows');
    await p.locator('.subtask-delete').first().tap();
    await p.locator('.toast', {hasText: 'Subtask deleted'}).locator('.toast-undo').tap();
    const y = await p.evaluate(() => scrollY);
    await p.evaluate(() => { document.querySelector('.detail-body').scrollTop = 9999; });
    await cdp.send('Input.synthesizeScrollGesture', {x: 200, y: 400, yDistance: -300, gestureSourceType: 'touch'});
    eq(await p.evaluate(() => scrollY), y, 'a swipe in the panel does not move the list behind it');
    await p.locator('#detailPanel .btn-icon').tap(); await still(p);
    eq((await saved(p)).find(t => t.title === 'one').subtasks.map(s => s.text), ['milk', 'coffee'], 'undone, and the empty line is gone');
    await c.close();
};

suites.timer = async () => {
    const c = await visit(), clock = p => p.clock.install({time: NOON}), p = await c.tab(clock), title = await p.title();
    const time = () => p.locator('.timer-time').innerText();
    await p.click('#timerToggle'); await p.click('.timer-btn-start');
    ok(await p.evaluate(() => document.activeElement.classList.contains('timer-btn-pause')), 'the keyboard stays on the button');
    await p.clock.runFor(MIN);
    eq([await time(), await p.title()], ['24:00', '24:00 Focus'], 'a minute later');
    await p.clock.fastForward(20 * MIN); // the page's own timers run once in all this time, as in a held-back tab
    eq(await time(), '04:00', 'a held-back tab loses no time');
    await p.click('.timer-btn-pause'); await p.clock.runFor(5 * MIN);
    eq([await time(), await p.title()], ['04:00', title], 'paused');
    await p.click('.timer-btn-start');
    await p.reload(); await p.clock.runFor(MIN);
    eq(await time(), '03:00', 'it runs on over a reload');
    const q = await c.tab(async q => q.clock.install({time: new Date(await p.evaluate(() => Date.now()))}));
    await p.clock.runFor(3 * MIN + 1000);
    eq([await time(), await p.locator('.toast', {hasText: 'Focus session done'}).count()], ['05:00', 1], 'done: the break waits');
    await q.clock.runFor(4 * MIN);
    eq([await q.locator('.timer-time').innerText(), await q.locator('.toast', {hasText: /session|Break/}).count()], ['05:00', 0], 'a second tab follows and does not ring again');
    ok((await p.locator('.timer-title').innerText()).includes('1 done today'), 'counted once');
    await c.close();
};

suites.files = async () => {
    const dir = mkdtempSync(join(tmpdir(), 'todo-')), file = (n, s) => { writeFileSync(join(dir, n), s); return join(dir, n); };
    const c = await visit(), p = await c.tab();
    await add(p, 'mine');
    await p.click('#exportBtn');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#fileButtons button:has-text("Save 1 task")')]);
    const back = readFileSync(await dl.path(), 'utf8');
    eq(JSON.parse(back), await saved(p), 'the backup is the list');
    ok(/^tasks-\d{4}-\d\d-\d\d\.json$/.test(dl.suggestedFilename()), 'its name has the day');
    await p.setInputFiles('#importField', file('bad.json', '{"a":1}'));
    ok(!await p.locator('dialog[open]').count(), 'said in a line, not in a window that stops the next file');
    eq(await shown(p), ['mine'], 'a file that is no backup changes nothing');
    await p.setInputFiles('#importField', file('more.json', JSON.stringify([...JSON.parse(back), {title: 'theirs'}])));
    await p.click('#fileButtons button:has-text("Add")');
    eq(await shown(p), ['mine', 'theirs'], 'added, nothing twice');
    await p.setInputFiles('#importField', file('new.json', '[{"title":"new"}]'));
    await p.click('#fileButtons button:has-text("Replace")');
    eq(await shown(p), ['new'], 'replaced');
    await undoKey(p);
    eq(await shown(p), ['mine', 'theirs'], 'and undone');
    await c.close();
};

suites.safe = async () => {
    const c = await visit(), p = await c.tab();
    eq(await p.evaluate(() => Object.keys(localStorage).filter(k => k !== 'homescreen.v1').length), 0, 'a first visit stores nothing');
    await p.evaluate(() => { localStorage.todo_v2_tasks = '[{"title":"half'; });
    await p.reload();
    await add(p, 'fresh');
    eq(await p.evaluate(() => localStorage.todo_v2_tasks_damaged), '[{"title":"half', 'a list that cannot be read is put aside, not written over');
    await p.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
    await add(p, 'no room'); await add(p, 'still none');
    eq([await shown(p), await p.locator('.toast', {hasText: 'not letting the page save'}).count()], [['fresh', 'no room', 'still none'], 1], 'a full browser: said once, nothing lost on screen');
    const q = await c.tab(q => q.addInitScript(() => Object.defineProperty(window, 'localStorage', {get() { throw new Error('blocked'); }})));
    await add(q, 'works');
    eq(await shown(q), ['works'], 'works where storage is blocked');
    await c.close();
};

const run = Object.keys(suites).filter(n => !picked.length || picked.includes(n));
if (run.some(n => n !== 'core')) {
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml'};
    const server = createServer((q, r) => {
        const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
        r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
    });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    server.unref();
    base = `http://127.0.0.1:${server.address().port}/`;
    browser = await createRequire(import.meta.url)('playwright').chromium.launch();
}
const todo = [...run];
await Promise.all([0, 1, 2].map(async () => {
    for (let n; n = todo.shift();) try { await suites[n](); console.log(`${n}: ran`); } catch (e) { failures++; console.log(`  FAIL  ${n} stopped: ${e.message.split('\n').slice(0, 14).join(' ')}`); }
}));
await browser?.close();
eq(errors, [], 'no errors on the page');
console.log(failures ? `${failures} failed, ${passes} passed` : `ToDo List: all ${passes} checks passed`);
process.exit(failures ? 1 : 0);
