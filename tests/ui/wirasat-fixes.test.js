// Browser tests for the wirasat audit fixes of November 2026 (F1-F14, report in the project's audit/wirasat-2026-11/).
// Run: npm run test:ui
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
let server, base, browser;

test.before(async () => {
	server = http.createServer((req, res) => {
		const url = new URL(req.url, 'http://x');
		const file = path.join(ROOT, url.pathname === '/' ? 'tests/ui/wirasat-host.html' : decodeURIComponent(url.pathname));
		if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
		res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
		fs.createReadStream(file).pipe(res);
	});
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	base = 'http://127.0.0.1:' + server.address().port + '/';
	browser = await chromium.launch();
});
test.after(async () => { await browser.close(); server.close(); });

const enc = (o) => Buffer.from(JSON.stringify(Object.assign({ v: 1, x: 'm', m: 'hanafi', n: '', d: '' }, o)), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (link) => JSON.parse(Buffer.from(link.split('#w=')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));

async function open(hash = '', ctx) {
	ctx = ctx || await browser.newContext({ viewport: { width: 1100, height: 900 }, acceptDownloads: true });
	const page = await ctx.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	await page.goto(base + hash);
	const f = await (await page.waitForSelector('iframe.myzt-wirasat-frame')).contentFrame();
	await f.waitForSelector('#summary div');
	return { ctx, page, f, errors };
}
const rows = (f) => f.$$eval('#result > .tbl table tbody tr', (trs) => trs.map((tr) => [...tr.cells].map((td) => td.textContent.trim())));
const byName = (r) => Object.fromEntries(r.map((x) => [x[0], x]));

test('F1: a shared link is read once; a reload keeps the edits; "start my own case" empties the form', async () => {
	const { ctx, page, f, errors } = await open('#w=' + enc({ a: { cash: { amount: '160000' } }, p: [['father', 1, -1, ''], ['mother', 1, -1, ''], ['wife', 0, -1, ''], ['wife', 0, -1, ''], ['son', 0, -1, '']] }));
	assert.equal(page.url().includes('#w='), false, 'the link leaves the address');
	assert.equal(await f.isVisible('#origin'), true, 'shared-case note');
	await f.click('[data-step="w-p3-daughter"][data-d="1"]');
	assert.equal(await f.isVisible('#origin'), false, 'an edited case is the user\'s own');
	await page.reload();
	const f2 = await (await page.waitForSelector('iframe.myzt-wirasat-frame')).contentFrame();
	await f2.waitForSelector('#summary div');
	assert.match(await f2.textContent('#summary'), /بیٹیاں1/, 'the added daughter survives the reload');
	await f2.click('#reset');
	assert.equal(await f2.isVisible('#origin'), true, 'example-case note');
	await f2.click('#originNew');
	assert.match(await f2.textContent('#summary'), /بیٹے0/);
	assert.deepEqual(errors, []);
	await ctx.close();
});

test('F1: a worked-example link on the same page opens that case', async () => {
	const { ctx, page, f } = await open();
	await page.evaluate((h) => { location.hash = h; }, 'w=' + enc({ a: { cash: { amount: '960000' } }, p: [['father', 1, -1, ''], ['mother', 1, -1, ''], ['wife', 0, -1, ''], ['son', 0, -1, ''], ['son', 1, -1, ''], ['grandson', 0, 4, ''], ['granddaughter', 0, 4, '']] }));
	await f.waitForSelector('#resultSec:not([hidden])');
	const r = byName(await rows(f));
	assert.equal(r['بیٹا 1'][1], '7/16');
	assert.equal(r['بیٹا 1'][2], 'Rs 4,20,000');
	assert.equal(page.url().includes('#w='), false);
	await ctx.close();
});

test('F4 + F5: a changed form locks the PDF, share, istifta and six-madhab tools; the link keeps the fiqh tab', async () => {
	const { ctx, f } = await open('#w=' + enc({ a: { cash: { amount: '100000' } }, p: [['father', 1, -1, ''], ['mother', 1, -1, ''], ['son', 0, -1, ''], ['son', 1, -1, ''], ['grandson', 0, 3, '']] }));
	await f.click('#view [data-v="fiqh"]');
	assert.equal(dec(await f.inputValue('#shLink')).w, 'fiqh');
	await f.click('[data-step^="r-wife-"][data-d="1"]');
	assert.equal(await f.isDisabled('#pdf'), true);
	assert.match(await f.textContent('#pdfMsg'), /دوبارہ حساب/);
	for (const sel of ['details.tool', '#view']) assert.equal(await f.$$eval('#result ' + sel, (e) => e.every((x) => x.inert)), true, sel + ' locked');
	await f.click('#go');
	assert.equal(await f.isDisabled('#pdf'), false);
	assert.equal(dec(await f.inputValue('#shLink')).p.filter((p) => p[0] === 'wife').length, 1, 'the link has the new wife');
	await ctx.close();
});

test('F6: debts, mehr and the will come out first, the will capped at a third; debts beyond the cash come from the land value', async () => {
	const { ctx, f } = await open('#w=' + enc({ d: '60000', l: '150000', a: { cash: { amount: '300000' } }, p: [['father', 1, -1, ''], ['mother', 1, -1, ''], ['son', 0, -1, '']] }));
	let r = byName(await rows(f));
	assert.equal(r['بیٹا'][2], 'Rs 1,60,000', '300000 - 60000 - will 80000 (a third of 240000)');
	assert.match(await f.textContent('#result'), /80,000/);
	const g = await open('#w=' + enc({ d: '80000', a: { cash: { amount: '50000' }, land: { kanal: '10', value: '300000' } }, p: [['father', 1, -1, ''], ['mother', 1, -1, ''], ['wife', 0, -1, ''], ['son', 0, -1, '']] }));
	r = byName(await rows(g.f));
	assert.equal(r['بیوی'][2], '1 کنال 2.5 مرلہ(22.5 مرلے)', 'Rs 30,000 of the debt from land worth 3 lakh: 9 kanal left');
	await ctx.close(); await g.ctx.close();
});

test("F7: Ja'fari: the wife gets no land but her share of the buildings' value", async () => {
	const { ctx, f } = await open('#w=' + enc({ m: 'jafari', a: { cash: { amount: '800000' }, land: { kanal: '1', value: '3000000', build: '1200000' } }, p: [['father', 1, -1, ''], ['mother', 1, -1, ''], ['wife', 0, -1, ''], ['son', 0, -1, ''], ['daughter', 0, -1, '']] }));
	const r = byName(await rows(f));
	assert.match(r['بیوی'][2], /^زمین میں حصہ نہیں.*فقہ جعفری/);
	assert.equal(r['بیوی'][4], 'Rs 1,50,000', '1/8 of 12 lakh');
	assert.equal(r['بیٹا'][4], '—');
	assert.equal(await f.isVisible('#a-land-build'), true);
	await f.click('#madhab [data-v="hanafi"]');
	assert.equal(await f.isVisible('#a-land-build'), false, "only in Ja'fari mode");
	await ctx.close();
});

test('F8 + F12: equal shares get equal rupees; the marla size is a choice', async () => {
	const { ctx, f } = await open();
	await f.click('#reset');
	await f.click('#go');
	await f.click('#view [data-v="law"]');
	const r = byName(await rows(f));
	assert.equal(r['بیٹی 1'][3], r['بیٹی 2'][3]);
	assert.equal(r['بیٹی 1'][3], 'Rs 3,385');
	assert.ok((await f.textContent('#result')).includes('کسر سے بچی رقم'));
	assert.equal(await f.inputValue('#a-land-ft'), '272.25');
	await f.selectOption('#a-land-ft', '225');
	await f.fill('#a-land-foot', '10');
	await f.click('#go');
	assert.ok(byName(await rows(f))['بیوی'][2].includes('فٹ'));
	await ctx.close();
});

const ASK = [
	['Rs 20 lakh', 'A man died. Heirs: wife, two sons, three daughters, mother alive, father died before. Estate Rs 20 lakh and 4 kanal land', 'Rs 20,00,000'],
	['60 lakh', 'Man died, wife and 2 daughters, father and mother alive, 60 lakh', 'Rs 60,00,000'],
	['1 lakh 60 hazar', 'Ek aadmi fout hua, do biwiyan aur ek beta, tarka 1 lakh 60 hazar rupay', 'Rs 1,60,000'],
	['12 lakh cash', 'A man died leaving 2 sons and 1 daughter, 10 marla house and 12 lakh cash', 'Rs 12,00,000'],
	['Estate 160000', 'A man died. Heirs: two wives and one son. Estate 160000', 'Rs 1,60,000'],
];
for (const [name, text, cash] of ASK) {
	test('F2 parser money: ' + name, async () => {
		const { ctx, f } = await open();
		await f.fill('#askText', text);
		await f.click('#askGo');
		assert.ok((await f.textContent('#summary')).includes(cash), name);
		await ctx.close();
	});
}

test('F3: a son who died first and "left two sons" gives grandsons; "my father" warns', async () => {
	const { ctx, f } = await open();
	await f.fill('#askText', 'A man died. His son died before him and left two sons. Another son is alive. Estate Rs 300000');
	await f.click('#askGo');
	await f.click('#go');
	assert.equal(byName(await rows(f))['بیٹا 2'][1], '1', 'the fiqh tab opens first: the living son takes all');
	await f.click('#view [data-v="law"]');
	const r = byName(await rows(f));
	assert.equal(r['بیٹا 2'] && r['بیٹا 2'][1], '1/2', 'section 4 tab: the living son 1/2, the two sons of the late son 1/4 each');
	assert.ok((await f.textContent('#summary')).includes('نواسے نواسیاں2'));
	await f.click('#clear');
	await f.fill('#askText', 'My father passed away. He left 2 sons, 1 daughter and my mother.');
	await f.click('#askGo');
	assert.ok((await f.$$('#askOut .err')).length >= 1, 'first-person warning');
	await ctx.close();
});

test("F13: a question does not replace the user's own form without asking", async () => {
	const { ctx, f } = await open();
	await f.fill('#a-cash-amount', '500000');
	await f.click('[data-step^="r-son-"][data-d="1"]');
	await f.fill('#askText', 'ek aurat fout hui, shohar aur ek beti');
	await f.click('#askGo');
	assert.equal(await f.isVisible('#askYes'), true);
	await f.click('#askNo');
	assert.ok((await f.textContent('#summary')).includes('5,00,000'));
	await f.click('#askGo');
	await f.click('#askYes');
	assert.ok((await f.textContent('#summary')).includes('شوہر1'));
	// A form filled from a question and then changed by hand is the user's own: the next question asks again.
	await f.click('[data-step^="r-daughter-"][data-d="1"]');
	await f.fill('#askText', 'ek aadmi fout hua, biwi aur ek beta');
	await f.click('#askGo');
	assert.equal(await f.isVisible('#askYes'), true, 'asks after hand edits');
	await ctx.close();
});

test('Step-parents: drawn in the tree over the half-siblings and listed as not heirs, never counted', async () => {
	const { ctx, f, errors } = await open();
	await f.fill('#askText', 'ek aurat fout hui. shohar, ek saga bhai, ek maa shareek bhai, ek baap shareek behn. walid aur walida pehle fout');
	await f.click('#askGo');
	await f.click('#go');
	await f.waitForSelector('#resultSec:not([hidden])');
	assert.equal(await f.$$eval('#tree [data-node="stepm"]', (e) => e.length), 1, 'step-mother over the paternal half-sister');
	assert.equal(await f.$$eval('#tree [data-node="stepf"]', (e) => e.length), 1, 'step-father over the maternal half-brother');
	assert.equal(await f.$$eval('#tree [data-node="stepm"].via', (e) => e.length), 1, 'dashed: no share');
	const none = await f.textContent('ul.none');
	assert.ok(none.includes('سوتیلی والدہ') && none.includes('سوتیلے والد'), 'both in the no-share list');
	const r = byName(await rows(f));
	assert.equal(r['سوتیلی والدہ'], undefined, 'not a row of the share table');
	assert.ok((await f.textContent('#summary')).includes('شوہر1'));
	await f.click('#clear');
	await f.fill('#askText', 'ek aadmi fout hua, biwi aur ek saga bhai');
	await f.click('#askGo');
	await f.click('#go');
	await f.waitForSelector('#resultSec:not([hidden])');
	assert.equal(await f.$$eval('#tree [data-node^="step"]', (e) => e.length), 0, 'no half-siblings, no step-parent');
	assert.deepEqual(errors, []);
	await ctx.close();
});

test('the shajra names the fiqh or the law of its shares, on screen and in the PDF; one line leads to the section 4 result', async () => {
	const fam = [['wife', 0, -1, ''], ['son', 0, -1, ''], ['son', 1, -1, ''], ['grandson', 0, 2, '']];
	const { ctx, f, errors } = await open('#w=' + enc({ w: 'fiqh', a: { cash: { amount: '960000' } }, p: fam }));
	if (!await f.$('#tree')) await f.click('#go');
	const basis = () => f.$eval('#tree .basis', (e) => e.textContent);
	const pdfBasis = () => f.evaluate(() => { document.getElementById('pdf').click(); return document.querySelector('#rtree .basis').textContent; });
	assert.match(await basis(), /فقہ حنفی .*دفعہ 4 شامل نہیں/);
	assert.doesNotMatch(await f.textContent('#result'), /قانون کے مطابق وارث نہیں/);
	await f.click('#toLaw');
	assert.equal(await f.getAttribute('#view [data-v="law"]', 'aria-pressed'), 'true');
	assert.match(await basis(), /پاکستانی قانون.*1961، دفعہ 4 \(باقی فقہ حنفی\)/);
	assert.equal(await f.$('#toLaw'), null, 'no line on the section 4 tab itself');
	assert.equal(await pdfBasis(), await basis());
	assert.equal(await f.$$eval('#tree .node .basis', (x) => x.length), 0, 'nothing inside the tree');
	assert.deepEqual(errors, []);
	await ctx.close();
	// Ja'fari, and a family where section 4 changes nothing: the fiqh alone, and no line.
	for (const [m, re] of [['jafari', /^حصے: فقہ جعفری \(آیت اللہ سیستانی\)$/], ['shafii', /^حصے: فقہ شافعی \([^)]*\)$/]]) {
		const o = await open('#w=' + enc({ m, w: 'fiqh', p: m === 'jafari' ? fam : fam.slice(0, 2) }));
		if (!await o.f.$('#tree')) await o.f.click('#go');
		assert.match(await o.f.$eval('#tree .basis', (e) => e.textContent), re);
		assert.equal(await o.f.$('#toLaw'), null);
		await o.ctx.close();
	}
});

