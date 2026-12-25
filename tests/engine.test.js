// Run: node --test tests/engine.test.js (or npm run test:js for every engine test)
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../assets/js/engine.js');

// Sample prices: Rs 3,85,000 per tola of 24K gold, Rs 4,500 per tola of silver.
const prices = { gold: 385000 / E.GRAMS_PER_TOLA, silver: 4500 / E.GRAMS_PER_TOLA };

const sample = {
	money: { cash: 150000, bank: 350000 },
	goldWorn: { weight: 3, unit: 'tola', karat: 22 },
	liabilities: { debts: 100000 },
};

const round = (n) => Math.round(n);

test('Hanafi: worn jewellery included, debts deducted, silver nisab', () => {
	const r = E.calculate('hanafi', sample, prices);
	assert.equal(r.nisabBasis, 'silver');
	assert.equal(round(r.zakatable), 1458750);
	assert.equal(round(r.zakat), 36469);
	assert.equal(r.due, true);
});

test("Shafi'i: jewellery exempt, debts not deducted, gold nisab -> below nisab", () => {
	const r = E.calculate('shafii', sample, prices);
	assert.equal(r.nisabBasis, 'gold');
	assert.equal(r.due, false);
	assert.equal(r.zakat, 0);
});

test("Shafi'i with silver basis chosen by user", () => {
	const r = E.calculate('shafii', { ...sample, nisabBasis: 'silver' }, prices);
	assert.equal(round(r.zakat), 12500); // 5,00,000 x 2.5%, no debt deduction
});

test('Maliki and Hanbali: jewellery exempt, debts deducted', () => {
	assert.equal(round(E.calculate('maliki', sample, prices).zakat), 10000);
	assert.equal(round(E.calculate('hanbali', sample, prices).zakat), 10000);
});

test('Ahl-e-Hadith: jewellery included, lower nisab, debts not deducted (IslamQA 22426)', () => {
	const r = E.calculate('ahlehadith', sample, prices);
	// 1,50,000 + 3,50,000 + 3 tola 22K (10,58,750) = 15,58,750; the 1,00,000 debt is not subtracted.
	assert.equal(round(r.zakatable), 1558750);
	assert.equal(round(r.zakat), 38969);
	assert.equal(r.debtsDeducted, 0);
	assert.equal(E.MADHABS.ahlehadith.debts, false);
	assert.equal(r.lines.find((l) => l.key === 'debts').included, false);
	// Debts larger than all wealth still do not cancel zakat.
	assert.equal(E.calculate('ahlehadith', { money: { cash: 300000 }, liabilities: { debts: 500000 } }, prices).zakat, 7500);
});

test('A zero nisab (missing silver or gold rate) never makes zakat due', () => {
	const noSilver = { gold: prices.gold, silver: 0 };
	for (const k of E.MADHAB_ORDER) {
		const r = E.calculate(k, { money: { cash: 100 } }, noSilver);
		if (r.nisab === 0) assert.equal(r.due, false, k);
	}
	assert.equal(E.calculate('hanafi', { money: { cash: 100 } }, noSilver).due, false);
	assert.equal(E.calculate('hanafi', { money: { cash: 100 } }, { gold: 0, silver: 0 }).zakat, 0);
});

test("Ja'fari (Sistani): no zakat on paper money or jewellery, khums note", () => {
	const r = E.calculate('jafari', sample, prices);
	assert.equal(r.zakat, 0);
	assert.equal(r.khums, true);
	assert.deepEqual(r.notes, ['jafari_khums']);
});

test('Hanafi: only gold below 7.5 tola is not zakatable (gold nisab applies)', () => {
	const r = E.calculate('hanafi', { goldKept: { weight: 7, unit: 'tola', karat: 24 } }, prices);
	assert.equal(r.nisabBasis, 'gold');
	assert.equal(r.due, false);
});

