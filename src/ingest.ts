import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { db } from "./db/index.ts";
import { kanji, scrape_meta, words } from "./db/schema.ts";
import { parseKanjiPage } from "./parser/kanji.ts";
import { resultCount } from "./parser/pagination.ts";
import { parseWordsPage } from "./parser/words.ts";

const DATA_DIR = "./data/html/jisho";

type SetStats = {
	reportedCount: number | null;
	ingestedCount: number;
	lastPage: number;
};

// Parse filename → { level, type, page } or null
function parseFilename(
	filename: string,
): { level: string; type: "kanji" | "words"; page: number } | null {
	const match = filename.match(
		/^#jlpt-([a-z0-9]+)\s+#(kanji|words)\s+-\s+page\s+(\d+)/i,
	);
	if (!match) return null;
	return {
		level: match[1] ?? "",
		type: (match[2] ?? "kanji") as "kanji" | "words",
		page: parseInt(match[3] ?? "", 10),
	};
}

async function upsertKanji(rows: ReturnType<typeof parseKanjiPage>) {
	if (!rows.length) return;
	for (const row of rows) {
		await db
			.insert(kanji)
			.values(row)
			.onConflictDoUpdate({
				target: kanji.literal,
				set: {
					strokes: row.strokes,
					jlpt: row.jlpt,
					grade: row.grade,
					is_jouyou: row.is_jouyou,
					meanings: sql`excluded.meanings`,
					kun_readings: sql`excluded.kun_readings`,
					on_readings: sql`excluded.on_readings`,
					nanori: sql`excluded.nanori`,
					details_url: row.details_url,
					source_page: row.source_page,
					info_raw: row.info_raw,
				},
			});
	}
}

async function upsertWords(rows: ReturnType<typeof parseWordsPage>) {
	if (!rows.length) return;
	for (const row of rows) {
		if (row.jmdict_id != null) {
			// Upsert on jmdict_id (stable key)
			await db
				.insert(words)
				.values(row)
				.onConflictDoUpdate({
					target: words.jmdict_id,
					set: {
						slug: row.slug,
						reading: row.reading,
						is_common: row.is_common,
						jlpt: row.jlpt,
						wanikani_levels: sql`excluded.wanikani_levels`,
						primary_meaning: row.primary_meaning,
						senses: sql`excluded.senses`,
						other_forms: sql`excluded.other_forms`,
						notes: row.notes,
						audio: sql`excluded.audio`,
						furigana: sql`excluded.furigana`,
						details_url: row.details_url,
						source_page: row.source_page,
					},
				});
		} else {
			// Fall back: insert, ignore duplicates on (slug, reading) via IGNORE
			// We use a soft check: if a word with same slug+reading exists, skip.
			const existing = await db.query.words.findFirst({
				where: (w, { eq, and, isNull }) =>
					row.reading != null
						? and(eq(w.slug, row.slug), eq(w.reading, row.reading))
						: and(eq(w.slug, row.slug), isNull(w.reading)),
			});
			if (!existing) {
				await db.insert(words).values(row);
			}
		}
	}
}

async function updateMeta(set: string, stats: SetStats) {
	await db
		.insert(scrape_meta)
		.values({
			set,
			reported_count: stats.reportedCount,
			ingested_count: stats.ingestedCount,
			last_page: stats.lastPage,
			scraped_at: new Date().toISOString(),
		})
		.onConflictDoUpdate({
			target: scrape_meta.set,
			set: {
				reported_count: stats.reportedCount,
				ingested_count: stats.ingestedCount,
				last_page: stats.lastPage,
				scraped_at: new Date().toISOString(),
			},
		});
}

export async function ingestAll({
	level,
	type,
	verbose = true,
}: {
	level?: string;
	type?: "kanji" | "words";
	verbose?: boolean;
} = {}) {
	mkdirSync(DATA_DIR, { recursive: true });
	const files = readdirSync(DATA_DIR).filter((f) => f.endsWith(".html"));

	// Group by set (level+type)
	type PageFile = { page: number; filepath: string };
	const sets = new Map<
		string,
		{ type: "kanji" | "words"; level: string; pages: PageFile[] }
	>();

	for (const filename of files) {
		const parsed = parseFilename(filename);
		if (!parsed) {
			console.warn(`[ingest] skipping unrecognized file: ${filename}`);
			continue;
		}
		if (level && parsed.level !== level) continue;
		if (type && parsed.type !== type) continue;

		const key = `${parsed.level}-${parsed.type}`;
		if (!sets.has(key))
			sets.set(key, { type: parsed.type, level: parsed.level, pages: [] });
		sets
			.get(key)
			?.pages.push({ page: parsed.page, filepath: join(DATA_DIR, filename) });
	}

	for (const [setKey, setInfo] of sets) {
		setInfo.pages.sort((a, b) => a.page - b.page);
		if (verbose)
			console.log(
				`[ingest] processing set "${setKey}" (${setInfo.pages.length} pages)`,
			);

		let ingestedCount = 0;
		let reportedCount: number | null = null;
		let lastPage = 0;

		for (const { page, filepath } of setInfo.pages) {
			const html = await Bun.file(filepath).text();

			// Grab reported count from first page only
			if (page === 1 || reportedCount === null) {
				const rc = resultCount(html);
				if (rc !== null) reportedCount = rc;
			}

			let rows: number;
			if (setInfo.type === "kanji") {
				const parsed = parseKanjiPage(html, page, setInfo.level);
				await upsertKanji(parsed);
				rows = parsed.length;
			} else {
				const parsed = parseWordsPage(html, page, setInfo.level);
				await upsertWords(parsed);
				rows = parsed.length;
			}

			ingestedCount += rows;
			lastPage = Math.max(lastPage, page);

			if (verbose)
				console.log(`[ingest] page ${page}: ${rows} ${setInfo.type}`);
		}

		await updateMeta(setKey, { reportedCount, ingestedCount, lastPage });

		// Sanity check
		if (reportedCount !== null && ingestedCount !== reportedCount) {
			console.warn(
				`[ingest] SANITY MISMATCH for "${setKey}": reported=${reportedCount} ingested=${ingestedCount}` +
					` (expected if not all pages are downloaded yet)`,
			);
		} else if (reportedCount !== null) {
			console.log(
				`[ingest] ✓ "${setKey}" ingested=${ingestedCount} == reported=${reportedCount}`,
			);
		}
	}
}