test('the reason under a box without a share fits the family (Ja\'fari grandson; section 4 without a living son)', async () => {
	const a = await open('#w=' + enc({ m: 'jafari', w: 'fiqh', p: [['son', 0, -1, ''], ['son', 1, -1, ''], ['grandson', 0, 1, '']] }));
	if (!await a.f.$('#tree')) await a.f.click('#go');
	const t = await a.f.textContent('#tree');
	assert.doesNotMatch(t, /ان کے والد\/والدہ زندہ ہیں/);
	assert.match(t, /اولاد کی موجودگی میں محروم/);
	await a.ctx.close();
	const b = await open('#w=' + enc({ w: 'law', p: [['son', 1, -1, ''], ['granddaughter', 0, 0, ''], ['brother', 0, -1, '']] }));
	if (!await b.f.$('#tree')) await b.f.click('#go');
	assert.equal(await b.f.getAttribute('#view [data-v="law"]', 'aria-pressed'), 'true');
	const u = await b.f.textContent('#tree');
	assert.doesNotMatch(u, /بیٹے کی موجودگی میں محروم/);
	assert.match(u, /پہلے فوت بیٹے کی اولاد کی وجہ سے محروم/);
	assert.deepEqual(a.errors.concat(b.errors), []);
	await b.ctx.close();
});