test('Hanafi: only gold of 7.5 tola 24K is zakatable', () => {
	const r = E.calculate('hanafi', { goldKept: { weight: 7.5, unit: 'tola', karat: 24 } }, prices);
	assert.equal(r.due, true);
	assert.ok(Math.abs(r.zakat - 7.5 * 385000 * 0.025) < 0.01);
});

test('Hanafi: small gold plus small cash combine on silver nisab (Deoband 702)', () => {
	const r = E.calculate('hanafi', { money: { cash: 50000 }, goldKept: { weight: 15, unit: 'gram', karat: 24 } }, prices);
	assert.equal(r.nisabBasis, 'silver');
	assert.equal(r.due, true);
});

test("Shafi'i: worn gold above 860 g becomes zakatable", () => {
	const r = E.calculate('shafii', { goldWorn: { weight: 900, unit: 'gram', karat: 24 } }, prices);
	assert.ok(r.notes.includes('shafii_excess_jewellery'));
	assert.equal(r.due, true);
});

test("Shafi'i: the 860 g limit uses the gross weight, with its own why key", () => {
	// 900 g of 18K is only 675 g pure, but the jewellery itself weighs above the limit.
	const r = E.calculate('shafii', { goldWorn: { weight: 900, unit: 'gram', karat: 18 } }, prices);
	assert.ok(r.notes.includes('shafii_excess_jewellery'));
	assert.equal(r.lines.find((l) => l.key === 'goldWorn').why, 'shafii_jewellery_excess');
	const under = E.calculate('shafii', { goldWorn: { weight: 800, unit: 'gram', karat: 24 } }, prices);
	assert.equal(under.lines.find((l) => l.key === 'goldWorn').why, 'jewellery_no');
	assert.equal(under.due, false);
});

test('Debts larger than wealth give zero, not negative', () => {
	const r = E.calculate('hanafi', { money: { cash: 1000 }, liabilities: { debts: 5000 } }, prices);
	assert.equal(r.zakatable, 0);
	assert.equal(r.zakat, 0);
});

test('compare returns all six madhabs in order', () => {
	assert.deepEqual(E.compare(sample, prices).map((r) => r.madhab), E.MADHAB_ORDER);
});

test('perGram converts USD/oz with fx', () => {
	const p = E.perGram({ goldUsdOz: 3110.34768, silverUsdOz: 31.1034768, fx: 2 });
	assert.ok(Math.abs(p.gold - 200) < 1e-9);
	assert.ok(Math.abs(p.silver - 2) < 1e-9);
});

test('Roman Urdu parser', () => {
	assert.deepEqual(E.parseText('mere paas 3 tola sona aur 5 lakh hai cash'), {
		gold: { weight: 3, unit: 'tola' }, cash: 500000,
	});
	const r = E.parseText('5 tola 22k sona, 2 lakh bank, 50k cash aur 1.5 lakh qarz');
	assert.deepEqual(r.gold, { weight: 5, unit: 'tola', karat: 22 });
	assert.equal(r.bank, 200000);
	assert.equal(r.cash, 50000);
	assert.equal(r.debts, 150000);
	assert.deepEqual(E.parseText('100 gram chandi + 1 crore business'), {
		silver: { weight: 100, unit: 'gram' }, stock: 10000000,
	});
	assert.equal(E.parseText('committee mein 60,000').committee, 60000);
});

