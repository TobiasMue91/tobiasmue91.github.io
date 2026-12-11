// The `page` suite of test/subnet_calculator.mjs: the real page in Chromium at phone size. Run through that file.
export default async function pageSuite({chromium, URL_BASE, check, eq}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport: {width: 375, height: 740}, isMobile: true, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write']});
  const errors = [], outside = [];
  const origin = new URL(URL_BASE).origin;
  ctx.on('page', p => {
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    p.on('pageerror', e => errors.push(String(e)));
  });
  ctx.on('request', r => { if (!r.url().startsWith(origin) && !r.url().startsWith('data:')) outside.push(r.url()); });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem('hideLogo', 'true'));
  await page.goto(URL_BASE);
  await page.evaluate(() => localStorage.removeItem('subnet_calculator.q'));
  await page.goto(URL_BASE);
  const range = () => page.$eval('.range', e => e.textContent.replace(/\s+/g, ' ').trim().replace(/^from /, ''));
  const sub = () => page.$eval('.sub', e => e.textContent.replace(/\s+/g, ' ').trim());
  const msg = () => page.$eval('#msg', e => e.textContent.trim());

  // arrival: the worked example, its result above the fold
  eq(await page.inputValue('#q'), '192.168.1.130/26', 'example on arrival');
  eq(await range(), '192.168.1.129 to 192.168.1.190', 'example range');
  check(/^62 usable hosts/.test(await sub()), 'example count');
  const box = await page.$eval('.sub', e => e.getBoundingClientRect().bottom);
  check(box < 740, 'result on the first screen', box);
  eq(await page.textContent('#plen'), '/26', 'stepper shows the prefix');

  // typing: live
  await page.fill('#q', '10.0.0.1/8');
  eq(await range(), '10.0.0.1 to 10.255.255.254', 'live result');
  // stepper rewrites the field and the result
  await page.click('#plus');
  eq(await page.inputValue('#q'), '10.0.0.1/9', 'plus rewrites the field');
  await page.click('#minus'); await page.click('#minus');
  eq(await page.inputValue('#q'), '10.0.0.1/7', 'minus twice');
  eq(await range(), '10.0.0.1 to 11.255.255.254', '/7 range');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  eq(await page.inputValue('#q'), '10.0.0.1/8', 'undo steps the prefix back');
  // a mask stays a mask
  await page.fill('#q', '10.0.0.1 255.255.255.0');
  await page.click('#plus');
  eq(await page.inputValue('#q'), '10.0.0.1 255.255.255.128', 'stepper keeps the mask style');
  // arrow keys in the field
  await page.fill('#q', '10.0.0.1/24'); await page.focus('#q'); await page.keyboard.press('ArrowUp');
  eq(await page.inputValue('#q'), '10.0.0.1/25', 'arrow up');

  // errors: next to the field, no layout jump, nothing that looks like a result for the wrong input
  await page.fill('#q', '10.0.0.1/24');
  const y0 = await page.$eval('#card', e => e.getBoundingClientRect().top), x0 = await page.$eval('#q', e => e.getBoundingClientRect().width);
  await page.fill('#q', '10.0.0.300/24');
  check(/0 to 255/.test(await msg()), 'error text', await msg());
  eq(await page.getAttribute('#q', 'aria-invalid'), 'true', 'aria-invalid');
  const y1 = await page.$eval('#card', e => e.getBoundingClientRect().top);
  eq(y1, y0, 'card does not move when the error appears');
  eq(await page.$eval('#q', e => e.getBoundingClientRect().width), x0, 'field keeps its width');
  eq(await page.textContent('#plen'), '/24', 'the prefix box keeps the last prefix');
  check(await page.$eval('#card', e => e.classList.contains('stale')), 'old result marked stale');
  check(/Still showing 10\.0\.0\.1\/24/.test(await page.textContent('#stalebar')), 'stale bar names what it shows');
  check(await page.$eval('[data-act="all"]', b => b.disabled), 'copy is off while stale');
  // still typing: grey, not red; red on blur
  await page.fill('#q', '10.0.0.');
  eq(await page.getAttribute('#q', 'aria-invalid'), 'false', 'partial is not an error');
  await page.click('h1');
  eq(await page.getAttribute('#q', 'aria-invalid'), 'true', 'partial turns red on blur');

  // ipv6, range, pasted text
  await page.fill('#q', '2001:db8:abcd:12::/56');
  eq(await range(), '2001:db8:abcd:: to 2001:db8:abcd:ff:ffff:ffff:ffff:ffff', 'v6 range');
  await page.fill('#q', '192.168.4.10 - 192.168.4.37');
  const blocks = await page.$$eval('.blocks li .cp', l => l.map(e => e.textContent));
  eq(blocks, ['192.168.4.10/31', '192.168.4.12/30', '192.168.4.16/28', '192.168.4.32/30', '192.168.4.36/31'], 'range blocks');
  await page.fill('#q', '   IPv4 Address. . . . : 10.20.30.130\n   Subnet Mask . . . : 255.255.255.192');
  eq(await range(), '10.20.30.129 to 10.20.30.190', 'pasted ipconfig');
  await page.fill('#q', ''); await page.focus('#q');
  await page.evaluate(() => {   // a real paste: the event, then the text, in one task
    const q = document.getElementById('q'), dt = new DataTransfer();
    q.dispatchEvent(new ClipboardEvent('paste', {clipboardData: dt, bubbles: true}));
    document.execCommand('insertText', false, 'IPv4 Address. . . : 10.20.30.130  Subnet Mask . . : 255.255.255.192  Default Gateway . . : 10.20.30.129');
  });
  await page.waitForTimeout(100);
  eq(await page.inputValue('#q'), '10.20.30.130/26', 'a paste with words is tidied to what was read');
  check(/Gateway 10\.20\.30\.129 is in this block/.test(await msg()), 'the gateway note survives the tidy', await msg());
  check(/60 free for other devices/.test(await sub()), 'free count after a pasted ipconfig', await sub());
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  check(/Default Gateway/.test(await page.inputValue('#q')), 'undo brings the paste back', await page.inputValue('#q'));

  // split: 2^32 subnets without building them
  await page.fill('#q', '2001:db8::/32');
  await page.click('#splitBox summary');
  await page.waitForFunction(() => /subnets of/.test(document.getElementById('splitInfo').textContent));   // toggle fires async
  eq(await page.$eval('#splitTo', s => s.value), '64', 'v6 splits into /64 by default');
  check(/4,294,967,296/.test(await page.textContent('#splitInfo')), 'split count 2^32');
  await page.fill('#jump', '4294967296'); await page.press('#jump', 'Enter');
  const lastRow = await page.$$eval('#splitRows tr', r => r[r.length - 1].textContent);
  check(lastRow.includes('2001:db8:ffff:ffff::/64'), 'last /64 of a /32 by jumping', lastRow);
  await page.fill('#jump', '300'); await page.press('#jump', 'Enter'); await page.waitForTimeout(900);   // smooth scroll
  const marked = await page.$eval('#splitRows tr.mark', r => [r.textContent, r.getBoundingClientRect().top > 0 && r.getBoundingClientRect().bottom < innerHeight]);
  check(marked[0].includes('2001:db8:0:12b::/64') && marked[1], 'jump marks row 300 and shows it', marked);
  check(await page.$eval('#splitBox', d => d.scrollWidth <= d.clientWidth + 1), 'split table fits the phone');
  await page.fill('#q', '10.0.0.0/8'); await page.selectOption('#splitTo', '30');
  check(/4,194,304/.test(await page.textContent('#splitInfo')), '/8 into /30');

  // copy
  await page.fill('#q', '192.168.1.130/26');
  await page.click('[data-act="all"]');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check(/Network\s+192\.168\.1\.128\/26/.test(clip) && /Usable hosts 62/.test(clip), 'copy all', clip);
  await page.click('[data-act="link"]');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  check(link.endsWith('?ip=192.168.1.130%2F26'), 'copy link', link);
  check(!(await page.evaluate(() => location.search)), 'the address is not put in the URL unasked');

  // reload keeps it; a link restores it
  await page.fill('#q', '172.16.0.0/12');
  await page.waitForTimeout(400);
  await page.reload();
  eq(await page.inputValue('#q'), '172.16.0.0/12', 'kept over a reload');
  await page.goto(URL_BASE + '?ip=' + encodeURIComponent('fd00::/8'));
  eq(await page.inputValue('#q'), 'fd00::/8', 'shared link');
  // empty
  await page.fill('#q', '');
  check(/Type an address/.test(await sub()), 'empty state says what to type');
  // a huge paste
  await page.fill('#q', '10.0.0.1 '.repeat(5000));
  check(/characters/.test(await msg()), 'a huge paste is refused in words');

  // dark mode renders
  await page.emulateMedia({colorScheme: 'dark'});
  await page.fill('#q', '10.0.0.1/24');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check(bg !== 'rgb(246, 246, 244)', 'dark mode', bg);

  eq(errors, [], 'no console errors');
  eq(outside, [], 'no request leaves the site');
  await browser.close();
}