test('a divorced wife is chosen in the form, drawn without a share and kept in the share link', async () => {
	const { ctx, f, errors } = await open('#w=' + enc({ a: { cash: { amount: '160000' } }, p: [['wife', 0, -1, ''], ['wife', 0, -1, ''], ['son', 0, -1, '']] }));
	assert.equal(await f.$$eval('[data-status] option[value="divorced"]', (o) => o.length), 2, 'only wives have the choice');
	assert.equal(await f.$('#divNote'), null);
	await f.selectOption('[data-status="p1"]', 'divorced');
	assert.match(await f.textContent('#divNote'), /عدت/);
	assert.match(await f.textContent('#summary'), /بیویاں1 \(\+1 طلاق یافتہ\)/);
	await f.click('#go');
	const r = byName(await rows(f));
	assert.equal(r['بیوی 1'], undefined);
	assert.equal(r['بیوی 2'][1], '1/8');
	assert.match(await f.textContent('#tree [data-node="p1"].via.leaf'), /مطلقہ، طلاق یافتہ.*حصہ نہیں بنتا/);
	assert.equal(await f.$$eval('#wiP option[value="p1"]', (o) => o.length), 0);
	const link = await f.inputValue('#shLink');
	assert.deepEqual(dec(link).p.filter((p) => p[0] === 'wife').map((p) => p[1]), [3, 0]);
	assert.deepEqual(errors, []);
	await ctx.close();
	const o = await open('#w=' + link.split('#w=')[1]);
	assert.match(await o.f.textContent('#tree'), /مطلقہ/);
	await o.ctx.close();
	// Alone, she is not an heir at all.
	const n = await open('#w=' + enc({ p: [['wife', 3, -1, '']] }));
	if (!await n.f.$('#result .err')) await n.f.click('#go');
	assert.match(await n.f.textContent('#result'), /کوئی زندہ وارث نہیں/);
	await n.ctx.close();
});