test('Roman Urdu parser: compound amounts, currency words, no commas, spoken fractions', () => {
	assert.deepEqual(E.parseText('5 lakh 50 hazar cash'), { cash: 550000 });
	assert.deepEqual(E.parseText('Rs.50000 cash'), { cash: 50000 });
	assert.deepEqual(E.parseText('rs 50000 cash'), { cash: 50000 });
	assert.deepEqual(E.parseText('PKR 50000 cash'), { cash: 50000 });
	assert.deepEqual(E.parseText('3 tola sona 5 lakh cash'), { gold: { weight: 3, unit: 'tola' }, cash: 500000 });
	assert.deepEqual(E.parseText('3 tola sona, 1 tola sona'), { gold: { weight: 4, unit: 'tola' } });
	assert.deepEqual(E.parseText('5 lakh rupay bank mein'), { bank: 500000 });
	assert.deepEqual(E.parseText('50000 rupay'), { cash: 50000 });
	assert.deepEqual(E.parseText('dedh lakh cash'), { cash: 150000 });
	assert.deepEqual(E.parseText('dhai lakh cash'), { cash: 250000 });
	assert.deepEqual(E.parseText('arhai lakh bank'), { bank: 250000 });
	assert.deepEqual(E.parseText('sawa 2 tola sona'), { gold: { weight: 2.25, unit: 'tola' } });
	assert.deepEqual(E.parseText('sadhe 3 lakh bank'), { bank: 350000 });
	assert.deepEqual(E.parseText('3 tola sona 20k cash'), { gold: { weight: 3, unit: 'tola' }, cash: 20000 });
});

test('fitrana and khums', () => {
	assert.equal(E.fitrana(5, 300), 1500);
	assert.equal(E.khums({ savings: 100000, unusedItems: 20000 }).khums, 24000);
});

test('country defaults', () => {
	assert.deepEqual(E.countryDefaults('pk'), { currency: 'PKR', unit: 'tola', madhab: 'hanafi' });
	assert.equal(E.countryDefaults('ID').madhab, 'shafii');
	assert.equal(E.countryDefaults('XX').currency, 'USD');
	assert.equal(E.countryDefaults('AE').madhab, 'maliki');
	assert.equal(E.countryDefaults('JO').madhab, 'shafii');
});

test('zakat already paid (bank deduction) reduces what is left to pay', () => {
	const input = { money: { bank: 800000, savingsCerts: 200000 }, liabilities: { bankDeducted: 20000 } };
	const r = E.calculate('hanafi', input, prices);
	assert.equal(round(r.zakat), 25000);
	assert.equal(r.paid, 20000);
	assert.equal(round(r.payable), 5000);
	// Paid more than owed: nothing left, never negative.
	const over = E.calculate('hanafi', { money: { bank: 400000 }, liabilities: { paidAlready: 50000 } }, prices);
	assert.equal(over.payable, 0);
	assert.equal(over.paid, over.zakat);
	// Ja'fari: zakat 0, so nothing is payable.
	assert.equal(E.calculate('jafari', input, prices).payable, 0);
	// Family total sums what is left to pay.
	assert.equal(round(E.family([r, E.calculate('hanafi', { money: { bank: 400000 } }, prices)])), 15000);
	assert.equal(E.parseText('2 lakh behbood').savingsCerts, 200000);
});

test('hawl dates and missed years', () => {
	assert.deepEqual(E.hawlDates('2025-03-01', 2), ['2026-02-18', '2027-02-08']);
	assert.equal(E.hawlYearsBetween('2023-01-01', '2026-01-01'), 3);
	const m = E.missedZakat([500000, 500000], 100000, true);
	assert.equal(m.rows[0].zakat, 12500);
	assert.equal(m.rows[1].zakat, (500000 - 12500) * 0.025);
	assert.equal(E.missedZakat([500000, 500000], 100000, false).total, 25000);
	assert.equal(E.missedZakat([50000], 100000, false).total, 0);
});

