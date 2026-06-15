import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { hasNextPage } from "./parser/pagination.ts";

const DATA_DIR = "./data/html/jisho";
const DELAY_MS = 1500;

function pageFilename(
	level: string,
	type: "kanji" | "words",
	page: number,
): string {
	return `#jlpt-${level} #${type} - page ${page} - Jisho.org.html`;
}

function searchUrl(
	level: string,
	type: "kanji" | "words",
	page: number,
): string {
	const keyword = encodeURIComponent(`#jlpt-${level} #${type}`);
	return `https://jisho.org/search/${keyword}?page=${page}`;
}

async function fetchPage(url: string): Promise<string> {
	const res = await fetch(url, {
		headers: {
			"User-Agent":
				"Mozilla/5.0 (compatible; jisho-scraper/1.0; +https://github.com/user/jisho-scraper)",
			Accept: "text/html,application/xhtml+xml",
			"Accept-Language": "en-US,en;q=0.9",
		},
	});
	if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
	return res.text();
}

async function sleep(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchSet(
	level: string,
	type: "kanji" | "words",
	{ verbose = true } = {},
) {
	mkdirSync(DATA_DIR, { recursive: true });

	let page = 1;
	let totalFetched = 0;
	let totalSkipped = 0;

	while (true) {
		const filename = pageFilename(level, type, page);
		const filepath = join(DATA_DIR, filename);

		if (existsSync(filepath)) {
			if (verbose) console.log(`[fetch] skip (exists): ${filename}`);
			// Still need to check whether there's a next page
			const html = await Bun.file(filepath).text();
			totalSkipped++;
			if (!hasNextPage(html)) break;
			page++;
			continue;
		}

		const url = searchUrl(level, type, page);
		if (verbose) console.log(`[fetch] GET ${url}`);

		let html: string;
		try {
			html = await fetchPage(url);
		} catch (err) {
			console.error(`[fetch] error on page ${page}: ${err}`);
			// Retry once after 5s
			await sleep(5000);
			html = await fetchPage(url);
		}

		await Bun.write(filepath, html);
		totalFetched++;

		if (verbose) console.log(`[fetch] saved: ${filename}`);

		const more = hasNextPage(html);
		if (!more) break;

		page++;
		await sleep(DELAY_MS);
	}

	const label = `n${level.replace("n", "")}-${type}`;
	console.log(
		`[fetch] done ${label}: fetched=${totalFetched} skipped=${totalSkipped} last_page=${page}`,
	);
}