for (const lang of ['ur', 'en']) test('wives stand right, left, then outside, of the deceased (' + lang + ')', async () => {
	for (let k = 1; k <= 4; k++) {
		const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 } });
		const page = await ctx.newPage();
		const wives = Array.from({ length: k }, (_, i) => ['wife', i === 0 ? 3 : 0, -1, '']);
		await page.goto(base + 'assets/wirasat/app.html' + (lang === 'en' ? '?lang=en' : '') + '#w=' + enc({ p: [['father', 0, -1, ''], ['mother', 0, -1, '']].concat(wives, [['son', 0, -1, ''], ['daughter', 0, -1, '']]) }));
		await page.waitForSelector('#tree svg.links path', { state: 'attached' });
		const x = await page.evaluate(() => {
			const c = (id) => { const b = document.querySelector('#tree [data-node="' + id + '"] .shape').getBoundingClientRect(); return b.left + b.width / 2; };
			return [...document.querySelectorAll('#tree .node.leaf')].filter((n) => /^p[3-6]$/.test(n.dataset.node)).map((n) => [n.dataset.node, c(n.dataset.node) - c('self')]).sort().map((a) => a[1]);
		});
		assert.equal(x.length, k);
		assert.ok(x[0] > 0, 'first wife on the right');
		if (k > 1) assert.ok(x[1] < 0, 'second on the left');
		if (k > 2) assert.ok(x[2] > x[0], 'third outside the first');
		if (k > 3) assert.ok(x[3] < x[1], 'fourth outside the second');
		if (process.env.SHOTS) await (await page.$('.treebox')).screenshot({ path: process.env.SHOTS + '/' + lang + k + '.png' });
		await ctx.close();
	}
});

