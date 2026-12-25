/**
 * My Zakat Tool: calculation engine.
 *
 * Pure functions, no DOM. Runs in the browser (window.MYZT_ENGINE) and in Node (tests).
 * Rules and citations: see the Methodology page (/methodology/); it is the reference, not internal notes.
 */
(function (root, factory) {
	if (typeof module === 'object' && module.exports) {
		module.exports = factory();
	} else {
		root.MYZT_ENGINE = factory();
	}
})(typeof self !== 'undefined' ? self : this, function () {
	'use strict';

	var GRAMS_PER_TOLA = 11.6638038;
	var GRAMS_PER_OZ = 31.1034768;
	// 7.5 tola (87.4785 g, shown 87.48 g) and 52.5 tola (612.3497 g, shown 612.35 g), with 1 tola = 11.6638038 g.
	var GOLD_NISAB_G = 7.5 * GRAMS_PER_TOLA;
	var SILVER_NISAB_G = 52.5 * GRAMS_PER_TOLA;
	var RATE = 0.025;
	// Shafi'i: worn jewellery above the customary limit (200 mithqal) loses its exemption (MUIS, al-Majmu').
	// 860 g is the figure we read in MUIS; 200 mithqal at 4.25 g is 850 g. Kept until verified (FIX-024).
	var SHAFII_JEWELLERY_LIMIT_G = 860;

	/**
	 * jewellery: is worn jewellery zakatable.
	 * debts: are debts deducted.
	 * cashNisab: 'silver' | 'gold' | 'lower', default nisab for cash and mixed wealth.
	 * userNisab: may the user switch the nisab basis.
	 * combine: are gold and silver combined to complete the nisab.
	 */
	var MADHABS = {
		hanafi: {
			name: 'Hanafi', jewellery: true, debts: true, cashNisab: 'silver', userNisab: false, combine: true,
			ref: 'Darul Uloom Deoband, Fatwa 2310/H=713/th=1431 and 702/702=M/1429',
		},
		shafii: {
			name: "Shafi'i", jewellery: false, debts: false, cashNisab: 'gold', userNisab: true, combine: false,
			ref: "Imam al-Nawawi, al-Majmu'; MUIS Office of the Mufti (Zakat on Gold Jewellery)",
		},
		maliki: {
			name: 'Maliki', jewellery: false, debts: true, cashNisab: 'silver', userNisab: true, combine: true,
			ref: 'Mufti of Wilayah Persekutuan, Irsyad Fatwa 38; SeekersGuidance (debts by madhab)',
		},
		hanbali: {
			name: 'Hanbali', jewellery: false, debts: true, cashNisab: 'lower', userNisab: false, combine: true,
			ref: 'Akhsar al-Mukhtasarat, Book of Zakat (Hanbali)',
		},
		ahlehadith: {
			name: 'Ahl-e-Hadith', jewellery: true, debts: false, cashNisab: 'lower', userNisab: false, combine: true,
			ref: 'Permanent Committee (al-Lajnah ad-Daimah) via IslamQA 19901, 201807 and 22426 (debts do not reduce zakat)',
		},
		jafari: {
			name: "Shia (Ja'fari)", jewellery: false, debts: false, cashNisab: 'gold', userNisab: false, combine: false,
			ref: 'Ayatollah Sistani, Islamic Laws, rulings 1912-1916', khums: true,
		},
	};

	var MADHAB_ORDER = ['hanafi', 'shafii', 'maliki', 'hanbali', 'ahlehadith', 'jafari'];

	// Asset fields that count as money / trade wealth (same treatment in every Sunni madhab).
	var MONEY_FIELDS = ['cash', 'bank', 'committee', 'businessCash', 'stock', 'receivables', 'shares', 'crypto', 'prizeBonds', 'savingsCerts', 'plot', 'other'];
	var PAID_FIELDS = ['bankDeducted', 'paidAlready'];
	var DEBT_FIELDS = ['debts', 'installments', 'bills', 'suppliers'];

	function num(v) {
		var n = typeof v === 'number' ? v : parseFloat(String(v || '').replace(/,/g, ''));
		return isFinite(n) && n > 0 ? n : 0;
	}

	function toGrams(weight, unit) {
		var w = num(weight);
		if (unit === 'tola') return w * GRAMS_PER_TOLA;
		if (unit === 'oz') return w * GRAMS_PER_OZ;
		return w;
	}

	/** Missing karat means pure gold; a karat outside 1-24 is invalid and counts as nothing (FIX-009). */
	function karatFactor(k) {
		if (k == null || k === '') return 1;
		var n = typeof k === 'number' ? k : parseFloat(k);
		return n > 0 && n <= 24 ? n / 24 : 0;
	}

	/** Silver fineness in parts per thousand (999, 925, 900); missing or 999 and above means pure (FIX-008). */
	function finenessFactor(f) {
		var n = typeof f === 'number' ? f : parseFloat(f);
		if (!(n > 0) || n >= 999) return 1;
		return n / 1000;
	}

	/** Pure-gold grams for a metal entry {weight, unit, karat}. */
	function pureGoldGrams(item) {
		if (!item) return 0;
		return toGrams(item.weight, item.unit) * karatFactor(item.karat);
	}

	/** Gross grams of a gold entry that is mostly gold (above 12K), for the Hanafi predominance note. */
	function grossGoldGrams(item) {
		if (!item || karatFactor(item.karat) <= 0.5) return 0;
		return toGrams(item.weight, item.unit);
	}

	function silverGrams(item) {
		if (!item) return 0;
		return toGrams(item.weight, item.unit) * finenessFactor(item.fineness);
	}

	var EASTERN_DIGITS = /[\u0660-\u0669\u06f0-\u06f9]/g;
	/** Urdu/Persian and Arabic-Indic digits to 0-9. */
	function westernDigits(s) {
		return String(s).replace(EASTERN_DIGITS, function (c) { var x = c.charCodeAt(0); return String(x >= 0x6f0 ? x - 0x6f0 : x - 0x660); });
	}

	/**
	 * Read an amount typed by a visitor (FIX-006). Returns { value, ok, error }.
	 * Accepts 250000, 2,50,000, 250,000.50, Urdu/Arabic digits and a leading currency sign or code.
	 * Rejects negatives ('negative') and anything else that is not a plain number ('invalid'),
	 * such as 1e6, 1.234,56 or abc, so nothing is silently turned into a different value.
	 */
	function parseAmount(v) {
		if (typeof v === 'number') return isFinite(v) && v >= 0 ? { value: v, ok: true } : { value: 0, ok: false, error: isFinite(v) ? 'negative' : 'invalid' };
		var s = westernDigits(v == null ? '' : v).replace(/\u066b/g, '.').replace(/\u066c/g, ',').replace(/[\s\u00a0\u2009\u202f]/g, '');
		// A currency sign or code before or after the number ("Rs 5000", "5000 PKR").
		s = s.replace(/^(?:rs\.?|pkr|inr|usd|gbp|eur|aed|sar|[$\u00a3\u20ac\u20b9\u20a8])/i, '').replace(/(?:rs|pkr|inr|usd|gbp|eur|aed|sar)$/i, '');
		if (s === '') return { value: 0, ok: true };
		if (/^[-\u2212\u2013]/.test(s)) return { value: 0, ok: false, error: 'negative' };
		// Digits with grouping commas and one optional decimal point. A comma after the point (1.234,56)
		// or a single comma before 1-2 digits (12,5) is a decimal comma, which we would misread.
		if (!/^(?:\d[\d,]*)?(?:\.\d*)?$/.test(s) || !/\d/.test(s) || /^,|,$|,,|\.\d*,/.test(s) || /^\d+,\d{1,2}$/.test(s)) return { value: 0, ok: false, error: 'invalid' };
		var n = parseFloat(s.replace(/,/g, ''));
		return isFinite(n) ? { value: n, ok: true } : { value: 0, ok: false, error: 'invalid' };
	}

	/**
	 * Price per gram in the user's currency from USD-per-ounce spot prices and a USD fx rate.
	 * rates: { goldUsdOz, silverUsdOz, fx } where fx = units of the currency per 1 USD.
	 */
	function perGram(rates) {
		var fx = num(rates.fx) || 1;
		return {
			gold: (num(rates.goldUsdOz) * fx) / GRAMS_PER_OZ,
			silver: (num(rates.silverUsdOz) * fx) / GRAMS_PER_OZ,
		};
	}

	function nisabValues(prices) {
		var gold = GOLD_NISAB_G * prices.gold;
		var silver = SILVER_NISAB_G * prices.silver;
		return { gold: gold, silver: silver, lower: Math.min(gold, silver) };
	}

	function sumFields(obj, fields) {
		var s = 0;
		for (var i = 0; i < fields.length; i++) s += num(obj && obj[fields[i]]);
		return s;
	}

	/**
	 * Calculate zakat for one person under one madhab.
	 *
	 * input: {
	 *   money: { cash, bank, committee, businessCash, stock, receivables, shares, crypto, prizeBonds, savingsCerts, plot, other },
	 *   goldWorn, goldKept, silverWorn, silverKept: { weight, unit: 'gram'|'tola'|'oz', karat },
	 *   liabilities: { debts, installments, bills, suppliers, bankDeducted, paidAlready },
 *     (bankDeducted / paidAlready are zakat already paid this year: subtracted from the zakat, not from wealth)
	 *   nisabBasis: optional 'gold'|'silver' override (only where the madhab allows it)
	 * }
	 * prices: { gold, silver } per gram, pure, in the user's currency.
	 */
	function calculate(madhabKey, input, prices) {
		var m = MADHABS[madhabKey];
		if (!m) throw new Error('Unknown madhab: ' + madhabKey);
		input = input || {};
		var nisab = nisabValues(prices);
		var lines = [];
		var notes = [];

		var money = sumFields(input.money, MONEY_FIELDS);
		var goldWornG = pureGoldGrams(input.goldWorn);
		var goldKeptG = pureGoldGrams(input.goldKept);
		var silverWornG = silverGrams(input.silverWorn);
		var silverKeptG = silverGrams(input.silverKept);
		var debts = sumFields(input.liabilities, DEBT_FIELDS);

		var goldWornV = goldWornG * prices.gold;
		var goldKeptV = goldKeptG * prices.gold;
		var silverWornV = silverWornG * prices.silver;
		var silverKeptV = silverKeptG * prices.silver;

		if (m.khums) {
			// Sistani R1915-1916: zakat on gold/silver applies only to minted coins used as currency,
			// which is not the case today; paper money and jewellery carry no zakat. Khums applies instead.
			var anything = money + goldWornV + goldKeptV + silverWornV + silverKeptV;
			lines.push({ key: 'money', value: money, included: false, why: 'jafari_money' });
			lines.push({ key: 'gold', value: goldWornV + goldKeptV, included: false, why: 'jafari_gold' });
			lines.push({ key: 'silver', value: silverWornV + silverKeptV, included: false, why: 'jafari_gold' });
			return applyPaid({
				madhab: madhabKey, name: m.name, ref: m.ref, zakatable: 0, debtsDeducted: 0,
				nisab: nisab.gold, nisabBasis: 'coins', due: false, zakat: 0, lines: lines,
				notes: anything > 0 ? ['jafari_khums'] : [], khums: true,
			}, input);
		}

		// Jewellery treatment.
		var goldWornIncluded = m.jewellery;
		var silverWornIncluded = m.jewellery;
		var goldWornExcess = false;
		// The customary limit is judged on the gross weight of the jewellery, not its pure-gold content.
		if (!m.jewellery && madhabKey === 'shafii' && toGrams(input.goldWorn && input.goldWorn.weight, input.goldWorn && input.goldWorn.unit) > SHAFII_JEWELLERY_LIMIT_G) {
			goldWornIncluded = true;
			goldWornExcess = true;
			notes.push('shafii_excess_jewellery');
		}

		var goldV = goldKeptV + (goldWornIncluded ? goldWornV : 0);
		var silverV = silverKeptV + (silverWornIncluded ? silverWornV : 0);
		var goldG = goldKeptG + (goldWornIncluded ? goldWornG : 0);
		var silverG = silverKeptG + (silverWornIncluded ? silverWornG : 0);

		lines.push({ key: 'money', value: money, included: true });
		if (goldKeptV) lines.push({ key: 'goldKept', value: goldKeptV, included: true });
		if (goldWornV) lines.push({ key: 'goldWorn', value: goldWornV, included: goldWornIncluded, why: goldWornExcess ? 'shafii_jewellery_excess' : goldWornIncluded ? 'jewellery_yes' : 'jewellery_no' });
		if (silverKeptV) lines.push({ key: 'silverKept', value: silverKeptV, included: true });
		if (silverWornV) lines.push({ key: 'silverWorn', value: silverWornV, included: silverWornIncluded, why: silverWornIncluded ? 'jewellery_yes' : 'jewellery_no' });
		if (debts) lines.push({ key: 'debts', value: -debts, included: m.debts, why: m.debts ? 'debts_yes' : 'debts_no' });

		// Nisab basis for mixed wealth.
		var basis = m.cashNisab;
		if (m.userNisab && (input.nisabBasis === 'gold' || input.nisabBasis === 'silver')) basis = input.nisabBasis;

		var result;
		if (m.combine) {
			var gross = money + goldV + silverV;
			var net = m.debts ? Math.max(0, gross - debts) : gross;
			var only;
			// Only one metal and nothing else: that metal's own nisab applies (by weight).
			if (money === 0 && silverV === 0 && goldV > 0) only = 'gold';
			else if (money === 0 && goldV === 0 && silverV > 0) only = 'silver';
			var nisabV, nisabBasis;
			if (only) {
				nisabBasis = only;
				nisabV = nisab[only];
				if (m.debts && debts > 0) notes.push('debts_vs_metal');
			} else {
				nisabBasis = basis === 'lower' ? (nisab.silver <= nisab.gold ? 'silver' : 'gold') : basis;
				nisabV = nisab[nisabBasis];
			}
			var due = nisabV > 0 && net > 0 && net >= nisabV * (1 - 1e-9);
			result = {
				zakatable: net, debtsDeducted: m.debts ? Math.min(debts, gross) : 0,
				nisab: nisabV, nisabBasis: nisabBasis, due: due, zakat: due ? net * RATE : 0,
			};
		} else {
			// Shafi'i: gold and silver are separate classes. Cash and trade wealth are valued
			// against the chosen standard and joined with that metal. Debts are not deducted.
			var poolMetal = basis === 'silver' ? 'silver' : 'gold';
			var pool = money + (poolMetal === 'gold' ? goldV : silverV);
			var otherMetal = poolMetal === 'gold' ? 'silver' : 'gold';
			var otherV = poolMetal === 'gold' ? silverV : goldV;
			var otherG = poolMetal === 'gold' ? silverG : goldG;
			var otherNisabG = otherMetal === 'gold' ? GOLD_NISAB_G : SILVER_NISAB_G;
			var poolDue = nisab[poolMetal] > 0 && pool > 0 && pool >= nisab[poolMetal] * (1 - 1e-9);
			var otherDue = otherG > 0 && otherG >= otherNisabG * (1 - 1e-9);
			var z = (poolDue ? pool * RATE : 0) + (otherDue ? otherV * RATE : 0);
			if (otherV > 0) notes.push('shafii_separate');
			result = {
				zakatable: (poolDue ? pool : 0) + (otherDue ? otherV : 0), debtsDeducted: 0,
				nisab: nisab[poolMetal], nisabBasis: poolMetal, due: poolDue || otherDue, zakat: z,
				gross: pool + otherV,
			};
		}

		// Hanafi alloys (FIX-018): we count pure gold for the nisab. Some Hanafi muftis treat a piece that is
		// mostly gold (above 12K) as wholly gold; say so when that view would change the result.
		if (madhabKey === 'hanafi' && !result.due && money === 0 && silverV === 0 && goldV > 0 &&
			grossGoldGrams(input.goldWorn) + grossGoldGrams(input.goldKept) >= GOLD_NISAB_G * (1 - 1e-9)) notes.push('hanafi_alloy');
		// Maliki (FIX-021): a debt is first set against spare non-zakatable assets; we deduct it in full.
		if (madhabKey === 'maliki' && debts > 0) notes.push('maliki_debts');
		if (num(input.money && input.money.receivablesDoubtful)) notes.push('doubtful_receivables');
		// Hanafi and Maliki texts allow paying zakat on a cash loan when it is repaid (FIX-017).
		if ((madhabKey === 'hanafi' || madhabKey === 'maliki') && num(input.money && input.money.receivables)) notes.push('receivables_' + madhabKey);

		applyPaid(result, input);
		result.madhab = madhabKey;
		result.name = m.name;
		result.ref = m.ref;
		result.lines = lines;
		result.notes = notes;
		result.userNisab = m.userNisab;
		return result;
	}

	/** Zakat already paid this year (e.g. the bank's 1 Ramadan deduction) reduces what is left to pay. */
	function applyPaid(result, input) {
		var paid = sumFields(input.liabilities, PAID_FIELDS);
		result.paid = Math.min(paid, result.zakat);
		result.paidEntered = paid;
		result.payable = Math.max(0, result.zakat - paid);
		return result;
	}

	/** Same input under every madhab. */
	function compare(input, prices) {
		return MADHAB_ORDER.map(function (k) { return calculate(k, input, prices); });
	}

	/** Combine several family members' results (zakat is due on each person separately). */
	function family(results) {
		var total = 0;
		for (var i = 0; i < results.length; i++) total += results[i].payable !== undefined ? results[i].payable : results[i].zakat;
		return total;
	}

	function fitrana(persons, perPerson) {
		return Math.max(0, Math.floor(num(persons))) * num(perPerson);
	}

	/** Fidya: one fitrana-sized amount for each fast a person can never make up (Hanafi). */
	function fidya(fasts, perDay) {
		return Math.max(0, Math.floor(num(fasts))) * num(perDay);
	}

	/** Kaffara for a deliberately broken fast, when fasting 60 days is not possible: feed 60 poor people. */
	function kaffara(count, perDay) {
		return Math.max(0, Math.floor(num(count))) * 60 * num(perDay);
	}

	/* ---------- hawl (zakat year) ---------- */
	var LUNAR_YEAR_DAYS = 354.36707;

	/** Next zakat dates, one lunar year apart, from the date wealth first reached the nisab (ISO yyyy-mm-dd). */
	function hawlDates(startIso, count, fromIso) {
		var start = Date.parse(startIso + 'T00:00:00Z');
		if (isNaN(start)) return [];
		var from = fromIso ? Date.parse(fromIso + 'T00:00:00Z') : start;
		var out = [];
		for (var n = 1; out.length < (count || 3) && n < 200; n++) {
			var d = start + Math.round(n * LUNAR_YEAR_DAYS) * 864e5;
			if (d >= from) out.push(new Date(d).toISOString().slice(0, 10));
		}
		return out;
	}

	/** Completed lunar years between two ISO dates. */
	function hawlYearsBetween(startIso, endIso) {
		var a = Date.parse(startIso + 'T00:00:00Z'), b = Date.parse(endIso + 'T00:00:00Z');
		if (isNaN(a) || isNaN(b) || b < a) return 0;
		return Math.floor((b - a) / 864e5 / LUNAR_YEAR_DAYS + 1e-9);
	}

	/**
	 * Zakat for past years that were not paid. wealth: zakatable wealth on each missed zakat date, oldest first.
	 * nisabValue: one nisab for every year, or a list (one per year; an empty or 0 entry uses fallbackNisab).
	 * subtractUnpaid: treat earlier unpaid zakat as a debt that reduces later years (Hanafi view).
	 */
	function missedZakat(wealth, nisabValue, subtractUnpaid, fallbackNisab) {
		var owed = 0, rows = [];
		for (var i = 0; i < wealth.length; i++) {
			var w = num(wealth[i]);
			var nis = Array.isArray(nisabValue) ? (num(nisabValue[i]) || num(fallbackNisab)) : num(nisabValue);
			var base = subtractUnpaid ? Math.max(0, w - owed) : w;
			var z = base > 0 && base >= nis * (1 - 1e-9) ? base * RATE : 0;
			owed += z;
			rows.push({ wealth: w, base: base, zakat: z, nisab: nis });
		}
		return { rows: rows, total: owed };
	}

	/**
	 * Yearly averages for the missed-years tool (SUG-11): LBMA PM gold and silver in USD per troy ounce,
	 * and the rupee's average rate to the dollar for the calendar year. Approximate by nature: a zakat date's
	 * own price can be a few percent away from the year's average. Add a row each January.
	 */
	var NISAB_HISTORY = {
		2015: [1160.06, 15.68, 102.77], 2016: [1250.80, 17.14, 104.77], 2017: [1257.12, 17.05, 105.46],
		2018: [1268.49, 15.71, 121.82], 2019: [1392.60, 16.21, 150.04], 2020: [1769.64, 20.55, 161.84],
		2021: [1798.61, 25.14, 162.91], 2022: [1800.09, 21.73, 204.87], 2023: [1940.54, 23.35, 280.36],
		2024: [2386.20, 28.27, 278.47], 2025: [3431.54, 40.03, 281.87],
	};

	/** Nisab in a past year from the yearly averages: basis 'gold' | 'silver', currency 'USD' | 'PKR'; 0 when unknown. */
	function historicalNisab(year, basis, currency) {
		var h = NISAB_HISTORY[year];
		if (!h || (currency !== 'USD' && currency !== 'PKR')) return 0;
		var perGram = (basis === 'gold' ? h[0] : h[1]) / GRAMS_PER_OZ * (currency === 'PKR' ? h[2] : 1);
		return Math.round((basis === 'gold' ? GOLD_NISAB_G : SILVER_NISAB_G) * perGram);
	}

	/* ---------- ushr (crops) ---------- */
	var WASQ5_KG = 653; // 5 wasq (300 sa'), the Shafi'i/Maliki/Hanbali nisab for crops, about 653 kg of wheat
	var SISTANI_CROP_KG = 847; // Ayatollah Sistani: about 847 kg, and only for wheat, barley, dates and raisins

	/**
	 * Ushr on a harvest. kg: quantity, price: value per kg, watering: 'rain' (10%) | 'irrigated' (5%) | 'mixed' (7.5%).
	 * Hanafi (Imam Abu Hanifa): no nisab for crops. Other schools: due only from 5 wasq.
	 */
	function ushr(madhabKey, kg, price, watering) {
		var rate = watering === 'irrigated' ? 0.05 : watering === 'mixed' ? 0.075 : 0.1;
		var q = num(kg);
		var nisabKg = madhabKey === 'hanafi' ? 0 : madhabKey === 'jafari' ? SISTANI_CROP_KG : WASQ5_KG;
		var due = q > 0 && q >= nisabKg;
		return { rate: rate, nisabKg: nisabKg, due: due, kg: due ? q * rate : 0, value: due ? q * rate * num(price) : 0 };
	}

	/* ---------- livestock (grazing animals) ---------- */
	/**
	 * Returns a list of { n, what } to give, e.g. [{ n: 1, what: 'sheep' }].
	 * madhab: 'hanafi', 'jafari' or anything else for the Shafi'i, Maliki, Hanbali and Ahl-e-Hadith tables (SUG-11).
	 * They differ only for sheep 301-399 (Ja'fari: 4), camels at 25 (Ja'fari: 5 sheep) and camels above 120.
	 */
	function livestock(type, count, madhab) {
		var c = Math.floor(num(count));
		if (type === 'sheep') {
			if (c < 40) return [];
			if (c <= 120) return [{ n: 1, what: 'sheep' }];
			if (c <= 200) return [{ n: 2, what: 'sheep' }];
			// Sistani: 201 to 300 give 3, 301 to 399 give 4, then one per 100.
			if (c <= 300 || (c < 400 && madhab !== 'jafari')) return [{ n: 3, what: 'sheep' }];
			if (c < 400) return [{ n: 4, what: 'sheep' }];
			return [{ n: Math.floor(c / 100), what: 'sheep' }];
		}
		if (type === 'cows') {
			if (c < 30) return [];
			return split(c, 30, 'tabi', 40, 'musinnah');
		}
		if (type === 'camels') {
			if (c < 5) return [];
			if (c < 25 || (c === 25 && madhab === 'jafari')) return [{ n: Math.floor(c / 5), what: 'sheep' }];
			if (c <= 35) return [{ n: 1, what: 'bintMakhad' }];
			if (c <= 45) return [{ n: 1, what: 'bintLabun' }];
			if (c <= 60) return [{ n: 1, what: 'hiqqa' }];
			if (c <= 75) return [{ n: 1, what: 'jadha' }];
			if (c <= 90) return [{ n: 2, what: 'bintLabun' }];
			if (c <= 120) return [{ n: 2, what: 'hiqqa' }];
			if (madhab === 'hanafi') return camelsHanafi(c);
			// Abu Bakr's letter (Bukhari 1454): above 120, a bint labun for every 40 and a hiqqa for every 50.
			return split(c, 40, 'bintLabun', 50, 'hiqqa');
		}
		return [];
	}

	/** Every a = one x, every b = one y; the split that covers most animals, the older animal (y) on a tie. */
	function split(c, a, x, b, y) {
		var best = null;
		for (var m = 0; m * b <= c; m++) {
			var k = Math.floor((c - m * b) / a);
			var covered = m * b + k * a;
			if (!best || covered > best.covered || (covered === best.covered && m > best.m)) best = { m: m, k: k, covered: covered };
		}
		var out = [];
		if (best.k) out.push({ n: best.k, what: x });
		if (best.m) out.push({ n: best.m, what: y });
		return out;
	}

	/**
	 * Hanafi camels above 120 (al-Hidayah, isti'naf): the table starts again on top of the hiqqas.
	 * 121-149: 2 hiqqa plus a sheep per 5 (125-144) or a bint makhad (145-149); from 150, a hiqqa per 50 and the
	 * rest of each 50 again: a sheep per 5 up to 24, bint makhad 25-35, bint labun 36-45, one more hiqqa 46-49.
	 */
	function camelsHanafi(c) {
		var h = c < 150 ? 2 : Math.floor(c / 50), r = c - (c < 150 ? 120 : h * 50), out = [];
		if (r >= 46) { h++; r = 0; }
		out.push({ n: h, what: 'hiqqa' });
		if (r >= 36) out.push({ n: 1, what: 'bintLabun' });
		else if (r >= 25) out.push({ n: 1, what: 'bintMakhad' });
		else if (r >= 5) out.push({ n: Math.floor(r / 5), what: 'sheep' });
		return out;
	}

	/** Khums (Ja'fari): 20% of the year's surplus income still held at the khums date. */
	function khums(input) {
		var surplus = num(input.savings) + num(input.unusedItems) + num(input.tradeStock) - num(input.debts);
		surplus = Math.max(0, surplus);
		return { surplus: surplus, khums: surplus * 0.2, sahmImam: surplus * 0.1, sahmSadat: surplus * 0.1 };
	}

	/* ---------- Haq mehr and diyat (both fixed in silver) ---------- */

	// One shar'i dirham = 3.0618 g of silver, the figure used by Indo-Pak muftis
	// (10 dirham = 2 tola 7.5 masha = 30.618 g; 500 dirham = 131.25 tola = 1530.9 g).
	var DIRHAM_G = 3.0618;
	// Each view lists the dirhams and who holds it. The first one is the default.
	var MEHR = {
		minimum: [
			{ id: 'min10', dirham: 10, by: 'Hanafi: 10 dirham (al-Hidayah; Muftionline, fatwa 26854)' },
			{ id: 'min34', grams: 34, by: 'Maulana Ashraf Ali Thanwi and Mufti Rasheed Ahmad Ludhianvi: about 34 g' },
		],
		fatimi: [
			{ id: 'f500', dirham: 500, by: '500 dirham: Mufti Muhammad Shafi, Mufti Mahmood, Mufti Nizamuddin' },
			{ id: 'f480', dirham: 480, by: '480 dirham: view reported in Hanafi fatwas (Darul Uloom Trinidad)' },
			{ id: 'f400', dirham: 400, by: '400 dirham: Ibn al-Humam' },
		],
	};
	function mehrGrams(view) { return view.grams || view.dirham * DIRHAM_G; }

	/**
	 * Where an agreed mehr stands against the minimum and Mehr-e-Fatimi.
	 * amount: agreed mehr in money; silverPerGram: price of 1 g of pure silver in the same currency.
	 */
	function mehrCheck(amount, silverPerGram) {
		var a = num(amount), s = num(silverPerGram);
		if (!s) return { grams: 0, tola: 0, ofFatimi: 0, belowMin: false };
		var g = a / s;
		return {
			grams: g,
			tola: g / GRAMS_PER_TOLA,
			ofFatimi: g / mehrGrams(MEHR.fatimi[0]),
			belowMin: a > 0 && g < mehrGrams(MEHR.minimum[0]),
		};
	}

	// Pakistan Penal Code s. 323: diyat is the value of 30,630 g of silver, notified yearly by the Finance Division.
	var DIYAT_SILVER_G = 30630;
	function diyatValue(silverPerGram) { return DIYAT_SILVER_G * num(silverPerGram); }
	// Amounts notified by the Finance Division for each fiscal year (1 July to 30 June), newest first.
	var DIYAT_NOTIFIED = [
		{ fy: '2026-27', pkr: 19352390, src: 'Dawn, 29 July 2026' },
		{ fy: '2025-26', pkr: 9828670, src: 'Dawn, 29 July 2026' },
		{ fy: '2024-25', pkr: 8103955, src: 'Finance Division notification, 2 October 2024' },
		{ fy: '2023-24', pkr: 6757902, src: 'Finance Division circular, 4 September 2023' },
	];

	/* ---------- Roman Urdu / English free-text parser ---------- */

	// Urdu-script words are kept too, so "۳ تولہ سونا" reads like "3 tola sona" (FIX-217).
	var MULT = [
		[/^(crore|karor|karore|cr|کروڑ)$/, 1e7],
		[/^(lakh|lac|lakhs|lacs|laakh|lakh?h|لاکھ)$/, 1e5],
		[/^(million|mn|m)$/, 1e6],
		[/^(hazar|hazaar|hazār|thousand|k|ہزار)$/, 1e3],
	];
	var UNIT = [
		[/^(tola|tole|tolay|tolas|tolah|تولہ|تولے|تولا)$/, 'tola'],
		[/^(gram|grams|gm|gms|g|gr|grm|گرام)$/, 'gram'],
		[/^(oz|ounce|ounces)$/, 'oz'],
		[/^(karat|karats|carat|carats|karaat|kerat|kt|ct|قیراط|کیرٹ)$/, 'karat'],
	];
	var KEYWORDS = [
		[/^(sona|sonay|sone|sonaa|gold|zevar|zewar|jewellery|jewelry|zaiwar|سونا|سونے|زیور|زیورات)$/, 'gold'],
		[/^(chandi|chaandi|silver|چاندی)$/, 'silver'],
		[/^(bank|account|savings|saving|بینک|اکاؤنٹ)$/, 'bank'],
		[/^(cash|naqd|naqdi|نقد|نقدی|کیش)$/, 'cash'],
		// Money the visitor owes: "owe 50k", "1 lakh dena hai" (FIX-217). Money owed to them is "lena" below.
		[/^(qarz|qarza|karz|udhar|udhaar|loan|loans|debt|debts|bill|bills|owe|owes|owed|owing|dena|deni|dene|payable|قرض|قرضہ|ادھار)$/, 'debts'],
		[/^(business|karobar|kaarobar|dukan|stock|maal|inventory|کاروبار|دکان)$/, 'stock'],
		[/^(committee|commitee|bc|bisi|kameti|کمیٹی)$/, 'committee'],
		[/^(shares|share|stocks|mutual)$/, 'shares'],
		[/^(crypto|bitcoin|btc)$/, 'crypto'],
		[/^(plot|plaat|property|zameen|پلاٹ)$/, 'plot'],
		[/^(lena|lenay|receivable|receivables|wapsi)$/, 'receivables'],
		[/^(prize|bond|bonds)$/, 'prizeBonds'],
		[/^(nsc|behbood|certificate|certificates|dsc|sarmaya)$/, 'savingsCerts'],
	];
	// A home or a car for own use carries no zakat: its price must not become cash ("ghar 1 crore"). "ghar mein 1 lakh" is money kept at home.
	var OWN_USE = /^(ghar|makan|makaan|house|home|car|gari|gaari|gaadi|bike|motorcycle|گھر|مکان|گاڑی|کار|موٹرسائیکل)$/;
	var AT_HOME = /^(mein|main|me|mai|par|pe|pay|میں|پر|پہ)$/;
	var OF_WORD = /^(ka|ki|ke|کا|کی|کے)$/;
	var AT = /^(at|in)$/;
	var NOT_WORD = /^(nahi|nahin|nhi|nahee|not|نہیں)$/;
	var MINUS_WORD = /^(minus|manfi|منفی)$/;
	// Money in another currency is not converted: it is reported unless it is the currency of the page.
	var FOREIGN = [
		[/^(dollar|dollars|usd|ڈالر)$/, ['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'BND']],
		[/^(pound|pounds|gbp|sterling|پاؤنڈ)$/, ['GBP', 'EGP', 'SDG', 'LBP']],
		[/^(euro|euros|eur|یورو)$/, ['EUR']],
		[/^(riyal|riyals|rial|rials|sar|qar|ریال)$/, ['SAR', 'QAR', 'OMR', 'YER', 'IRR']],
		[/^(dirham|dirhams|dhs|aed|درہم)$/, ['AED', 'MAD']],
	];
	// Words that only name the currency: they mean cash unless another kind (bank, qarz...) is named.
	var CURRENCY_WORD = /^(paise|paisay|paisa|rupay|rupaye|rupees|rupee|rupaiya|rs|pkr|inr|روپے|روپیہ)$/;
	// Spoken fractions: dedh 1.5, dhai/arhai 2.5; sawa X = X + 0.25, sadhe X = X + 0.5, paune X = X - 0.25.
	var FRACTION = [[/^(dedh|derh|dehd)$/, 1.5], [/^(dhai|dhaai|arhai|adhai|arhaai)$/, 2.5]];
	var FRACTION_ADD = [[/^(sawa|sava)$/, 0.25], [/^(sadhe|saadhe|sarhe|saarhe|sade)$/, 0.5], [/^(paune|pone)$/, -0.25]];

	function match(table, word) {
		for (var i = 0; i < table.length; i++) if (table[i][0].test(word)) return table[i][1];
		return null;
	}

	function isNum(w) { return /^\d+(\.\d+)?$/.test(w); }

	/** Turn spoken fractions into plain numbers: "dedh lakh" -> "1.5 lakh", "sawa 2 tola" -> "2.25 tola". */
	function spokenNumbers(words) {
		var out = [];
		for (var i = 0; i < words.length; i++) {
			var w = words[i];
			var f = match(FRACTION, w);
			if (f !== null) { out.push(String(f)); continue; }
			var add = match(FRACTION_ADD, w);
			if (add !== null) {
				var next = words[i + 1] || '';
				if (isNum(next)) { out.push(String(parseFloat(next) + add)); i++; continue; }
				// "sawa lakh" = 1.25 lakh, "sadhe hazar" = 1.5 thousand
				if (match(MULT, next)) { out.push(String(1 + add)); continue; }
			}
			out.push(w);
		}
		return out;
	}

	function addMetal(out, kind, item) {
		var prev = out[kind];
		if (!prev) {
			out[kind] = { weight: item.amount, unit: item.unit || 'tola' };
			if (item.karat) out[kind].karat = item.karat;
			return;
		}
		var u = item.unit || 'tola';
		if (prev.unit === u) prev.weight = Math.round((prev.weight + item.amount) * 1e6) / 1e6;
		else {
			prev.weight = Math.round((toGrams(prev.weight, prev.unit) + toGrams(item.amount, u)) * 1000) / 1000;
			prev.unit = 'gram';
		}
		if (!prev.karat && item.karat) prev.karat = item.karat;
	}

	var WEIGHT_UNIT = { tola: 1, gram: 1, oz: 1 };

	/**
	 * "mere paas 3 tola sona, 5 lakh cash aur 2 lakh qarz hai"
	 * -> { values: { gold: {weight:3, unit:'tola'}, cash: 500000, debts: 200000 }, guessedCash: [], unplaced: [] }
	 * guessedCash: amounts with no kind word, taken as cash ("aur 50 hazar").
	 * unplaced: amounts that could not be given a kind ({ amount, unit }), so the page can say so (FIX-217).
	 * With why: 'own' (home or car), 'no' (written with a minus or "nahi"), 'fx' (another currency than the given one).
	 */
	function parseTextDetail(text, currency) {
		var out = {}, guessed = [], unplaced = [];
		if (!text) return { values: out, guessedCash: guessed, unplaced: unplaced };
		var parts = westernDigits(text).toLowerCase()
			.replace(/(\d),(\d)/g, '$1$2')
			.replace(/(^|[^\w.])(\d+(?:\.\d+)?)e\+?(\d{1,2})(?![\w.])/g, function (m, a, n, x) { return a + String(Math.round(parseFloat(n) * Math.pow(10, Math.min(15, x)))); })
			// "-500000" (a minus touching its number) is not a plain amount; "- 5 lakh" with a space is a list dash.
			.replace(/(^|[\s,;+(])[-−](?=(?:rs\.?\s*)?\d)/g, '$1 minus ')
			.replace(/\$\s*(\d+(?:\.\d+)?)/g, '$1 dollars ').replace(/£\s*(\d+(?:\.\d+)?)/g, '$1 pounds ').replace(/€\s*(\d+(?:\.\d+)?)/g, '$1 euros ')
			.replace(/\b(?:rs|pkr|inr)\.?\s*(?=\d)/g, '')
			.replace(/(\d)([a-z])/g, '$1 $2')
			.split(/\s*(?:,|;|\+|\band\b|\baur\b|\bor\b|\bphir\b|\.\s|،|۔|\sاور\s)\s*/);
		function item(kind) { return { amount: null, unit: null, karat: null, kind: kind, weak: false, lastMul: 0, why: '' }; }
		var items = [];
		for (var p = 0; p < parts.length; p++) {
			var words = spokenNumbers(parts[p].split(/[^a-z0-9.؀-ۿ]+/).filter(Boolean));
			var cur = item(null), sign = false;
			items.push(cur);
			for (var i = 0; i < words.length; i++) {
				var w = words[i];
				if (isNum(w)) {
					var n = parseFloat(w);
					var next = words[i + 1] || '';
					var mul = match(MULT, next);
					var u = match(UNIT, next);
					// "22k" after a weight is the karat, unless a money word follows ("3 tola sona 20k cash").
					var w2 = words[i + 2] || '';
					var after = match(KEYWORDS, w2);
					var noMoney = (!after || after === 'gold') && !CURRENCY_WORD.test(w2);
					var kAsKarat = next === 'k' && n <= 24 && noMoney && (
						(cur.amount !== null && (!cur.kind || cur.kind === 'gold')) ||
						// "gold 22k 5 tola", "22k gold 5 tola", "22k 5 tola sona": no weight yet, but the karat range and
						// the words around it say karat, not thousand (FIX-216).
						(cur.amount === null && n >= 9 && (cur.kind === 'gold' || after === 'gold' || (isNum(w2) && WEIGHT_UNIT[match(UNIT, words[i + 3] || '')]))));
					if (u === 'karat' || kAsKarat) {
						// "5 lakh cash 22 karat sona 5 tola": the karat belongs to the gold that follows, not to the finished cash.
						if (cur.amount !== null && !cur.unit && cur.kind !== 'gold') { cur = item(null); items.push(cur); }
						cur.karat = n; i++; continue;
					}
					// "5 lakh 50 hazar": a smaller amount right after a multiplied one is added to it.
					if (cur.amount !== null && !cur.kind && !cur.weak && cur.lastMul && !u && (mul ? mul < cur.lastMul : n < cur.lastMul)) {
						cur.amount += mul ? n * mul : n;
						cur.lastMul = mul || 0;
						if (mul) i++;
						continue;
					}
					// A new amount after a complete item starts the next item ("3 tola sona 5 lakh cash").
					if (cur.amount !== null && (cur.kind || cur.weak)) {
						cur = item(null);
						items.push(cur);
					}
					// "3 tola 5 gram": two weights of the same thing are added.
					if (cur.amount !== null && cur.unit && WEIGHT_UNIT[u]) {
						cur.amount = Math.round((toGrams(cur.amount, cur.unit) + toGrams(n, u)) * 1000) / 1000;
						cur.unit = 'gram';
						i++;
						continue;
					}
					// Two bare amounts in a row ("50000 20000"): the first one has no kind, keep it as its own item.
					if (cur.amount !== null) {
						cur = item(null);
						items.push(cur);
					}
					if (mul) { n *= mul; i++; cur.lastMul = mul; }
					else if (u) { cur.unit = u; i++; }
					cur.amount = n;
					if (sign) { cur.why = 'no'; sign = false; }
					continue;
				}
				if (MINUS_WORD.test(w)) { sign = true; if (cur.amount !== null) { cur = item(null); items.push(cur); } continue; }
				if (NOT_WORD.test(w)) {
					// "10 lakh cash nahi hai" takes the amount out; "qarz nahi 5 lakh cash" only drops the word before it.
					if (cur.amount !== null) { cur.why = 'no'; cur.neg = true; } else if (w === 'not') cur.why = 'no'; else cur.kind = null;
					continue;
				}
				var fx = match(FOREIGN, w);
				if (fx) { cur.weak = true; if (fx.indexOf(currency) < 0) cur.why = cur.why || 'fx'; continue; }
				if (CURRENCY_WORD.test(w)) { cur.weak = true; continue; }
				var own = OWN_USE.test(w) && !AT_HOME.test(words[i + 1] || '') && !AT.test(words[i - 1] || '');
				var k = own ? 'own' : match(KEYWORDS, w);
				if (!k) continue;
				if (own && cur.kind && cur.amount === null) continue; // "loan for car 5 lakh"
				// "house loan", "ghar ka qarz", "car savings": the word after says what the amount is.
				var prev = words[i - 1] || '', ofOwn = OWN_USE.test(prev) || (OF_WORD.test(prev) && OWN_USE.test(words[i - 2] || ''));
				if (!cur.kind || (cur.kind === 'own' && (cur.amount === null || ofOwn))) cur.kind = k;
				else if (cur.amount !== null && k !== cur.kind) {
					// "sona 3 tola cash 5 lakh": a new kind after a complete item starts the next item.
					cur = item(k);
					items.push(cur);
				}
			}
		}
		for (var j = 0; j < items.length; j++) {
			var it = items[j];
			if (it.amount === null) continue;
			var kind = it.kind || (it.weak ? 'cash' : null);
			if (it.kind === 'own') it.why = it.why || 'own';
			// "minus 2 lakh qarz" is still a debt of 2 lakh.
			if (it.why && !(it.why === 'no' && it.kind === 'debts' && !it.neg)) { unplaced.push({ amount: it.amount, unit: it.unit, why: it.why }); continue; }
			// An amount with no kind word: money is taken as cash; a weight with no metal, or a small bare number, is reported.
			if (!kind) {
				if (!it.unit && (it.lastMul || it.amount >= 100)) { kind = 'cash'; guessed.push(it.amount); }
				else { unplaced.push({ amount: it.amount, unit: it.unit }); continue; }
			}
			if (kind === 'gold' || kind === 'silver') {
				// A money amount next to "gold" ("2 lakh ka sona") is not a weight we can use.
				if (!it.unit && it.lastMul) { unplaced.push({ amount: it.amount, unit: null }); continue; }
				addMetal(out, kind, it);
			}
			else out[kind] = (out[kind] || 0) + it.amount;
		}
		return { values: out, guessedCash: guessed, unplaced: unplaced };
	}

	/** Just the values of parseTextDetail. */
	function parseText(text) { return parseTextDetail(text).values; }

	/* ---------- Country defaults ---------- */

	// country: [currency, unit, madhab]
	var COUNTRIES = {
		PK: ['PKR', 'tola', 'hanafi'], IN: ['INR', 'gram', 'hanafi'], BD: ['BDT', 'gram', 'hanafi'],
		AF: ['AFN', 'gram', 'hanafi'], TR: ['TRY', 'gram', 'hanafi'], UZ: ['UZS', 'gram', 'hanafi'],
		ID: ['IDR', 'gram', 'shafii'], MY: ['MYR', 'gram', 'shafii'], BN: ['BND', 'gram', 'shafii'],
		SG: ['SGD', 'gram', 'shafii'], EG: ['EGP', 'gram', 'shafii'], SO: ['SOS', 'gram', 'shafii'],
		YE: ['YER', 'gram', 'shafii'], LK: ['LKR', 'gram', 'shafii'],
		MA: ['MAD', 'gram', 'maliki'], DZ: ['DZD', 'gram', 'maliki'], TN: ['TND', 'gram', 'maliki'],
		LY: ['LYD', 'gram', 'maliki'], NG: ['NGN', 'gram', 'maliki'], SN: ['XOF', 'gram', 'maliki'],
		ML: ['XOF', 'gram', 'maliki'], MR: ['MRU', 'gram', 'maliki'], SD: ['SDG', 'gram', 'maliki'],
		SA: ['SAR', 'gram', 'hanbali'], QA: ['QAR', 'gram', 'hanbali'], AE: ['AED', 'gram', 'maliki'],
		KW: ['KWD', 'gram', 'hanbali'], BH: ['BHD', 'gram', 'hanbali'], OM: ['OMR', 'gram', 'hanbali'],
		JO: ['JOD', 'gram', 'shafii'], IQ: ['IQD', 'gram', 'jafari'], IR: ['IRR', 'gram', 'jafari'],
		AZ: ['AZN', 'gram', 'jafari'], LB: ['LBP', 'gram', 'jafari'],
		GB: ['GBP', 'gram', 'hanafi'], US: ['USD', 'gram', 'hanafi'], CA: ['CAD', 'gram', 'hanafi'],
		AU: ['AUD', 'gram', 'hanafi'], NZ: ['NZD', 'gram', 'hanafi'], ZA: ['ZAR', 'gram', 'hanafi'],
		DE: ['EUR', 'gram', 'hanafi'], FR: ['EUR', 'gram', 'maliki'], NL: ['EUR', 'gram', 'hanafi'],
		BE: ['EUR', 'gram', 'maliki'], IT: ['EUR', 'gram', 'hanafi'], ES: ['EUR', 'gram', 'maliki'],
		IE: ['EUR', 'gram', 'hanafi'], SE: ['SEK', 'gram', 'hanafi'], NO: ['NOK', 'gram', 'hanafi'],
		DK: ['DKK', 'gram', 'hanafi'], CH: ['CHF', 'gram', 'hanafi'], KE: ['KES', 'gram', 'shafii'],
		TZ: ['TZS', 'gram', 'shafii'], NP: ['NPR', 'gram', 'hanafi'], MV: ['MVR', 'gram', 'shafii'],
	};

	/* ---------- iddat ---------- */
	var DAY_MS = 864e5;
	function addDays(iso, n) { return new Date(Date.parse(iso + 'T00:00:00Z') + Math.round(n) * DAY_MS).toISOString().slice(0, 10); }
	function daysBetween(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY_MS); }

	/** Hijri day, month and year of an ISO date (Umm al-Qura), or null where the runtime has no Islamic calendar. */
	var hijriFmt = null;
	function hijriParts(iso) {
		try {
			var o = {};
			hijriFmt = hijriFmt || new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });
			hijriFmt.formatToParts(new Date(iso + 'T00:00:00Z')).forEach(function (p) { o[p.type] = parseInt(p.value, 10); });
			return o.day && o.month && o.year ? { day: o.day, month: o.month, year: o.year } : null;
		} catch (e) { return null; }
	}

	/** The first day of the Hijri month n months after the month that starts on iso (iso must be the 1st). */
	function addLunarMonths(iso, n) {
		var h = hijriParts(iso);
		if (!h) return null;
		var target = (h.year * 12 + h.month - 1) + n;
		for (var d = Math.round(n * 29.5) - 3; d <= Math.round(n * 29.5) + 3; d++) {
			var c = addDays(iso, d), x = hijriParts(c);
			if (x && x.day === 1 && x.year * 12 + x.month - 1 === target) return c;
		}
		return null;
	}

	/**
	 * Months counted by the moon when the period starts on the 1st of a Hijri month; otherwise each
	 * month is 30 days (Abu Hanifa: 130 days for a widow, 90 for a divorcee counting by months).
	 */
	function monthsFrom(iso, months, plusDays) {
		var h = hijriParts(iso);
		if (h && h.day === 1) {
			var m = addLunarMonths(iso, months);
			if (m) return { end: addDays(m, plusDays), basis: 'moon' };
		}
		return { end: addDays(iso, months * 30 + plusDays), basis: 'days' };
	}

	// quru' read as complete periods (haiz) or as purity between periods (tuhr). Ahl-e-Hadith scholars in the
	// subcontinent mostly follow the haiz reading (Ibn al-Qayyim, Zad al-Ma'ad).
	var IDDAT_QURU = { hanafi: 'haiz', hanbali: 'haiz', ahlehadith: 'haiz', shafii: 'tuhr', maliki: 'tuhr', jafari: 'tuhr' };

	/**
	 * End of iddat. input: {
	 *   madhab, kind: 'death'|'talaq'|'khula', start: ISO date of death, talaq or khula,
	 *   pregnant, consummated (divorce only), periods: 'regular'|'none'|'menopause' (divorce only),
	 *   notice: ISO date the Union Council chairman received the notice (Pakistan, optional),
	 *   lastPeriod: ISO start of the last period on or before start, cycle: days from one period to the next, length: days of bleeding
	 * }
	 * Returns { none, conflict, byBirth, end, basis, days, notes, law } (end and law are ISO dates or null).
	 */
	function iddat(input) {
		var i = input || {}, mz = IDDAT_QURU[i.madhab] ? i.madhab : 'hanafi', notes = [];
		var out = { madhab: mz, none: false, byBirth: false, end: null, basis: '', days: 0, notes: notes, law: null };
		if (!i.start || isNaN(Date.parse(i.start + 'T00:00:00Z'))) return out;
		function finish(r) {
			out.end = r.end;
			out.basis = r.basis;
			out.days = daysBetween(i.start, r.end);
			return out;
		}
		if (i.kind === 'death') {
			notes.push(mz === 'jafari' ? 'death_jafari' : 'death_any');
			if (mz === 'jafari') notes.push('jafari_news');
			if (i.pregnant) {
				if (mz === 'jafari') {
					// Sistani: the later of the birth and four months and ten days.
					notes.push('jafari_later');
					out.byBirth = true;
					return finish(monthsFrom(i.start, 4, 10));
				}
				out.byBirth = true;
				return out;
			}
			return finish(monthsFrom(i.start, 4, 10));
		}
		// Talaq and khula. Pakistan: a talaq takes effect 90 days after notice to the Union Council chairman
		// (MFLO 1961 s. 7(3)); for a pregnant wife, at the later of those 90 days and the birth (s. 7(5)).
		// The law date needs the day the chairman received the notice; without it no date is given.
		if (i.notice && !isNaN(Date.parse(i.notice + 'T00:00:00Z'))) {
			if (i.notice >= i.start) out.law = addDays(i.notice, 90); else notes.push('notice_early');
		}
		// Pregnant and "not consummated" contradict each other: ask, do not answer "no iddat".
		if (i.pregnant && !i.consummated) { out.conflict = true; return out; }
		if (!i.consummated) {
			out.none = true;
			notes.push(mz === 'hanafi' || mz === 'hanbali' ? 'khalwa' : 'unconsummated');
			return out;
		}
		if (i.pregnant) { out.byBirth = true; return out; }
		var oneCycle = i.kind === 'khula' && mz === 'ahlehadith';
		if (oneCycle) notes.push('khula_one');
		if (i.kind === 'khula' && mz === 'hanbali') notes.push('khula_hanbali');
		if (i.periods === 'menopause' || i.periods === 'none') {
			if (mz === 'jafari' && i.periods === 'menopause') { out.none = true; notes.push('jafari_menopause'); return out; }
			return finish(monthsFrom(i.start, oneCycle ? 1 : 3, 0));
		}
		var cyc = Math.max(15, Math.min(90, Math.round(num(i.cycle)) || 28));
		var len = Math.max(1, Math.min(15, Math.round(num(i.length)) || 6));
		var last = i.lastPeriod && !isNaN(Date.parse(i.lastPeriod + 'T00:00:00Z')) && i.lastPeriod <= i.start ? i.lastPeriod : null;
		if (!last) { out.needPeriod = true; return out; }
		// Period starts S(k) = last + k * cycle; k is the last period that began on or before the divorce.
		var k = Math.floor(daysBetween(last, i.start) / cyc);
		if (daysBetween(last, i.start) - k * cyc < len) notes.push('in_period');
		notes.push('estimate');
		var n = oneCycle ? 1 : 3;
		var nth = addDays(last, (k + n) * cyc);
		// haiz: ends when the nth complete period after the divorce is over; tuhr: when the nth period begins.
		return finish(IDDAT_QURU[mz] === 'haiz' || oneCycle ? { end: addDays(nth, len), basis: 'haiz' } : { end: nth, basis: 'tuhr' });
	}

	/* ---------- qurbani ---------- */
	/**
	 * Is qurbani wajib (Hanafi)? Same nisab as zakat, but with no waiting year, and things owned beyond
	 * basic needs count even if they are not zakatable (Bada'i al-Sana'i; Darul Uloom Deoband and Banuri Town fatwas).
	 * input: { money, goldWorn, goldKept, silverWorn, silverKept, liabilities } as calculate(); put spare things in money.other.
	 */
	function qurbani(input, prices) {
		var r = calculate('hanafi', input || {}, prices);
		return { wajib: r.due, wealth: r.zakatable, nisab: r.nisab, nisabBasis: r.nisabBasis };
	}

	function countryDefaults(cc) {
		var c = COUNTRIES[String(cc || '').toUpperCase()];
		return c ? { currency: c[0], unit: c[1], madhab: c[2] } : { currency: 'USD', unit: 'gram', madhab: 'hanafi' };
	}

	return {
		GRAMS_PER_TOLA: GRAMS_PER_TOLA, GRAMS_PER_OZ: GRAMS_PER_OZ,
		GOLD_NISAB_G: GOLD_NISAB_G, SILVER_NISAB_G: SILVER_NISAB_G, RATE: RATE,
		MADHABS: MADHABS, MADHAB_ORDER: MADHAB_ORDER, COUNTRIES: COUNTRIES,
		toGrams: toGrams, perGram: perGram, karatFactor: karatFactor, finenessFactor: finenessFactor, parseAmount: parseAmount, nisabValues: nisabValues,
		calculate: calculate, compare: compare, family: family, fitrana: fitrana, fidya: fidya, kaffara: kaffara, khums: khums,
		DIRHAM_G: DIRHAM_G, MEHR: MEHR, mehrGrams: mehrGrams, mehrCheck: mehrCheck, DIYAT_SILVER_G: DIYAT_SILVER_G, DIYAT_NOTIFIED: DIYAT_NOTIFIED, diyatValue: diyatValue,
		hawlDates: hawlDates, hawlYearsBetween: hawlYearsBetween, missedZakat: missedZakat, historicalNisab: historicalNisab, NISAB_HISTORY: NISAB_HISTORY, ushr: ushr, livestock: livestock, WASQ5_KG: WASQ5_KG, SISTANI_CROP_KG: SISTANI_CROP_KG,
		iddat: iddat, hijriParts: hijriParts, addDays: addDays, qurbani: qurbani,
		parseText: parseText, parseTextDetail: parseTextDetail, countryDefaults: countryDefaults,
	};
});