test('ushr and livestock', () => {
	assert.deepEqual(E.ushr('hanafi', 400, 100, 'rain'), { rate: 0.1, nisabKg: 0, due: true, kg: 40, value: 4000 });
	assert.equal(E.ushr('shafii', 400, 100, 'rain').due, false);
	assert.equal(E.ushr('maliki', 1000, 100, 'irrigated').kg, 50);
	assert.equal(E.ushr('ahlehadith', 400, 100, 'rain').due, false);
	assert.equal(E.ushr('jafari', 700, 100, 'rain').due, false);
	assert.equal(E.ushr('jafari', 900, 100, 'rain').nisabKg, 847);
	assert.equal(E.ushr('jafari', 900, 100, 'rain').kg, 90);
	assert.deepEqual(E.livestock('sheep', 39), []);
	assert.deepEqual(E.livestock('sheep', 121), [{ n: 2, what: 'sheep' }]);
	assert.deepEqual(E.livestock('sheep', 450), [{ n: 4, what: 'sheep' }]);
	assert.deepEqual(E.livestock('cows', 30), [{ n: 1, what: 'tabi' }]);
	assert.deepEqual(E.livestock('cows', 70), [{ n: 1, what: 'tabi' }, { n: 1, what: 'musinnah' }]);
	assert.deepEqual(E.livestock('cows', 120), [{ n: 3, what: 'musinnah' }]);
	assert.deepEqual(E.livestock('camels', 12), [{ n: 2, what: 'sheep' }]);
	assert.deepEqual(E.livestock('camels', 50), [{ n: 1, what: 'hiqqa' }]);
});

test('haq mehr in silver', () => {
	assert.equal(E.DIRHAM_G, 3.0618);
	assert.equal(Math.round(E.mehrGrams(E.MEHR.fatimi[0]) * 10) / 10, 1530.9);
	assert.equal(Math.round(E.mehrGrams(E.MEHR.fatimi[0]) / E.GRAMS_PER_TOLA * 100) / 100, 131.25);
	assert.equal(Math.round(E.mehrGrams(E.MEHR.minimum[0]) * 1000) / 1000, 30.618);
	assert.equal(E.mehrGrams(E.MEHR.minimum[1]), 34);
	const c = E.mehrCheck(1530.9 * 300, 300);
	assert.equal(Math.round(c.ofFatimi * 1000), 1000);
	assert.equal(c.belowMin, false);
	assert.equal(E.mehrCheck(1000, 300).belowMin, true);
	assert.equal(E.mehrCheck(0, 300).belowMin, false);
	assert.equal(E.mehrCheck(5000, 0).grams, 0);
});

test('diyat is the value of 30,630 g of silver; notified amounts match the PHP constant', () => {
	assert.equal(E.diyatValue(100), 3063000);
	assert.equal(E.DIYAT_NOTIFIED[0].fy, '2026-27');
	const php = require('node:fs').readFileSync(require('node:path').join(__dirname, '../includes/class-frontend.php'), 'utf8');
	assert.match(php, new RegExp("DIYAT_PKR\\s*=\\s*" + E.DIYAT_NOTIFIED[0].pkr + ";"));
	assert.match(php, new RegExp("DIYAT_FY\\s*=\\s*'" + E.DIYAT_NOTIFIED[0].fy + "'"));
	assert.match(php, /DIRHAM_G\s*=\s*3\.0618;/);
	assert.match(php, /DIYAT_SILVER_G\s*=\s*30630;/);
});

