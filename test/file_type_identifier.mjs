// npm run test:filetype — Node only, no network. Run the page's actual detection and verdict
// functions with a missing, stalled, throwing or working module. A missing module used to prevent
// even the event handlers from being installed. The sample is the same PNG as the example button.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../tools/file_type_identifier.html', import.meta.url), 'utf8');
const core = html.slice(html.indexOf('const BINARY_NAMES'), html.indexOf('function showLoader'));
const png = Uint8Array.from(Buffer.from(html.match(/const pixel = atob\('([^']+)'\)/)[1], 'base64'));
assert.doesNotMatch(html, /^\s*import\s+\{/m, 'a static import would block the whole page again');
function page(load) {
    const src = core.replace(/import\('[^']+'\)/, 'load()');
    return vm.runInNewContext(src + '\n({identify, verdictFor})', {
        TextDecoder, load, clearTimeout, setTimeout: fn => setTimeout(fn, 20)
    });
}
const offline = page(async () => { throw Error('host unavailable'); });
const cases = [
    [png, 'pixel.jpg', 'png', 'mismatch'],
    [png, 'pixel.PNG', 'png', 'match'],
    [png, 'pixel', 'png', 'info'],
    [[255, 216, 255, 224], 'p.jpeg', 'jpg', 'match'],
    ['GIF89a', 'p.png', 'gif', 'mismatch'],
    ['%PDF-1.6', 'book.txt', 'pdf', 'mismatch'],
    ['RIFF1234WEBP', 'image.webp', 'webp', 'match'],
    ['RIFF1234WAVE', 'wave.wav', 'wav', 'match'],
    ['SQLite format 3\0', 'data.db', 'sqlite', 'match'],
    ['fLaC', 'song.flac', 'flac', 'match'],
    [[31, 139, 8], 'a.gz', 'gz', 'match'],
    [[55, 122, 188, 175, 39, 28], 'a.7z', '7z', 'match'],
    [[80, 75, 3, 4, 0, 0], 'a.docx', 'zip', 'info'],
    ['{"a":2}', 'wrong.pdf', 'json', 'mismatch'],
    ['<?xml version="1.0"?><svg viewBox="0 0 1 1"></svg>', 'a.svg', 'svg', 'match'],
    ['a,b\r\n1,2\r\n3,4', 'prices.csv', 'csv', 'match'],
    ['hello there', 'text.bin', 'txt', 'info'],
    [[0, 1, 0, 2], 'unrelated.jpg', '—', 'info'],
    ['', 'empty.jpg', '—', 'info']
];
for (const [data, name, ext, verdict] of cases) {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : Uint8Array.from(data);
    const id = await offline.identify(bytes.buffer);
    assert.equal(id.ext, ext, name);
    assert.equal(offline.verdictFor(name, id).kind, verdict, name);
    if (bytes.length) assert.match(id.notice, /unavailable/);
}
const pending = () => new Promise(() => {});
for (const load of [pending, async () => ({fileTypeFromBuffer: pending}),
    async () => ({fileTypeFromBuffer: async () => { throw Error('short header'); }})]) {
    const result = await page(load).identify(png.buffer);
    assert.equal(result.ext, 'png');
    assert.match(result.notice, /unavailable/);
}
const online = page(async () => ({fileTypeFromBuffer: async () => ({ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})}));
const doc = await online.identify(Uint8Array.of(80, 75, 3, 4, 0).buffer);
assert.equal(doc.ext, 'docx');
assert.equal(doc.notice, undefined);
console.log(cases.length + ' offline cases and four detector states passed');
