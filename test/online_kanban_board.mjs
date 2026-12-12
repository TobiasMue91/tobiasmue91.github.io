#!/usr/bin/env node
// Test suite for tools/online_kanban_board.html (Online Kanban Board).
//
// Runs the page's DOM-free <script id="core"> block in Node. A board kept only in the browser promises
// three things: what an older version of the page saved comes back intact (and broken storage never
// breaks the page), a file brought in is either a board or a plain-words refusal that changes nothing,
// and what goes out (backup, CSV, Markdown) is the board, all of it, readable by the program it is for.
// Due dates count whole calendar days, so "Tomorrow" means tomorrow in every time zone. Expected values
// are written by hand from RFC 4180, the Trello export shape and the calendar, not copied from the page.
//
//   node test/online_kanban_board.mjs              # everything
//   node test/online_kanban_board.mjs dates csv    # named suites only
//
// Suites: dates, storage, import, trello, edits, search, csv, markdown, text, backup.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'online_kanban_board.html');
const ALL = ['dates', 'storage', 'import', 'trello', 'edits', 'search', 'csv', 'markdown', 'text', 'backup'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(process.env.KB_CORE || PAGE, 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
const src = m ? m[1] : html;
const ctx = {module: {exports: {}}, Date, JSON, Math, String, Array, Object, Number, isNaN};
vm.runInNewContext(src, ctx);
const K = ctx.module.exports;
const plain = x => JSON.parse(JSON.stringify(x));
const store = o => k => (k in o ? o[k] : null);

if (suites.includes('dates')) {
  section('dates');
  const D = [
    ['2026-12-11', '2026-12-11', 'Today', 'today', 0],
    ['2026-12-12', '2026-12-11', 'Tomorrow', 'soon', 1],
    ['2026-12-10', '2026-12-11', 'Yesterday', 'over', -1],
    ['2026-12-13', '2026-12-11', 'Sun', 'soon', 2],          // 2026-12-13 is a Sunday
    ['2026-12-17', '2026-12-11', 'Thu', 'soon', 6],
    ['2026-12-18', '2026-12-11', 'Dec 18', 'later', 7],
    ['2026-12-01', '2026-12-11', 'Dec 1', 'over', -10],
    ['2027-01-04', '2026-12-11', 'Jan 4, 2027', 'later', 24],
    ['2025-11-15', '2026-12-11', 'Nov 15, 2025', 'over', -391],
    ['2027-01-01', '2026-12-31', 'Tomorrow', 'soon', 1],      // across a year
    ['2028-03-01', '2028-02-28', 'Wed', 'soon', 2],           // leap year: Feb 29 in between
    ['2027-03-01', '2027-02-28', 'Tomorrow', 'soon', 1],      // no Feb 29 in 2027
    ['2026-03-30', '2026-03-28', 'Mon', 'soon', 2],           // across the EU clock change (Mar 29)
    ['2026-11-02', '2026-10-31', 'Mon', 'soon', 2],           // across the US clock change (Nov 1)
  ];
  D.forEach(([due, today, text, kind, days]) => {
    const r = K.dueInfo(due, today, false);
    eq([r.text, r.kind, r.days], [text, kind, days], `due ${due} seen on ${today}`);
  });
  eq(K.dueInfo('2026-12-01', '2026-12-11', true).kind, 'done', 'a card in the last column is done, not overdue');
  eq(K.dueInfo('2026-12-12', '2026-12-11', false).label, 'Due Saturday, Dec 12, 2026, tomorrow', 'screen-reader label');
  eq(K.dueInfo('2026-12-01', '2026-12-11', false).label, 'Due Tuesday, Dec 1, 2026, overdue', 'overdue label');
  eq(K.dueInfo('', '2026-12-11'), null, 'no date, no chip');
  eq(K.dueInfo('2026-02-30', '2026-12-11'), null, 'impossible date, no chip');
  const N = [['2026-02-29', ''], ['2028-02-29', '2028-02-29'], ['2026-13-01', ''], ['2026-00-10', ''], ['26-1-1', ''],
    ['12/11/2026', ''], [' 2026-12-11 ', '2026-12-11'], [null, ''], [20261211, ''], ['Invalid date', '']];
  N.forEach(([i, o]) => eq(K.normDate(i), o, `normDate ${JSON.stringify(i)}`));
  // a timestamp is read in the zone of whoever imports it: 23:30 UTC is still the same day in UTC
  const iso = '2026-12-11T23:30:00.000Z', local = new Date(iso);
  eq(K.normDate(iso), `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`, 'ISO timestamp -> local calendar day');
}

if (suites.includes('storage')) {
  section('storage');
  eq(K.loadState(store({})), null, 'nothing saved -> null (the page shows the example)');
  const OLD = [{id: 1, name: 'To Do', tasks: [{id: 1, title: 'Design Homepage', description: 'Create mockups for the new homepage design', assignee: 'John Doe', dueDate: '2025-11-15', priority: 'high', labels: ['blue', 'red']},
    {id: 2, title: 'API Integration', description: 'Integrate third-party payment API', assignee: 'Jane Smith', dueDate: '2025-11-20', priority: 'medium', labels: ['green']}]},
    {id: 2, name: 'In Progress', tasks: [{id: 3, title: 'Database Migration', description: 'Migrate database to new schema', assignee: 'Alice Johnson', dueDate: '2025-11-12', priority: 'high', labels: ['orange']}]},
    {id: 3, name: 'Done', tasks: [{id: 4, title: 'Setup Repository', description: 'Initialize Git repository and add base files', assignee: 'Bob Brown', dueDate: '2025-11-01', priority: 'low', labels: ['gray']}]}];
  const s = plain(K.loadState(store({kanbanBoard: JSON.stringify(OLD)})));
  eq(s.from, 'v1', 'old key is read');
  eq(s.boards.length, 1, 'one board');
  eq(s.boards[0].columns.map(c => c.name), ['To Do', 'In Progress', 'Done'], 'old columns kept in order');
  eq(s.boards[0].columns[0].tasks[0], {id: 2, title: 'Design Homepage', description: 'Create mockups for the new homepage design', assignee: 'John Doe', dueDate: '2025-11-15', priority: 'high', labels: ['blue', 'red'], checklist: []}, 'old task keeps every field');
  eq(s.boards[0].columns[2].tasks[0].priority, 'low', 'old "low" priority is kept');
  eq(s.boards[0].columns.reduce((n, c) => n + c.tasks.length, 0), 4, 'no task lost');
  // what the old page could leave behind after a bad import
  eq(K.loadState(store({kanbanBoard: 'null'})), null, 'old key holding null -> example, no crash');
  eq(K.loadState(store({kanbanBoard: '{"a":1}'})), null, 'old key holding an object -> example');
  eq(K.loadState(store({kanbanBoard: '[{"id":1,"name":"X"}]'})).boards[0].columns[0].tasks, [], 'old column without tasks -> empty column');
  eq(K.loadState(store({kanbanBoard: '[{"id":1,"name":"X","tasks":[{"id":1}]}]'})).boards[0].columns[0].tasks[0].title, 'Untitled card', 'old task without title');
  eq(K.loadState(store({kanbanBoard: '{broken'})), null, 'corrupt old key -> example');
  eq(K.loadState(() => { throw new Error('SecurityError'); }), null, 'storage that throws -> example');
  const dup = K.loadState(store({kanbanBoard: '[{"id":1,"name":"A","tasks":[{"id":5,"title":"a"},{"id":5,"title":"b"},{"id":"x","title":"c"}]}]'}));
  const ids = dup.boards[0].columns[0].tasks.map(t => t.id);
  check(new Set(ids).size === 3, 'duplicate and string ids become unique', JSON.stringify(ids));
  // the new key wins over the old one, and its ids survive a round trip
  const V2 = {v: 2, current: 7, boards: [{id: 3, name: 'Work', columns: [{id: 1, name: 'A', wip: 2, tasks: [{id: 9, title: 'x', checklist: [{text: 'y', done: true}]}]}]},
    {id: 7, name: 'Home', example: true, columns: [{id: 1, name: 'B', tasks: []}]}]};
  const v = plain(K.loadState(store({kanbanBoards: JSON.stringify(V2), kanbanBoard: JSON.stringify(OLD)})));
  eq([v.from, v.current, v.boards.map(b => b.name), v.boards[0].columns[0].wip, v.boards[0].columns[0].tasks[0].id, v.boards[0].columns[0].tasks[0].checklist, v.boards[1].example],
    ['v2', 7, ['Work', 'Home'], 2, 9, [{text: 'y', done: true}], true], 'v2 state read back as written');
  eq(K.loadState(store({kanbanBoards: JSON.stringify({v: 2, current: 99, boards: V2.boards})})).current, 3, 'unknown current board -> first');
  eq(K.loadState(store({kanbanBoards: '{"v":2,"boards":[]}', kanbanBoard: JSON.stringify(OLD)})).from, 'v1', 'empty v2 falls back to the old key');
  eq(K.loadState(store({kanbanBoards: 'garbage', kanbanBoard: JSON.stringify(OLD)})).from, 'v1', 'corrupt v2 falls back to the old key');
}

if (suites.includes('import')) {
  section('import');
  const bad = [
    ['', 'The file is empty.'],
    ['   \n', 'The file is empty.'],
    ['not json', 'It isn’t JSON, so it can’t be a board backup.'],
    ['{"a":1}', 'It is JSON, but not a board: no columns with cards in it.'],
    ['null', 'It is JSON, but not a board: no columns with cards in it.'],
    ['42', 'It is JSON, but not a board: no columns with cards in it.'],
    ['"text"', 'It is JSON, but not a board: no columns with cards in it.'],
    ['[]', 'The file holds an empty list: there are no columns in it.'],
    ['[1,2,3]', 'It is JSON, but not a board: no columns with cards in it.'],
    ['[{"x":1}]', 'It is JSON, but not a board: no columns with cards in it.'],
    ['{"lists":[{"id":"l","closed":true}],"cards":[]}', 'This Trello export has no open lists.'],
  ];
  bad.forEach(([t, e]) => eq(K.parseImport(t, 'f.json').error, e, `refuses ${JSON.stringify(t)}`));
  // the old page's export: a bare array of columns
  const old = K.parseImport('﻿[{"id":1,"name":"To Do","tasks":[{"id":1,"title":"  Fix bug  ","priority":"urgent","labels":["red","pink","red","nope"],"dueDate":"2025-02-30"}]}]', 'kanban-board-2025-11-07.json');
  const t = old.boards[0].columns[0].tasks[0];
  eq([old.boards[0].name, t.title, t.priority, t.labels, t.dueDate], ['kanban-board-2025-11-07', 'Fix bug', '', ['red'], ''], 'old export: name from file, title trimmed, unknown values dropped');
  // our own backup
  const ours = K.parseImport('{"format":"kanban-board","version":2,"name":"Trip","columns":[{"name":"A","wip":"3","tasks":[{"title":"<script>alert(1)</script>","checklist":[{"text":"x","done":1},"y",{"text":"  "}]}]},{"name":"  ","tasks":[]}]}');
  const ob = ours.boards[0];
  eq([ob.name, ob.columns[0].wip, ob.columns[0].tasks[0].title, ob.columns[0].tasks[0].checklist, ob.columns[1].name],
    ['Trip', 3, '<script>alert(1)</script>', [{text: 'x', done: true}, {text: 'y', done: false}], 'Untitled column'], 'own backup: kept as text, blank names named');
  const ids = ob.columns.map(c => c.id).concat(ob.columns.flatMap(c => c.tasks.map(t => t.id)));
  check(new Set(ids).size === ids.length, 'ids are unique across columns and cards', JSON.stringify(ids));
  const multi = K.parseImport(JSON.stringify({v: 2, boards: [{name: 'One', columns: [{name: 'A', tasks: []}]}, {name: 'Two', columns: [{name: 'B', tasks: [{title: 'q'}]}]}]}));
  eq(multi.boards.map(b => b.name), ['One', 'Two'], 'a whole saved state brings every board');
  const multiline = K.parseImport('[{"name":"A","tasks":[{"title":"line one\\nline two","description":"a\\r\\nb"}]}]').boards[0].columns[0].tasks[0];
  eq([multiline.title, multiline.description], ['line one line two', 'a\nb'], 'titles are one line, notes keep their lines');
  const emoji = K.parseImport('[{"name":"🚀 Launch","tasks":[{"title":"Zürich — 日本"}]}]').boards[0];
  eq([emoji.columns[0].name, emoji.columns[0].tasks[0].title], ['🚀 Launch', 'Zürich — 日本'], 'non-ASCII survives');
  const big = JSON.stringify([{name: 'Big', tasks: Array.from({length: 20000}, (_, i) => ({title: 'card ' + i}))}]);
  const t0 = Date.now(), b = K.parseImport(big).boards[0];
  check(b.columns[0].tasks.length === 20000 && Date.now() - t0 < 2000, '20,000 cards import in under 2 s', `${Date.now() - t0} ms`);
}

if (suites.includes('trello')) {
  section('trello');
  const tr = {
    name: 'Website', lists: [{id: 'l2', name: 'Doing', pos: 2000, closed: false}, {id: 'l1', name: 'Backlog', pos: 1000, closed: false}, {id: 'l3', name: 'Old', pos: 3000, closed: true}],
    members: [{id: 'm1', fullName: 'Ada Lovelace'}, {id: 'm2', fullName: 'Alan Turing'}],
    cards: [
      {id: 'c2', name: 'Second', idList: 'l1', pos: 200, desc: '', labels: [], idMembers: []},
      {id: 'c1', name: 'First', idList: 'l1', pos: 100, desc: 'Notes\nhere', due: '2026-12-20T11:00:00.000Z', labels: [{color: 'yellow', name: 'Design'}, {color: 'sky_dark'}, {color: null, name: 'No colour'}], idMembers: ['m1', 'm2']},
      {id: 'c3', name: 'Archived', idList: 'l1', pos: 50, closed: true},
      {id: 'c4', name: 'In closed list', idList: 'l3', pos: 1},
      {id: 'c5', name: 'Doing it', idList: 'l2', pos: 1, labels: [{color: 'black'}, {color: 'lime_light'}, {color: 'pink'}]},
    ],
    checklists: [{id: 'k2', idCard: 'c1', pos: 2, checkItems: [{name: 'Second list item', state: 'incomplete', pos: 1}]},
      {id: 'k1', idCard: 'c1', pos: 1, checkItems: [{name: 'b', state: 'incomplete', pos: 2}, {name: 'a', state: 'complete', pos: 1}]}],
  };
  const r = K.parseImport(JSON.stringify(tr), 'export.json').boards[0];
  eq(r.name, 'Website', 'board name from Trello');
  eq(r.columns.map(c => c.name), ['Backlog', 'Doing'], 'open lists in position order, closed list left out');
  eq(r.columns[0].tasks.map(t => t.title), ['First', 'Second'], 'open cards in position order, archived left out');
  const c = r.columns[0].tasks[0];
  eq(c.description, 'Notes\nhere', 'desc -> notes');
  eq(c.dueDate, K.normDate('2026-12-20T11:00:00.000Z'), 'due timestamp -> local day');
  eq(c.labels, ['orange', 'blue', 'gray'], 'Trello colours folded onto the six');
  eq(c.assignee, 'Ada Lovelace, Alan Turing', 'members -> assignee');
  eq(c.checklist, [{text: 'a', done: true}, {text: 'b', done: false}, {text: 'Second list item', done: false}], 'checklists flattened in order, state kept');
  eq(r.columns[1].tasks[0].labels, ['gray', 'green', 'red'], 'black, lime_light, pink');
  eq(plain(r.labelNames), {orange: 'Design', gray: 'No colour'}, 'Trello label names kept on the board');
}

if (suites.includes('edits')) {
  section('edits');
  const b = K.emptyBoard('Test');
  eq(b.columns.map(c => c.name), ['To do', 'Doing', 'Done'], 'empty board has three columns');
  const [todo, doing, done] = b.columns.map(c => c.id);
  eq(K.splitLines('- milk\n* eggs\n\n  3. bread  \n[ ] butter\n- [x] jam\n• tea\n   \n'), ['milk', 'eggs', 'bread', 'butter', 'jam', 'tea'], 'pasted list: markers and blanks go');
  eq(K.splitLines('-5 degrees\n2024 plan\n1.5 kg flour'), ['-5 degrees', '2024 plan', '1.5 kg flour'], 'a leading minus or number that is not a marker stays');
  eq(K.splitLines('a\r\nb\rc'), ['a', 'b', 'c'], 'any line ending');
  eq(K.splitLines(Array(6000).fill('x').join('\n')).length, 5000, 'a paste is capped at 5,000 cards');
  const made = K.addTasks(b, todo, ['  one ', '', '   ', 'two']);
  eq(made.map(t => t.title), ['one', 'two'], 'blank titles are not added, others trimmed');
  K.addTasks(b, todo, ['three']);
  const [one, two, three] = b.columns[0].tasks.map(t => t.id);
  check(new Set([todo, doing, done, one, two, three]).size === 6, 'new ids never clash with column ids');
  eq(K.moveTask(b, one, doing, 0), true, 'move to another column');
  eq([b.columns[0].tasks.map(t => t.title), b.columns[1].tasks.map(t => t.title)], [['two', 'three'], ['one']], 'card left one column and entered the other');
  K.moveTask(b, three, todo, 0);
  eq(b.columns[0].tasks.map(t => t.title), ['three', 'two'], 'reorder within a column is kept');
  eq(K.moveTask(b, three, todo, 0), false, 'a drop where it already is changes nothing');
  K.moveTask(b, two, doing, 99);
  eq(b.columns[1].tasks.map(t => t.title), ['one', 'two'], 'index past the end -> end');
  K.moveTask(b, two, doing, -4);
  eq(b.columns[1].tasks.map(t => t.title), ['two', 'one'], 'negative index -> start');
  eq(K.moveTask(b, 999, doing, 0), false, 'unknown card: nothing happens');
  eq(K.moveTask(b, one, 999, 0), false, 'unknown column: nothing happens');
  eq(b.columns.reduce((n, c) => n + c.tasks.length, 0), 3, 'no move loses or doubles a card');
  K.moveColumn(b, done, 0);
  eq(b.columns.map(c => c.name), ['Done', 'To do', 'Doing'], 'columns reorder');
  eq(K.addColumn(b, '   '), null, 'blank column name refused');
  eq(K.addColumn(b, ' Review ').name, 'Review', 'column name trimmed');
  const ex = K.exampleBoard('2026-12-11');
  eq(ex.example, true, 'example board is marked');
  check(ex.columns.every(c => !c.wip || c.tasks.length <= c.wip), 'example stays within its limits');
  check(ex.columns.slice(0, -1).every(c => c.tasks.every(t => !t.dueDate || K.dueInfo(t.dueDate, '2026-12-11').days >= -2)), 'example dates move with today');
}

if (suites.includes('search')) {
  section('search');
  const t = Object.assign(K.newTask(1, 'Ask Jürgen & Zoë about the sofa'), {description: 'Saturday morning', assignee: 'Sam', checklist: [{text: 'Straps', done: false}]});
  const S = [['', true], ['   ', true], ['sofa', true], ['SOFA', true], ['zoe', true], ['jurgen', true], ['Zoë', true], ['saturday', true],
    ['sam', true], ['straps', true], ['sofa sam', true], ['sofa bed', false], ['priority', false], ['&', true]];
  S.forEach(([q, r]) => eq(K.matches(t, q), r, `search ${JSON.stringify(q)}`));
  const H = [['Ask Jürgen & Zoë', 'zoe', [[13, 16]]], ['Ask Jürgen & Zoë', 'JUR', [[4, 7]]], ['sofa SOFA', 'sofa', [[0, 4], [5, 9]]],
    ['abc', 'ab bc', [[0, 3]]], ['abc', '', []], ['🚀 rocket', 'rocket', [[3, 9]]], ['café', 'e', [[3, 4]]], ['x', 'y', []]];
  H.forEach(([s, q, r]) => eq(K.hlRanges(s, q), r, `marks ${JSON.stringify(q)} in ${JSON.stringify(s)}`));
}

if (suites.includes('csv')) {
  section('csv');
  const b = K.normBoard('B', [{name: 'To, do', tasks: [
    {title: 'Plain', labels: ['red', 'blue'], dueDate: '2026-12-12', priority: 'high', assignee: 'Sam', checklist: [{text: 'a', done: true}, {text: 'b'}]},
    {title: 'Say "hi"', description: 'two\nlines'},
    {title: '=HYPERLINK("http://x")'},
    {title: '+1 call'}, {title: '@home'}, {title: '-5 degrees'},
    {title: 'Ünïcødé 🚀'}]}, {name: 'Empty', tasks: []}]);
  const csv = K.toCSV(b);
  check(csv.startsWith('﻿'), 'BOM so Excel reads UTF-8');
  const lines = csv.slice(1).split('\r\n');
  eq(lines[0], 'Column,Title,Description,Assignee,Due date,Priority,Labels,Checklist done,Checklist total', 'header row');
  eq(lines[1], '"To, do",Plain,,Sam,2026-12-12,high,"red, blue",1,2', 'comma in a field is quoted');
  eq(lines[2], '"To, do","Say ""hi""","two\nlines",,,,,0,0', 'quotes doubled, a line break stays inside its quoted field');
  eq(lines[3], '"To, do","\'=HYPERLINK(""http://x"")",,,,,,0,0', 'a formula is defused');
  eq(lines.slice(4, 7).map(l => l.slice('"To, do",'.length).split(',')[0]), ["'+1 call", "'@home", "'-5 degrees"], '+ @ - are defused too');
  eq(lines[7], '"To, do",Ünïcødé 🚀,,,,,,0,0', 'non-ASCII as is');
  eq(lines[8], '', 'ends with CRLF, empty column adds no row');
  eq(lines.length, 9, 'one row per card');
}

if (suites.includes('markdown')) {
  section('markdown');
  const b = K.normBoard('Move *fast*', [
    {name: 'To do', tasks: [{title: 'Book [van]', dueDate: '2026-12-12', priority: 'high', assignee: 'Sam', labels: ['red'], description: 'Call before 9\n\nAsk about #2', checklist: [{text: 'deposit', done: true}, {text: 'licence'}]}]},
    {name: 'Doing', tasks: []},
    {name: 'Done', tasks: [{title: 'Sign lease'}]}]);
  eq(K.toMarkdown(b), [
    '# Move \\*fast\\*', '',
    '## To do (1)', '',
    '- [ ] Book \\[van\\] — due 2026-12-12 · high priority · @Sam · red',
    '  Call before 9', '', '  Ask about \\#2',
    '  - [x] deposit', '  - [ ] licence', '',
    '## Doing (0)', '', '_No cards_', '',
    '## Done (1)', '',
    '- [x] Sign lease', ''].join('\n'), 'board as a Markdown checklist');
  const named = K.normBoard('N', [{name: 'A', tasks: [{title: 'x', labels: ['red', 'blue']}]}], {red: 'Urgent', green: '  ', nope: 'x'});
  eq(plain(named.labelNames), {red: 'Urgent'}, 'only named colours kept');
  eq(K.toMarkdown(named).split('\n')[4], '- [ ] x \u2014 Urgent, blue', 'label names in Markdown');
  eq(K.toCSV(named).split('\r\n')[1], 'A,x,,,,,"Urgent, blue",0,0', 'label names in CSV');
  eq(K.toMarkdown(K.normBoard('One', [{name: 'Only', tasks: [{title: 'x'}]}])), '# One\n\n## Only (1)\n\n- [ ] x\n', 'a single column is not "done"');
}

if (suites.includes('text')) {
  section('text');
  const b = K.normBoard('Party', [
    {name: 'To do', tasks: [{title: 'Buy drinks', dueDate: '2026-12-12', priority: 'high', assignee: 'Sam', labels: ['red'], description: 'Ask about\n\n  deposit ', checklist: [{text: 'juice', done: true}, {text: 'ice'}]}]},
    {name: 'Doing', tasks: []},
    {name: 'Done', tasks: [{title: 'Invite *people*'}]}], {red: 'Urgent'});
  eq(K.toText(b), ['Party', '', 'TO DO (1)', '\u2022 Buy drinks (due Sat Dec 12, 2026 \u00b7 high priority \u00b7 Sam \u00b7 Urgent)', '    Ask about', '    deposit',
    '    [x] juice', '    [ ] ice', '', 'DOING (0)', '(no cards)', '', 'DONE (1)', '\u2713 Invite *people*', ''].join('\n'), 'board as plain text, nothing escaped');
}

if (suites.includes('backup')) {
  section('backup');
  const b = K.exampleBoard('2026-12-11');
  const j = K.exportJSON(b, '2026-12-11T10:00:00.000Z');
  const back = K.parseImport(j, 'x.json').boards[0];
  const strip = bd => bd.columns.map(c => [c.name, c.wip, c.tasks.map(t => [t.title, t.description, t.assignee, t.dueDate, t.priority, t.labels, t.checklist])]);
  eq(plain(strip(back)), plain(strip(b)), 'backup -> import gives the same board');
  eq(back.name, b.name, 'board name travels');
  eq(plain(back.labelNames), plain(b.labelNames), 'label names travel');
  eq(JSON.parse(j).format, 'kanban-board', 'backup says what it is');
  eq(K.fileName(K.normBoard('My board', []), '2026-12-11', 'json'), 'kanban-board-2026-12-11.json', 'default name keeps the old file name');
  eq(K.fileName(K.normBoard('Küche & Bad: Umbau!', []), '2026-12-11', 'csv'), 'kuche-bad-umbau-2026-12-11.csv', 'named board -> readable file name');
  eq(K.fileName(K.normBoard('日本', []), '2026-12-11', 'md'), 'kanban-board-2026-12-11.md', 'a name with no ASCII falls back');
  eq(K.fileName(b, '2026-12-11', 'json'), 'kanban-board-2026-12-11.json', 'example board -> default name');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