test('each wife\'s children are entered under her and drawn under her; the shares stay the same', async () => {
	const { ctx, f, errors } = await open('#w=' + enc({ a: { cash: { amount: '160000' } }, p: [['father', 0, -1, ''], ['mother', 0, -1, ''], ['wife', 0, -1, ''], ['son', 0, -1, '']] }));
	assert.equal((await f.$$('.wk')).length, 1);
	const before = byName(await rows(f));
	await f.click('[data-step^="r-wife-"][data-d="1"]');
	assert.equal((await f.$$('.wk')).length, 2);
	await f.selectOption('[data-status="p5"]', 'divorced');
	await f.selectOption('[data-mum="p4"]', 'p3');
	assert.equal(await f.$$eval('.wk [data-name="p4"]', (e) => e.length), 1, 'moved under the first wife');
	await f.click('[data-step="w-p5-son"][data-d="1"]');
	await f.click('[data-step="w-p5-daughter"][data-d="1"]');
	await f.click('#looseOn');
	await f.click('[data-step^="r-daughter-"][data-d="1"]');
	assert.match(await f.textContent('#summary'), /بیٹے2.*بیٹیاں2/);
	await f.selectOption('[data-status="p6"]', 'before');
	await f.click('[data-step="k-p6-grandson"][data-d="1"]');
	await f.selectOption('[data-status="p6"]', 'alive');
	await f.click('#go');
	const r = byName(await rows(f));
	assert.equal(r['بیوی 1'][1], before['بیوی'][1]);
	assert.equal(r['بیٹا 1'][1], r['بیٹا 2'][1], 'sons of both wives get the same');
	assert.equal(r['بیٹی 1'][1], r['بیٹی 2'][1]);
	const col = await f.evaluate(() => {
		const c = (id) => { const b = document.querySelector('#tree [data-node="' + id + '"] .shape').getBoundingClientRect(); return b.left + b.width / 2; };
		return { w1: c('p3'), s1: c('p4'), w2: c('p5'), s2: c('p6'), d2: c('p7'), self: c('self'), d: c('p8') };
	});
	assert.ok(Math.abs(col.w1 - col.s1) < 3, 'the only son of the first wife stands right under her');
	assert.ok(Math.abs(col.w2 - (col.s2 + col.d2) / 2) < 8, 'the second wife\'s two children are centred under her');
	assert.ok(Math.abs(col.self - col.d) < 8, 'a child without a chosen mother stays under the deceased');
	const link = await f.inputValue('#shLink');
	const o = await open('#w=' + link.split('#w=')[1]);
	assert.equal((await o.f.$$('.wk [data-name]')).length, 3, 'the mothers are kept in the share link');
	await o.ctx.close();
	// Removing a wife keeps her children.
	await f.click('[data-step^="r-wife-"][data-d="-1"]');
	assert.match(await f.textContent('#summary'), /بیٹے2.*بیٹیاں2/);
	assert.deepEqual(errors, []);
	await ctx.close();
});

