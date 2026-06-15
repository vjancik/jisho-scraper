import { parse } from "node-html-parser";
import type { KanjiInsert } from "../db/schema.ts";
import { warnUnknownInfoText, warnUnknownKanjiClasses } from "./known.ts";

export function parseKanjiPage(
	html: string,
	page: number,
	jlpt: string,
): KanjiInsert[] {
	const root = parse(html);
	const entries = root.querySelectorAll(".entry.kanji_light");
	const results: KanjiInsert[] = [];

	for (const entry of entries) {
		// Warn on any unexpected classes in this container
		for (const el of [entry, ...entry.querySelectorAll("*")]) {
			const cls = el.getAttribute("class") ?? "";
			if (cls) {
				const literal_preview =
					entry.querySelector(".character")?.text.trim() ?? "?";
				warnUnknownKanjiClasses(cls, literal_preview, page);
			}
		}

		const literal = entry.querySelector(".character")?.text.trim() ?? "";
		if (!literal) continue;

		// Strokes: ".strokes" inner text "4 strokes." → 4
		const strokesText = entry.querySelector(".strokes")?.text.trim() ?? "";
		const strokesMatch = strokesText.match(/^(\d+)/);
		const strokes = strokesMatch ? parseInt(strokesMatch[1] ?? "", 10) : null;

		// .info block: parse free text nodes (not spans) for grade / jouyou / JLPT
		const infoEl = entry.querySelector(".info");
		let grade: number | null = null;
		let is_jouyou = false;
		const info_raw_parts: string[] = [];

		if (infoEl) {
			// Walk child nodes — text nodes (nodeType 3) carry the interesting data.
			// Normalize to NFC because jisho.org serves NFD-encoded ō (o + combining macron).
			for (const node of infoEl.childNodes) {
				const text = node.text.trim().normalize("NFC");
				if (!text) continue;
				if ((node as { nodeType?: number }).nodeType === 3) {
					info_raw_parts.push(text);
					const gradeMatch = text.match(/taught in grade (\d+)/);
					if (gradeMatch) grade = parseInt(gradeMatch[1] ?? "", 10);
					if (/Jōyō kanji/.test(text)) is_jouyou = true;
					warnUnknownInfoText(text, literal, page);
				}
			}
		}

		// Meanings: spans inside .meanings.english.sense
		const meanings = entry
			.querySelectorAll(".meanings.english.sense > span")
			.map((el) => el.text.replace(/,\s*$/, "").trim())
			.filter(Boolean);

		// Kun readings
		const kun_readings = entry
			.querySelectorAll(".kun.readings a")
			.map((el) => el.text.trim())
			.filter(Boolean);

		// On readings
		const on_readings = entry
			.querySelectorAll(".on.readings a")
			.map((el) => el.text.trim())
			.filter(Boolean);

		// Nanori (defensive — not present in N5 but jisho does have it)
		const nanoriEl = entry.querySelector(".nanori.readings");
		const nanori = nanoriEl
			? nanoriEl
					.querySelectorAll("a")
					.map((el) => el.text.trim())
					.filter(Boolean)
			: null;

		const details_url =
			entry
				.querySelector(".light-details_link")
				?.getAttribute("href")
				?.replace(/^\/\//, "https://") ?? null;

		results.push({
			literal,
			strokes,
			jlpt,
			grade,
			is_jouyou,
			meanings,
			kun_readings,
			on_readings,
			nanori: nanori?.length ? nanori : null,
			details_url,
			source_page: page,
			info_raw: info_raw_parts.join(" ").trim() || null,
		});
	}

	return results;
}
