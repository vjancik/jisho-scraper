import { mkdirSync } from "node:fs";
import { eq, inArray } from "drizzle-orm";
import { db } from "./db/index.ts";
import { kanji, words } from "./db/schema.ts";

const EXPORT_DIR = "./data/export";

function isKanji(ch: string): boolean {
	const cp = ch.codePointAt(0) ?? 0;
	return (
		(cp >= 0x4e00 && cp <= 0x9fff) ||
		(cp >= 0x3400 && cp <= 0x4dbf) ||
		(cp >= 0xf900 && cp <= 0xfaff)
	);
}

// Substitute kanji not in allowedKanji with their furigana reading.
// Returns the original slug if furigana is null or all kanji are allowed.
// For whole-word blocks (ateji, ruby) where furigana[0] holds the full reading
// and the rest are "", we check if ANY kanji in the slug is above level —
// if so, the entire slug is replaced by the whole-word reading.
function substituteAboveLevelKanji(
	slug: string,
	furigana: string[] | null,
	allowedKanji: Set<string>,
): string {
	if (!furigana) return slug;

	const chars = [...slug];
	const hasAboveLevel = chars.some(
		(ch) => isKanji(ch) && !allowedKanji.has(ch),
	);
	if (!hasAboveLevel) return slug;

	// Whole-word block: furigana[0] non-empty, rest all "". Replace entire slug.
	const isWholeWordBlock =
		(furigana[0] ?? "") !== "" && furigana.slice(1).every((r) => r === "");
	if (isWholeWordBlock) return furigana[0] ?? slug;

	// Per-character substitution
	return chars
		.map((ch, i) => {
			if (isKanji(ch) && !allowedKanji.has(ch)) {
				return furigana[i] || ch; // fall back to original if no reading
			}
			return ch;
		})
		.join("");
}

export async function exportMarkdown(level?: string) {
	mkdirSync(EXPORT_DIR, { recursive: true });

	const levels = level ? [level] : ["n5", "n4", "n3", "n2", "n1"];

	const filename = level
		? `jlpt-level-${level}-kanji-and-words.md`
		: "all-levels-kanji-and-words.md";
	const outPath = `${EXPORT_DIR}/${filename}`;

	// All JLPT levels ordered easiest → hardest; "at or below" means N5 up to current
	const ALL_LEVELS = ["n5", "n4", "n3", "n2", "n1"];

	const sections: string[] = [];

	for (const lvl of levels) {
		const lvlIndex = ALL_LEVELS.indexOf(lvl);
		const atOrBelow = ALL_LEVELS.slice(0, lvlIndex + 1);

		const kanjiRows = await db
			.select({ literal: kanji.literal })
			.from(kanji)
			.where(eq(kanji.jlpt, lvl))
			.orderBy(kanji.literal);

		// allowedKanji includes all kanji at this level AND easier levels
		const allowedKanjiRows = await db
			.select({ literal: kanji.literal })
			.from(kanji)
			.where(inArray(kanji.jlpt, atOrBelow));

		const wordRows = await db
			.select({ slug: words.slug, furigana: words.furigana })
			.from(words)
			.where(eq(words.jlpt, lvl))
			.orderBy(words.slug);

		if (!kanjiRows.length && !wordRows.length) continue;

		const allowedKanji = new Set(allowedKanjiRows.map((r) => r.literal));
		const levelNum = lvl.toUpperCase();
		const kanjiList = kanjiRows.map((r) => r.literal).join(", ");

		const wordList = wordRows
			.map((r) => {
				const normalized = substituteAboveLevelKanji(
					r.slug,
					r.furigana,
					allowedKanji,
				);
				return normalized === r.slug ? r.slug : `${r.slug} (${normalized})`;
			})
			.join(", ");

		sections.push(
			`JLPT level ${levelNum}:\n\nKanji:\n${kanjiList || "(none)"}\n\nWords:\n${wordList || "(none)"}`,
		);
	}

	if (!sections.length) {
		console.warn("[export] no data found for the requested level(s)");
		return;
	}

	await Bun.write(outPath, `${sections.join("\n\n")}\n`);
	console.log(`[export] wrote ${outPath}`);
}
