// Numbers printed in page text must match what the engine computes (audit FIX-032).
// Run: node --test tests/content.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../assets/js/engine.js');

const root = path.join(__dirname, '..');
const files = ['includes', 'assets/js'].flatMap((d) =>
	fs.readdirSync(path.join(root, d)).filter((f) => /\.(php|js)$/.test(f)).map((f) => path.join(d, f)));

test('silver nisab shown as the engine value (612.35 g, not 612.36 g)', () => {
	assert.equal(E.SILVER_NISAB_G.toFixed(2), '612.35');
	assert.equal(E.GOLD_NISAB_G.toFixed(2), '87.48');
	for (const f of files) {
		const s = fs.readFileSync(path.join(root, f), 'utf8');
		assert.ok(!s.includes('612.36'), f + ' still says 612.36');
	}
});

test('every page the audit asked for is listed in llms.txt', () => {
	const s = fs.readFileSync(path.join(root, 'includes/content.php'), 'utf8');
	for (const slug of ['calculators', 'contact', 'free-zakat-widget']) {
		const block = s.split("$p['" + slug + "'] = array(")[1];
		assert.ok(block, slug + ' page found');
		assert.match(block.split('<<<')[0], /'llms'\s*=>\s*true/, slug + ' has llms flag');
	}
});

test('past nisab table in PHP matches the engine (SUG-11)', () => {
	const php = fs.readFileSync(path.join(root, 'includes/class-frontend.php'), 'utf8').split('const NISAB_HISTORY')[1].split(');')[0];
	const rows = [...php.matchAll(/(\d{4}) => array\( ([\d.]+), ([\d.]+), ([\d.]+) \)/g)];
	assert.equal(rows.length, Object.keys(E.NISAB_HISTORY).length);
	for (const [, y, g, s, r] of rows) assert.deepEqual(E.NISAB_HISTORY[y], [+g, +s, +r], y);
});

test('rules that hold only in some schools are not called universal (audit 25 Dec 2026)', () => {
	const all = files.map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
	for (const gone of ['<li><strong>The iddat starts at the moment of death', 'Yes, in every school: a son', 'All tools use today', 'The engine uses exact fractions, so the shares always add up', 'حصے ہمیشہ پورے ترکے کے برابر', 'With notice on the same day']) {
		assert.ok(!all.includes(gone), gone);
	}
	assert.match(all, /ruling 2538/);
	assert.match(all, /dueHawl: 'If a full lunar year/);
	assert.match(fs.readFileSync(path.join(root, 'assets/js/pdf.js'), 'utf8'), /Due if a full lunar year/);
});

test('the 22K and 21K guide example matches the engine (audit L-1)', () => {
	const r = E.calculate('hanafi', { money: { cash: 300000 }, goldKept: { pieces: undefined, weight: 62.9166667, unit: 'gram', karat: 24 } }, { gold: 37000, silver: 380 });
	assert.equal(Math.round(r.zakat), 65698);
	assert.ok(fs.readFileSync(path.join(root, 'includes/content.php'), 'utf8').includes('Rs 65,698'));
});

test('pages do not speak of a scholar review that is pending; the "not a fatwa" notice stays (owner, 25 Dec 2026)', () => {
	const all = files.map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
	assert.doesNotMatch(all, /not yet been reviewed|put them to scholars|await confirmation|pending verification|asked for a written|<h2>Open questions|not a scholar review/);
	assert.match(all, /We are not scholars and we do not issue fatwas/);
});

test('iddat and wirasat wording holds for every madhab (verification of 25 Dec 2026, points 1-5)', () => {
	const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
	const iddat = read('includes/content-iddat-qurbani.php'), guide = read('includes/content-posts-guides.php');
	// Every general "pregnant: until birth" answer names the Ja'fari widow.
	assert.match(iddat, /ends when the baby is born; in Ja'fari fiqh a pregnant widow waits/);
	assert.equal((iddat.match(/hamla bewa ke liye paidaish ya 4 mahine 10 din/g) || []).length, 2);
	assert.equal((iddat.match(/حاملہ بیوہ کے لیے پیدائش یا چار مہینے دس دن/g) || []).length, 2);
	assert.match(guide, /hamla bewa ke liye paidaish ya 4 mahine 10 din/);
	assert.match(guide, /Ja'fari bewa: paidaish ya 4 mahine 10 din/);
	assert.doesNotMatch(iddat + guide + read('includes/content.php'), /a day or two at most|aik do din ka hai|differ by a day or two/);
	assert.doesNotMatch(read('src/wirasat/app.src.html'), /because the share passes to them|کیونکہ اس کا حصہ اس کی اولاد کو جاتا ہے/);
	assert.match(read('includes/content.php'), /6\.25 marla \(6 marla 68 sq ft\) in the Sunni schools; in Ja'fari fiqh/);
	assert.match(read('includes/content-urdu.php'), /سنی مسالک میں اس بیوی کا آٹھواں حصہ/);
});