test('with a wife the children step goes away and nobody is lost; without one it comes back', async () => {
	const { ctx, f, errors } = await open('#w=' + enc({ p: [['wife', 0, -1, ''], ['wife', 0, -1, ''], ['son', 0, -1, ''], ['daughter', 0, -1, '']] }));
	const nos = () => f.$$eval('.form .sec', (x) => x.filter((e) => !e.hidden).map((e) => e.querySelector('.no').textContent).join(''));
	assert.equal(await f.isVisible('#childrenSec'), false);
	assert.equal(await nos(), '12345678');
	assert.equal((await f.$$('#looseBox [data-name]')).length, 2, 'children typed before stay in the form');
	await f.click('[data-allmum="p2"]');
	assert.equal(await f.$('#looseBox'), null);
	assert.equal((await f.$$('.wk [data-name]')).length, 2);
	assert.match(await f.textContent('#summary'), /بیٹے1.*بیٹیاں1/);
	await f.click('#looseOn');
	await f.click('#looseBox [data-step^="r-son-"][data-d="1"]');
	assert.match(await f.textContent('#summary'), /بیٹے2/);
	await f.click('[data-step^="r-wife-"][data-d="-1"]');
	await f.click('[data-step^="r-wife-"][data-d="-1"]');
	assert.equal(await f.isVisible('#childrenSec'), true);
	assert.equal(await nos(), '123456789');
	assert.equal((await f.$$('#children [data-name]')).length, 3);
	assert.deepEqual(errors, []);
	await ctx.close();
});

