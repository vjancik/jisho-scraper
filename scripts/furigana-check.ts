// Verifies that every word's furigana array fully covers its slug.
//
// ## Furigana storage format
//
// `furigana` is a string[] with one entry per Unicode codepoint in `slug`.
// Each entry is the kana reading for that position, or "" if no reading is needed.
//
// ## Known furigana formats (as served by jisho.org)
//
// ### 1. Per-character spans (most words)
//
//   Slug:     学 校
//   Furigana: ["がっ", "こう"]
//
//   The .furigana div contains one <span class="kanji-N-up kanji"> per slug
//   character (including kana), in order. Kana positions get empty spans.
//   The "N" in kanji-N-up is a CSS display-width hint for centering — it does
//   NOT indicate how many characters the span covers. Always zip 1:1.
//
//   Mixed kanji+kana example (女の子):
//   Slug:     女  の  子
//   Spans:    おんな  ""  こ   (the の gets an explicit empty span)
//   Furigana: ["おんな", "", "こ"]
//
// ### 2. Whole-word single-span / ateji (irregular multi-kanji readings)
//
//   Some words have a single span covering the whole slug — jisho cannot split
//   the reading per character because the reading is phonetically inseparable.
//   Examples: 今日=きょう, 煙草=タバコ, 果物=くだもの, 八百屋=やおや
//
//   Slug:     今  日
//   Spans:    きょう  ""
//   Furigana: ["きょう", ""]
//
//   The joined non-empty entries equal the `reading` column.
//
// ### 3. Partial single-span (some kanji in slug share a reading block)
//
//   Slug:     明  後  日
//   Spans:    あ  さって  ""
//   Furigana: ["あ", "さって", ""]
//
//   後日 is an inseparable sub-block within the word. The trailing "" for 日
//   is covered by the さって span on 後.
//
// ### 4. Ruby format (furigana-justify class)
//
//   A <ruby> element wraps the entire slug with <rb>slug</rb><rt>reading</rt>.
//   Treated identically to case 2: reading on position 0, "" for the rest.
//   Examples: 時計=とけい, 背広=せびろ, 可愛い=かわいい
//
//   Furigana: ["とけい", ""]
//
// ### 5. Words with fullwidth digits (date/counter words)
//
//   Slugs like １日, ２０日, ２０歳 have the reading on position 0 (the digit),
//   with "" on the trailing kanji — because the whole word is an irregular reading.
//   Examples: １日=ついたち, ２０日=はつか, ２０歳=はたち
//
//   Furigana: ["ついたち", ""]   (for １日)
//
// ## Validation logic
//
// A word PASSES if ANY of:
//   a) No kanji in slug → furigana null or all-empty is fine
//   b) furigana[i] is non-empty for every kanji position i (normal per-char coverage)
//   c) The map has at least one non-empty entry AND joined map readings equal the
//      `reading` column (whole-word block — cases 2, 4, 5)
//
// If readings differ or some kanji has "" with no preceding block, it's a [GAP].
// [LENGTH] fires when the array length doesn't match the slug codepoint count.
// [MISSING] fires when furigana is null but the slug contains kanji.
//
// When investigating new failures in larger word sets, check:
//   - Is there a new HTML format not covered above?
//   - Does the slug contain unusual codepoints outside the kanji ranges?
//   - Is `reading` null (some jisho entries lack audio/reading data)?

import { db } from "../src/db/index.ts";
import { words } from "../src/db/schema.ts";

function isKanji(ch: string): boolean {
	const cp = ch.codePointAt(0) ?? 0;
	return (
		(cp >= 0x4e00 && cp <= 0x9fff) ||
		(cp >= 0x3400 && cp <= 0x4dbf) ||
		(cp >= 0xf900 && cp <= 0xfaff)
	);
}

const allWords = await db.select().from(words);

let pass = 0;
let fail = 0;
const failures: string[] = [];

for (const word of allWords) {
	const chars = [...word.slug]; // Unicode-safe
	const hasKanji = chars.some(isKanji);

	if (!word.furigana) {
		if (hasKanji) {
			fail++;
			failures.push(
				`[MISSING] slug="${word.slug}" has kanji but furigana is null`,
			);
		} else {
			pass++;
		}
		continue;
	}

	const map = word.furigana;

	if (map.length !== chars.length) {
		fail++;
		failures.push(
			`[LENGTH]  slug="${word.slug}" (${chars.length} chars) furigana length=${map.length}`,
		);
		continue;
	}

	// Whole-word block check (cases 2, 3, 4, 5): if the joined non-empty entries
	// equal the reading column, every kanji is covered even if some entries are "".
	const mapReading = map.filter((r) => r).join("");
	if (mapReading) {
		if (!word.reading || mapReading === word.reading) {
			pass++;
			continue;
		}
	}

	// Strict per-character check: every kanji must have a direct non-empty entry
	let ok = true;
	for (let i = 0; i < chars.length; i++) {
		const ch = chars[i] ?? "";
		if (isKanji(ch) && (map[i] ?? "") === "") {
			failures.push(
				`[GAP]     slug="${word.slug}" char[${i}]="${ch}" has no reading (map="${mapReading}", reading="${word.reading ?? ""}")`,
			);
			ok = false;
		}
	}

	if (ok) {
		pass++;
	} else {
		fail++;
	}
}

for (const line of failures) {
	console.log(line);
}

console.log(
	`\nResult: ${pass} passed, ${fail} failed (${allWords.length} total)`,
);
if (fail > 0) process.exit(1);
