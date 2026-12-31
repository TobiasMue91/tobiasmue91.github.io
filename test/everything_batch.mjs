// Everything Converter. Run with npm run test:converter-batch, or "node test/everything_batch.mjs core" for Node alone.
// The browser suite serves the real page, uses the tool's CDN mirror and reads the downloaded files back.
// Install Playwright, Chromium and jszip@3.10.1 for those checks. No external server or live CDN needed.
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import {mirrorCdn} from './cdn_mirror.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const file = 'tools/everything_converter.html', pageSource = readFileSync(join(root, file), 'utf8');
const Batch = Function(pageSource.split('<script id="batch-core">')[1].split('</script>')[0] + '\nreturn Batch')();
const [jpg, png, webp, json] = ['image/jpeg','image/png','image/webp','application/json'];
const a = {targetMime:jpg, more:[{targetMime:webp}]}, b = {targetMime:json};
assert.deepEqual(Batch.jobs([]), []);
assert.deepEqual(Batch.jobs([a,b]), [a,a.more[0],b]);
assert.equal(Batch.distinct(a,webp), false);
assert.equal(Batch.distinct(a,png), true);
assert.equal(Batch.shared([b,b], new Set([json])), json);
assert.equal(Batch.shared([a,a], new Set([jpg])), null);
assert.equal(Batch.shared([b], new Set([json])), null);
assert.equal(Batch.shared([b,b], new Set()), null);
const stamp = (node,q,i) => Batch.signature(node, {quality:q,indent:i}, ['quality']);
assert.equal(stamp(a,0.9,0), stamp(a,0.9,2));
assert.notEqual(stamp(a,0.9,2), stamp(a,0.8,2));
assert.notEqual(stamp(a,0.9,2), stamp({...a,viaMimes:[png]},0.9,2));
assert.equal(Batch.resultName('draft.final.csv','json'), 'draft.final.json');
assert.equal(Batch.resultName('.env','txt'), '.env.txt');
const allocate = Batch.allocateNames();
assert.deepEqual(['a.csv','A.csv','a (2).csv','a.csv','../../../Zürich.csv','test\\Zu\u0308rich.csv','CON.txt','..'].map(allocate),
    ['a.csv','A (2).csv','a (2) (2).csv','a (3).csv','Zürich.csv','Zu\u0308rich (2).csv','_CON.txt','file']);
assert.equal(new Set(Array.from({length:10000}, () => allocate('file.txt'))).size,10000);
assert.equal(Batch.reduction(1200,300,png,webp), '75% smaller');
assert.equal(Batch.reduction(1200,1,png,webp), '>99% smaller');
assert.equal(Batch.reduction(0,20,png,jpg), '');
assert.equal(Batch.reduction(200,2,png,'image/png+qr'), '');
assert.deepEqual(Batch.jsonIssue('  \r\n{"x": }',"Unexpected token '}'"), {offset:9,line:2,column:7});
assert.equal(Batch.jsonIssue('{}{}',"Unexpected token '}'"), null);
assert.deepEqual(Batch.jsonIssue('{"x":', 'Unexpected end of JSON input'), {offset:5,line:1,column:6});
const formats = {[jpg]:{label:'JPEG Image',ext:'jpg'},[png]:{label:'PNG Image',ext:'png'}};
assert.deepEqual(Batch.targets('  .JpG ', formats, [png,jpg]), [jpg]);
assert.deepEqual(Batch.targets('  ', formats, [png,jpg]), [png,jpg]);
assert.deepEqual(Batch.targets('🚀', formats, [png,jpg]), []);
const step = (id,to) => ({converter:{id},to});
assert.deepEqual(Batch.settings([step('canvas-image',jpg)]), ['quality','resizeMax']);
assert.deepEqual(Batch.settings([step('csv-to-json',json),step('json-to-csv','text/csv')]), ['indent','keepIntermediates']);
assert.deepEqual(Batch.settings([step('pdf-to-image',jpg)]), ['quality']);
assert.deepEqual(Batch.settings([step('pdf-to-image',png)]), []);
console.log('Batch planning, names, options and sizes passed.');
if (process.argv.includes('core')) process.exit(0);