test('brothers, sisters and others are asked only when they can matter, by madhab', async () => {
	// [people, madhab, are the brothers and sisters asked?]
	const F = (s) => ['father', s, -1, ''], M = (s) => ['mother', s, -1, ''], w = ['wife', 0, -1, ''], s = ['son', 0, -1, ''], d = ['daughter', 0, -1, ''];
	const cases = [
		[[F(1), M(1), w], 'hanafi', true],
		[[F(1), M(1), w, s], 'hanafi', false],
		[[F(1), M(1), w, d], 'hanafi', true],
		[[F(1), M(1), w, d], 'jafari', false],
		[[F(0), M(1), w], 'hanafi', false],
		[[F(0), M(0), w], 'hanafi', true] // they get nothing, but two of them lower the mother's share
	];
	for (const [p, m, want] of cases) {
		const { ctx, f, errors } = await open('#w=' + enc({ m, p }));
		assert.equal(await f.$$eval('#others [data-step^="r-brother-"]', (e) => e.length > 0), want, m + ' ' + JSON.stringify(p));
		assert.equal(await f.$eval('#moreBox', (e) => e.open), !p.some((x) => x === s || x === d), 'opens itself only for a spouse without children');
		if (!want) {
			await f.$eval('#moreBox', (e) => { e.open = true; });
			await f.click('[data-anyway="1"]');
			assert.equal((await f.$$('#others [data-step^="r-brother-"]')).length, 2, 'can still be entered for the tree');
		}
		assert.deepEqual(errors, []);
		await ctx.close();
	}
});

test('an asset chosen but left empty never shows as "0 kanal 0 marla" or "Rs 0"; the note names it', async () => {
	const p = [['wife', 0, -1, ''], ['son', 0, -1, '']];
	const zero = /0 کنال 0 مرلہ|0 kanal 0 marla|Rs 0(?!\d)/;
	for (const m of ['hanafi', 'jafari']) {
		const { ctx, f, errors } = await open('#w=' + enc({ m, p, a: { land: {}, cash: {} } }));
		assert.doesNotMatch(await f.textContent('#result'), zero, m);
		assert.match(await f.textContent('#tree [data-node="p1"]'), /1\/8.*12\.50%/);
		assert.match(await f.textContent('#emptyNote'), /رقم، زمین کا رقبہ/);
		assert.match(await f.textContent('#summary'), /جائیدادمقدار نہیں لکھی/);
		await f.click('#pdf');
		assert.doesNotMatch(await f.textContent('#report') + await f.textContent('#report1'), zero, 'PDF ' + m);
		assert.deepEqual(errors, []);
		await ctx.close();
	}
	// With the area typed, a Sunni wife gets her part of it; a Ja'fari wife is told in words why she gets none.
	const a = { land: { kanal: '8' } };
	const h = await open('#w=' + enc({ p, a }));
	assert.match(await h.f.textContent('#tree [data-node="p1"]'), /1 کنال 0 مرلہ/);
	assert.equal(await h.f.$('#emptyNote'), null);
	await h.ctx.close();
	const j = await open('#w=' + enc({ m: 'jafari', p, a }));
	assert.match(await j.f.textContent('#tree [data-node="p1"]'), /زمین میں حصہ نہیں/);
	assert.doesNotMatch(await j.f.textContent('#tree [data-node="p1"]'), zero);
	await j.ctx.close();
});