test('parser: karat right after "gold", unlabelled money, debts owed, Urdu script (FIX-216, FIX-217)', () => {
	const g = (weight, unit, karat) => (karat ? { gold: { weight, unit, karat } } : { gold: { weight, unit } });
	assert.deepEqual(E.parseText('gold 22k 5 tola'), g(5, 'tola', 22));
	assert.deepEqual(E.parseText('sona 22k 5 tola'), g(5, 'tola', 22));
	assert.deepEqual(E.parseText('22k gold 5 tola'), g(5, 'tola', 22));
	assert.deepEqual(E.parseText('22k 5 tola sona'), g(5, 'tola', 22));
	assert.deepEqual(E.parseText('gold 22 karat 5 tola'), g(5, 'tola', 22));
	assert.deepEqual(E.parseText('5 tola 22kt sona'), g(5, 'tola', 22));
	assert.deepEqual(E.parseText('gold 22-carat 3 tola'), g(3, 'tola', 22));
	assert.deepEqual(E.parseText('gold 18k 10 gram'), g(10, 'gram', 18));
	assert.deepEqual(E.parseText('۳ tola sona ۲۲k'), g(3, 'tola', 22));
	assert.deepEqual(E.parseText('۳ تولہ سونا اور ۵ لاکھ بینک'), { gold: { weight: 3, unit: 'tola' }, bank: 500000 });
	assert.deepEqual(E.parseText('3 tola 5 gram sona'), g(39.991, 'gram'));
	// Still money, not karat: "20k cash", "50k".
	assert.deepEqual(E.parseText('3 tola sona 20k cash'), { gold: { weight: 3, unit: 'tola' }, cash: 20000 });
	const d = E.parseTextDetail('mere paas 3 tola sona hai aur 50 hazar');
	assert.deepEqual(d.values, { gold: { weight: 3, unit: 'tola' }, cash: 50000 });
	assert.deepEqual(d.guessedCash, [50000]);
	assert.deepEqual(E.parseText('I have 2 lakh in savings account and owe 50k'), { bank: 200000, debts: 50000 });
	assert.deepEqual(E.parseText('1 lakh dena hai'), { debts: 100000 });
	assert.deepEqual(E.parseText('50 hazar lena hai'), { receivables: 50000 });
	assert.deepEqual(E.parseText('5 lakh cash, 15 lakh bank, 3 tola 22k gold, 2 lakh qarz'), {
		cash: 500000, bank: 1500000, gold: { weight: 3, unit: 'tola', karat: 22 }, debts: 200000,
	});
	// Nothing to attach a weight or a small number to: reported, not dropped silently.
	assert.deepEqual(E.parseTextDetail('5 tola').unplaced, [{ amount: 5, unit: 'tola' }]);
	assert.deepEqual(E.parseTextDetail('2 lakh ka sona').unplaced, [{ amount: 200000, unit: null }]);
	assert.deepEqual(E.parseTextDetail('').values, {});
});

test('text box: home, car, minus, "nahi" and other currencies do not become cash (audit M-12)', () => {
	const P = E.parseTextDetail;
	const why = (t, c) => P(t, c).unplaced.map((x) => [x.amount, x.why]);
	assert.deepEqual(P('ghar 1 crore').values, {});
	assert.deepEqual(why('ghar 1 crore'), [[1e7, 'own']]);
	assert.deepEqual(why('car 20 lakh'), [[2e6, 'own']]);
	assert.deepEqual(P('ghar 1 crore, cash 5 lakh').values, { cash: 5e5 });
	assert.deepEqual(P('ghar mein 1 lakh cash').values, { cash: 1e5 });
	assert.deepEqual(P('20 lakh house loan').values, { debts: 2e6 });
	assert.deepEqual(P('ghar ka qarz 20 lakh').values, { debts: 2e6 });
	assert.deepEqual(why('-500000 cash'), [[5e5, 'no']]);
	assert.deepEqual(why('minus 5 lakh cash'), [[5e5, 'no']]);
	assert.deepEqual(P('minus 2 lakh qarz').values, { debts: 2e5 });
	assert.deepEqual(P('cash - 5 lakh').values, { cash: 5e5 });
	assert.deepEqual(why('10 lakh cash nahi hai'), [[1e6, 'no']]);
	assert.deepEqual(P('5 lakh cash hai qarz nahi hai').values, { cash: 5e5 });
	assert.deepEqual(P('1e6 cash').values, { cash: 1e6 });
	assert.deepEqual(why('100 dollars', 'PKR'), [[100, 'fx']]);
	assert.deepEqual(P('100 dollars', 'USD').values, { cash: 100 });
	assert.deepEqual(P('5,00,000 cash 22 karat sona 5 tola').values, { cash: 5e5, gold: { weight: 5, unit: 'tola', karat: 22 } });
});
