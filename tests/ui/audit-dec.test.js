// Browser tests for the December 2026 audit fixes (H-1, H-2, M-1, M-5 to M-7, M-11, M-12, L-6, L-7, L-13).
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


const none = [['father', 1, -1, ''], ['mother', 1, -1, '']];
const ask = async (f, text) => {
	await f.click('#clear');
	await f.fill('#askText', text);
	await f.click('#askGo');
	return f.evaluate(() => { const p = window.WIRASAT_ASK.parse(document.getElementById('askText').value); return { counts: p.counts, sex: p.sex }; });
};

// [text, counts the form may use, does the page warn]
const HEIRS = [
	['A man died, wife, 2 sons and 1 adopted son', { wife: 1, son: 2 }, true],
	['ek aadmi fout hua, biwi, do bete, ek lay palak beta', { wife: 1, son: 2 }, true],
	['ایک آدمی فوت ہوا، بیوی، دو بیٹے، ایک لے پالک بیٹی', { wife: 1, son: 2 }, true],
	['A man died. wife, two sons one adopted', { wife: 1, son: 1 }, true],
	['ek aadmi fout hua, biwi, ek beta christian, ek beti', { wife: 1, daughter: 1 }, true],
	['ek aadmi fout hua, biwi, beta muslim nahi hai, beti', { wife: 1, daughter: 1 }, true],
	['ek aadmi fout hua, biwi, 2 bete, ek beta gum shuda', { wife: 1, son: 3 }, true],
	['ek aadmi fout hua, biwi, 2 bete aur biwi hamila hai', { wife: 1, son: 2 }, true],
	['A man died, wife pregnant with a son, father', { wife: 1, father: 1 }, true],
	['ek aadmi fout hua, biwi hamila nahi, ek beta', { wife: 1, son: 1 }, false],
	['A man died, wife 5, 2 sons', { wife: 5, son: 2 }, true],
	['A man died, wife, 2 sons, no adopted son', { wife: 1, son: 2 }, false],
];
test('H-1 + L-13: a typed question never counts adopted, non-Muslim or unborn relatives silently', async () => {
	const { ctx, f, errors } = await open();
	for (const [text, counts, warns] of HEIRS) {
		assert.deepEqual((await ask(f, text)).counts, counts, text);
		assert.equal((await f.$$('#askOut .err')).length > 0, warns, text);
	}
	await ask(f, 'A man died, wife 5, 2 sons');
	assert.equal(await f.$$eval('#askOut .chip', (c) => c.some((x) => /4$/.test(x.textContent.trim()))), true, 'the box shows the 4 wives that were added');
	assert.equal((await ask(f, 'Mother died leaving husband and 2 sons')).sex, 'f');
	assert.deepEqual(errors, []);
	await ctx.close();
});

const land = (over, m = 'jafari', p = [['wife', 0, -1, ''], ['son', 0, -1, '']]) => '#w=' + enc({ m, a: { land: Object.assign({ kanal: '1' }, over), cash: { amount: '800000' } }, p: none.concat(p) });
test('H-2, L-6, L-7: Ja\'fari land and the wife', async () => {
	let o = await open(land({}));
	assert.equal(await o.f.isVisible('#noBuild'), true, 'missing building value is said');
	await o.ctx.close();
	o = await open(land({ build: '800000' }));
	assert.equal(await o.f.$('#noBuild'), null);
	assert.ok(byName(await rows(o.f))['بیوی'].join(' ').includes('Rs 1,00,000'), 'an eighth of the building value');
	await o.ctx.close();
	o = await open(land({ build: '800000', value: '500000' }));
	assert.match(await o.f.textContent('#result'), /Rs 8,00,000\).*سے زیادہ لکھی ہے/);
	await o.ctx.close();
	o = await open(land({ build: '800000' }, 'jafari', [['wife', 0, -1, '']]));
	const t = await o.f.textContent('#result');
	assert.match(t, /بیوی کے سوا کوئی وارث نہیں/);
	assert.doesNotMatch(t, /زمین باقی وارثوں میں ہے/);
	assert.ok(byName(await rows(o.f))['بغیر وارث'][2].includes('1 کنال'), 'all of the land has no heir');
	assert.ok(byName(await rows(o.f))['بغیر وارث'].join(' ').includes('Rs 6,00,000'));
	await o.ctx.close();
	o = await open(land({}, 'hanafi'));
	assert.equal(await o.f.$('#noBuild'), null, 'other schools do not get the note');
	await o.ctx.close();
});

test('M-11: the part without an heir has its own row and amount', async () => {
	for (const [m, rel, share, amount] of [['shafii', 'wife', '3/4', 'Rs 3,00,000'], ['maliki', 'wife', '3/4', 'Rs 3,00,000'], ['hanbali', 'husband', '1/2', 'Rs 2,00,000'], ['hanafi', 'wife', null, null]]) {
		const { ctx, f } = await open('#w=' + enc({ m, x: rel === 'husband' ? 'f' : 'm', a: { cash: { amount: '400000' } }, p: none.concat([[rel, 0, -1, '']]) }));
		const row = byName(await rows(f))['بغیر وارث'];
		if (!share) assert.equal(row, undefined, m);
		else { assert.equal(row[1], share, m); assert.equal(row[2], amount, m); assert.ok((await f.textContent('#result .tool')).includes(amount), 'worked sheet too'); assert.match(await f.textContent('#result .tool'), /میزان1\d*Rs 4,00,000/, 'the total is the whole estate'); }
		await ctx.close();
	}
});

test('M-7: the fiqh result opens first; the section 4 tab has its own heading; a shared section 4 link still opens it', async () => {
	const p = none.concat([['son', 0, -1, ''], ['son', 1, -1, ''], ['grandson', 0, 3, '']]);
	const { ctx, f } = await open();
	await f.click('#reset');
	await f.click('#go');
	const head = () => f.textContent('#result > .tbl thead');
	assert.equal(await f.getAttribute('#view [data-v="fiqh"]', 'aria-pressed'), 'true');
	assert.match(await head(), /شرعی حصہ/);
	await f.click('#view [data-v="law"]');
	assert.match(await head(), /قانونی حصہ/);
	assert.doesNotMatch(await head(), /شرعی حصہ/);
	await ctx.close();
	const o = await open('#w=' + enc({ w: 'law', a: { cash: { amount: '100' } }, p }));
	assert.equal(await o.f.getAttribute('#view [data-v="law"]', 'aria-pressed'), 'true');
	await o.ctx.close();
});