const require = createRequire(import.meta.url);
const {chromium} = require('playwright'), JSZip = require('jszip');
const server = createServer((req,res) => {
    const path = join(root, new URL(req.url, 'http://localhost').pathname);
    if (!path.startsWith(root) || !existsSync(path)) return res.writeHead(404).end();
    const type = {'.html':'text/html','.js':'application/javascript','.json':'application/json','.webp':'image/webp'}[extname(path)];
    res.writeHead(200, {'Content-Type':type || 'application/octet-stream'}).end(readFileSync(path));
});
await new Promise(r => server.listen(0,'127.0.0.1',r));
let browser;
try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
    const origin = 'http://127.0.0.1:' + server.address().port, errors = [], outside = [];
    async function open() {
        const p = await browser.newPage({viewport:{width:390,height:720},isMobile:true,hasTouch:true,permissions:['clipboard-read','clipboard-write']});
        p.setDefaultTimeout(10000);
        p.on('pageerror', e => errors.push(e.message));
        // The page's own web fonts are the one thing it may ask for.
        await p.route('https://**', r => { if (!r.request().url().startsWith('https://fonts.gstatic.com/')) outside.push(r.request().url()); return r.abort(); });
        await mirrorCdn(p, join(root,'node_modules'));
        await p.goto(origin + '/' + file);
        return p;
    }
    const save = async (p,selector) => {
        const [download] = await Promise.all([p.waitForEvent('download'),p.locator(selector).first().click()]);
        return readFileSync(await download.path());
    };
    const data = (name, text) => ({name,mimeType:'text/csv',buffer:Buffer.from(text)});
    const submit = async p => {
        await p.click('#convertBtn:enabled');
        await p.waitForSelector('#progress',{state:'hidden'});
    };
    const layout = async p => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    // One picture to two real images. A change to one route must not remove the other.
    {
        const p = await open();
        const img = await p.evaluate(() => {
            const c = document.createElement('canvas');
            c.width = 120; c.height = 80;
            return c.toDataURL().split(',')[1];
        });
        await p.setInputFiles('#fileInput', {name:'Lake.png', mimeType:'image/png', buffer:Buffer.from(img,'base64')});
        await p.click('[data-mime="image/webp"]');
        await p.click('[data-action=also]');
        await p.click('[data-format="image/jpeg"]');
        assert.equal(await p.locator('[data-mime="image/jpeg"]').count(),0);
        assert.match(await p.textContent('#inputSummary'), /WebP \+ JPG/);
        await submit(p);
        const zip = await JSZip.loadAsync(await save(p,'#zipBtn'));
        assert.deepEqual(Object.keys(zip.files), ['Lake.webp','Lake.jpg']);
        assert.equal((await zip.file('Lake.webp').async('nodebuffer')).toString('ascii',8,12), 'WEBP');
        assert.equal((await zip.file('Lake.jpg').async('nodebuffer')).readUInt16BE(0),0xffd8);
        await layout(p);
        await p.click('[data-mime="application/pdf"]');
        assert.equal(await p.locator('.btn-download').count(),2);
        assert.equal(await p.locator('#zipBtn').isVisible(),false);
        await p.close();
        console.log('One picture, two independent downloads in a ZIP passed.');
    }

    // Phone paste, including a quoted field separator, decimal commas and leading zeros.
    {
        const p = await open();
        await p.click('#pasteBtn');
        await p.fill('#draft','City;Amount;ID\r\n"Müller; Süd";3,50;001\r\nZürich;-2,30;002');
        await p.click('#useText');
        await submit(p);
        assert.match(await p.textContent('.output-card .meta'), /2 rows · 3 columns · semicolon/);
        await p.click('[data-action=copy]');
        await p.waitForFunction(() => document.getElementById('feedback').textContent === 'Copied to clipboard');
        const actual = await p.evaluate(() => navigator.clipboard.readText());
        assert.deepEqual(JSON.parse(actual), [{City:'Müller; Süd',Amount:'3,50',ID:'001'},{City:'Zürich',Amount:'-2,30',ID:'002'}]);
        await layout(p);
        await p.click('#config');
        await p.selectOption('#dataI','0');
        await submit(p);
        assert.equal((await save(p,'.btn-download')).toString(),JSON.stringify(JSON.parse(actual)));
        await p.close();
        console.log('Pasted spreadsheet, clipboard contents and indentation passed.');
    }

    // A merge must leave each original result available even when both names are the same.
    {
        const p = await open();
        await p.setInputFiles('#fileInput',[data('expenses.csv','ID,Name\n01,Ada'),data('expenses.csv','ID,Name\n02,Bob')]);
        await p.waitForSelector('#mergeCheck');
        assert.ok((await p.locator('#mergeCheck').boundingBox()).y < 400);
        await p.check('#mergeCheck');
        assert.match(await p.textContent('#inputSummary'), /2 individual \+ 1 merged/);
        await submit(p);
        assert.deepEqual(await p.locator('.output-name').allTextContents(),['merged.json','expenses.json','expenses (2).json']);
        assert.match(await p.locator('.output-card .meta').first().textContent(), /2 rows from 2 files/);
        const rows = [{ID:'01',Name:'Ada'},{ID:'02',Name:'Bob'}];
        assert.deepEqual(JSON.parse((await save(p,'.btn-download')).toString()),rows);
        const zip = await JSZip.loadAsync(await save(p,'#zipBtn'));
        assert.deepEqual(JSON.parse(await zip.file('expenses.json').async('string')),[rows[0]]);
        assert.deepEqual(JSON.parse(await zip.file('expenses (2).json').async('string')),[rows[1]]);
        await layout(p);
        await p.close();
        console.log('Merged JSON and both colliding ZIP names passed.');
    }
    {
        const p = await open();
        await p.setInputFiles('#fileInput', [data('damaged.json','{"x": }'), data('data.csv','Höhe,Höhe,空,__proto__\n0,-3,01,ok,extra')]);
        await submit(p);
        assert.equal(await p.locator('.file-card .notice').count(),1);
        assert.match(await p.textContent('.file-card .notice'), /Edit JSON.*1 ready/);
        assert.match(await p.textContent('.file-card .notice'), /Line 1, column 7/i);
        assert.equal(await p.textContent('.notice mark'),'}');
        await p.click('#fixFailed');
        assert.ok(await p.locator('.notice [data-action=edit]:focus').count());
        assert.ok(await p.isHidden('#convertBtn'));
        assert.equal(await p.locator('.btn-download').count(),1);
        const row = JSON.parse((await save(p,'.btn-download')).toString())[0];
        assert.deepEqual(Object.values(row),[0,-3,'01','ok','extra']);
        assert.deepEqual(Object.keys(row),['Höhe','Höhe_2','空','__proto__','field_4']);
        await p.click('.notice [data-action=edit]');
        assert.equal(await p.locator('#draft').evaluate(el => el.selectionStart),6);
        await p.fill('#draft','[{"A":"Müller"}]');
        await p.click('#useText');
        await submit(p);
        const csv = await save(p,'.btn-download');
        assert.equal(csv.toString(),'\ufeffA\nMüller');
        await p.click('#reset');
        await p.click('#undo');
        assert.equal(await p.locator('.btn-download').count(),2);
        await p.close();
        console.log('Partial failure, Unicode headers, repair, Excel BOM and undo passed.');
    }
    {
        const p = await open();
        await p.fill('#finderInput','  CSV zu TSV  ');
        await p.setInputFiles('#fileInput',data('large.csv','id,note\n'+ '0007,"Line 1\nLine 2"\r\n'.repeat(16000)));
        await p.waitForSelector('#convertBtn:enabled');
        assert.match(await p.textContent('#convertBtn'),/TSV/);
        await p.click('#config');
        await p.check('#keepInterim');
        await submit(p);
        const tsv = await save(p,'.btn-download');
        assert.equal(tsv.toString(),'id\tnote' + '\n0007\t"Line 1\nLine 2"'.repeat(16000));
        assert.equal(await p.locator('[data-action=step]').count(),1);
        await p.close();
        console.log('Large worker conversion and intermediate file passed.');
    }
    {
        const p = await open();
        await p.fill('#finderInput','text to qr code');
        assert.match(await p.textContent('#finderResult'),/Plain Text to QR Code/);
        await p.fill('#finderInput','Excel to CSV');
        assert.match(await p.textContent('#finderResult'),/XLSX → CSV/);
        await p.fill('#finderInput','');
        await p.setInputFiles('#fileInput',data('work.csv','first,second\none,two'));
        await p.click('[data-action=also]');
        await p.fill('.tsel-search','TSV');
        await p.click('#choices button');
        assert.equal(await p.evaluate(() => history.state?.converter),undefined);
        await p.click('#config');
        await p.check('#remember');
        await p.reload();
        await p.waitForSelector('#convertBtn:enabled');
        assert.match(await p.textContent('#convertBtn'),/2 outputs/);
        await submit(p);
        assert.equal(await p.locator('.btn-download').count(),2);
        await p.click('#config');
        await p.uncheck('#remember');
        await p.reload();
        assert.equal(await p.isVisible('#inputSection'),false);
        await p.close();
        console.log('Search aliases and opt-in reload recovery passed.');
    }
    {
        const p = await open();
        await p.setInputFiles('#fileInput', {name:'file.xyz',mimeType:'application/octet-stream',buffer:Buffer.from([0,255,1,254])});
        const [picker] = await Promise.all([p.waitForEvent('filechooser'),p.click('[data-action=replace]')]);
        await picker.setFiles(data('replacement.csv','a,b\n1,2'));
        await p.waitForSelector('#convertBtn:enabled');
        assert.equal(await p.textContent('.file-name'),'replacement.csv');
        await p.click('#undo');
        assert.equal(await p.textContent('.file-name'),'file.xyz');
        await p.click('.file-card summary');
        await p.click('[data-action=target]');
        await p.fill('.tsel-search','hex');
        await p.keyboard.press('ArrowDown');
        assert.ok(await p.locator('#choices button:focus').count());
        await p.keyboard.press('Enter');
        await submit(p);
        assert.equal(await p.locator('.btn-download').count(),1);
        await p.close();
        console.log('Explicit raw-byte conversion and keyboard selection passed.');
    }
    {
        const p = await open();
        await p.setInputFiles('#fileInput', data('rows.csv','a,b\n1,2'));
        await p.click('[data-action=via]');
        await p.fill('.tsel-search','tsv');
        await p.click('#choices button');
        await submit(p);
        assert.deepEqual(JSON.parse((await save(p,'.btn-download')).toString()),[{a:1,b:2}]);
        await p.setInputFiles('#fileInput',data('many.csv','a,b\n'+'name,1234\n'.repeat(100000)));
        // Fire Stop as the worker starts, not on a timer that races slower machines.
        await p.waitForSelector('#convertBtn:enabled');
        await p.evaluate(async () => {
            const pending = executeBatchChain();
            while (!stopTable && running) await new Promise(resolve => setTimeout(resolve,1));
            if (!stopTable) throw new Error('Expected the table worker to start');
            document.getElementById('cancel').click();
            await pending;
        });
        assert.equal(await p.locator('.btn-download').count(),1);
        assert.equal(await p.locator('.file-card').count(),2);
        assert.ok(await p.isEnabled('#convertBtn'));
        await p.close();
        console.log('Manual steps and Stop retain the previous download and both inputs.');
    }
    // Column names keep their spaces and umlauts in JSON. Every format after it has to write them so that they can be read again.
    {
        const p = await open();
        const {files, back} = await p.evaluate(async () => {
            const run = async (blob, from, to) => runSequentialPipeline(blob, reachableFrom(from).get(to), () => {}, {});
            const csv = new Blob(['First Name,Größe (cm),a.b,2024,x=y,"q""t",#\nAda,170,1,5,q,z,7\n']);
            const files = {}, back = {};
            for (const m of ['application/toml','application/xml','application/ini','application/x-env','application/x-properties']) {
                const file = await run(csv, 'text/csv', m);
                files[m] = await file.text();
                back[m] = JSON.parse(await (await run(file, m, 'application/json')).text());
            }
            return {files, back};
        });
        const row = {'First Name':'Ada','Größe (cm)':170,'a.b':1,2024:5,'x=y':'q','q"t':'z','#':7};
        assert.deepEqual(back['application/toml'],[row]);
        assert.match(files['application/toml'],/^"First Name" = "Ada"$/m);
        assert.deepEqual(back['application/xml'],[{First_Name:'Ada','Größe__cm_':170,a_b:1,_2024:5,x_y:'q',q_t:'z',_:7}]);
        assert.deepEqual(back['application/ini'],{0:{'First Name':'Ada','Größe (cm)':170,'a.b':1,2024:5,x_y:'q','q"t':'z',_:7}});
        assert.match(files['application/x-env'],/^0_FIRST_NAME=Ada$/m);
        assert.equal(Object.keys(back['application/x-env']).length,7);
        assert.equal(Object.keys(back['application/x-properties']).length,7);
        // Pasted text: tables are tables, a Markdown table and code are not.
        const pasted = {'a;b\n1;2':'csv', 'a;b;\n1;2;':'csv', 'a\tb\n1\t2':'tsv', '| a | b |\n|---|---|\n| 1 | 2 |':'md',
            'let a = 1;\nlet b = 2;':'txt', 'a { color: red; }\nb { color: blue; }':'txt'};
        assert.deepEqual(await p.evaluate(texts => texts.map(sniffPastedTextExt), Object.keys(pasted)), Object.values(pasted));
        await p.close();
        console.log('Column names in TOML, XML, INI, env and properties and the kinds of pasted text passed.');
    }
    {
        const p = await open();
        await p.setInputFiles('#fileInput', data('rows.csv','a,b\n1,2'));
        await p.waitForSelector('#convertBtn:enabled');
        // An output removed, chosen again and then brought back by Undo is one output, not two.
        assert.equal(await p.evaluate(() => {
            const n = inputFiles[0], tsv = 'text/tab-separated-values';
            addOutput(n, tsv);
            removeFile(n.more[0].id);
            addOutput(n, tsv);
            document.getElementById('undo').click();
            return allJobs().length;
        }), 2);
        // The microphone is allowed only after the batch has begun: no recording that nobody would take.
        assert.deepEqual(await p.evaluate(async () => {
            let allow, stopped = false;
            navigator.mediaDevices.getUserMedia = () => new Promise(resolve => allow = resolve);
            document.getElementById('recordBtn').click();
            const batch = executeBatchChain();
            allow({getTracks:() => [{stop() { stopped = true; }}]});
            await batch;
            return [stopped, !!recorder, document.getElementById('recordBtn').disabled];
        }), [true,false,false]);
        // Stop while the media engine is still being fetched: the conversion must not start afterwards.
        assert.equal(await p.evaluate(async () => {
            let loaded;
            _ffmpegLoading = new Promise(resolve => loaded = resolve);
            running = true;
            const engine = getFFmpeg().catch(e => e.message);
            stopping = true;
            loaded({});
            const result = await engine;
            running = stopping = false;
            _ffmpegLoading = null;
            return result;
        }), 'Stopped');
        await p.close();
        console.log('Undo without doubles, late microphone and Stop during the engine download passed.');
    }
    // Every pair the machine on the first screen shows is a conversion the page really has.
    {
        const p = await open();
        const pairs = await p.evaluate(() => shown.map(() => {
            machine.querySelector('.in').dispatchEvent(new Event('animationiteration'));
            const [from, to] = machine.querySelector('.show').textContent.split(' ▸ ').map(x => x.toLowerCase());
            const mime = ext => Object.keys(FORMAT_REGISTRY).find(m => FORMAT_REGISTRY[m].ext === ext);
            return [from + ' ' + to, reachableFrom(mime(from)).has(mime(to)), machine.querySelector('.out text').textContent.toLowerCase() === to];
        }));
        assert.equal(new Set(pairs.map(x => x[0])).size, pairs.length);
        assert.ok(pairs.every(x => x[1] && x[2]), JSON.stringify(pairs));
        await p.close();
        console.log('The pairs the machine shows passed.');
    }
    // The scenic route: the sample, the stops, the link that gives the same route again, a reload, and back to the direct way.
    {
        const p = await open();
        await p.click('[data-example=scenic]');
        await p.waitForSelector('.verdict b');
        const stops = await p.evaluate(() => slugRoute(inputFiles[0].mime, inputFiles[0].tour));
        assert.equal(stops, await p.evaluate(() => SAMPLE_ROUTE));
        assert.equal(await p.locator('.trip li').count(), stops.split('.').length);
        const share = parseInt(await p.textContent('.verdict b'));
        assert.ok(share > 40 && share < 100, 'survived: ' + share);
        await p.waitForFunction(() => document.querySelectorAll('.trip img').length === 7);
        assert.match(await p.textContent('#outputCards h4, #outputCards .name, #outputCards'), /mountain-lake\.scenic\.png/);
        // One sound at a time.
        await p.locator('.trip .play').nth(0).click();
        await p.locator('.trip .play').nth(1).click();
        assert.equal(await p.locator('.trip .play use[href="#i-stop"]').count(), 1);
        const [saved] = await Promise.all([p.waitForEvent('download'), p.locator('.trip [data-action=stop]').nth(6).click()]);
        assert.equal(saved.suggestedFilename(), 'mountain-lake.stop-7.knit');
        // Stop on the next journey: no error, and the first one is still there with its stops and its own link.
        await p.evaluate(() => { const run = runSequentialPipeline; window.asked = 0; runSequentialPipeline = async (...x) => { asked++; await new Promise(r => setTimeout(r, 150)); return run(...x); }; });
        await p.click('.verdict [data-action=again]');
        await p.waitForFunction(() => asked > 1);
        assert.ok(await p.evaluate(() => [...document.querySelectorAll('#moving .doc')].some(x => x.textContent !== 'BIN')), 'the belt shows the formats of this step');
        await p.click('#stopBtn, #progress button');
        await p.waitForFunction(() => !busy);
        assert.equal(await p.locator('.trip li').count(), stops.split('.').length);
        assert.equal(await p.evaluate(() => slugRoute(inputFiles[0].mime, inputFiles[0].trip.path)), stops);
        // Several files: the stops wait until someone unfolds them.
        await p.setInputFiles('#fileInput', data('note.txt', 'Hello there'));
        await p.click('#convertBtn');
        await p.waitForFunction(() => !busy && allJobs().every(n => n.trip));
        assert.equal(await p.locator('.stations').count(), 2);
        assert.equal(await p.locator('.stations .art > *').count(), 0);
        await p.locator('.stations summary').nth(1).click();
        await p.waitForFunction(() => document.querySelectorAll('.stations[open] .art > *').length > 3);
        // Changing how the result arrives keeps the mode and makes a new route that ends there.
        await p.evaluate(() => updateFileTarget(inputFiles[0].id, 'image/webp'));
        assert.equal(await p.evaluate(() => endOf(inputFiles[0].tour)), 'image/webp');
        const planned = await p.evaluate(() => slugRoute(inputFiles[0].mime, inputFiles[0].tour));
        await p.click('#fileCards [data-action=reroute]');
        assert.notEqual(await p.evaluate(() => slugRoute(inputFiles[0].mime, inputFiles[0].tour)), planned);
        await p.click('#mode [data-mode=direct]');
        assert.deepEqual(await p.evaluate(() => [inputFiles[0].tour, pathFor(inputFiles[0]).length]), [null, 1]);
        await p.close();

        const q = await browser.newPage();
        q.on('pageerror', e => errors.push(e.message));
        await q.goto(p.url().split('#')[0] + '#route=txt.bf.txt.tape.txt');
        assert.equal(await q.locator('#shared').isVisible(), true);
        await q.setInputFiles('#fileInput', data('note.txt', 'Hello there'));
        await q.waitForSelector('#convertBtn:enabled');
        assert.equal(await q.textContent('#convertBtn'), 'Take the scenic route');
        await q.click('#convertBtn');
        await q.waitForSelector('.verdict b');
        assert.equal(await q.textContent('.verdict b'), '100%');
        // A link that is no route says nothing and changes nothing.
        await q.goto('about:blank');
        await q.goto(p.url().split('#')[0] + '#route=txt.nonsense.exe');
        assert.deepEqual([await q.locator('#shared').isVisible(), await q.evaluate(() => scenic())], [false, false]);
        await q.close();
        console.log('The scenic route, its stops, its link and the way back passed.');
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(outside,[]);
} finally {
    await browser?.close();
    server.close();
}
