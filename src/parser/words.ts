import { parse } from "node-html-parser";
import type { AudioUrls, OtherForm, Sense, WordInsert } from "../db/schema.ts";
import {
	SPECIAL_MEANING_TAGS,
	warnUnknownSenseTag,
	warnUnknownWordClasses,
	warnUnknownWordTag,
} from "./known.ts";

export function parseWordsPage(
	html: string,
	page: number,
	jlpt: string,
): WordInsert[] {
	const root = parse(html);
	const entries = root.querySelectorAll(".concept_light.clearfix");
	const results: WordInsert[] = [];

	for (const entry of entries) {
		// Derive slug early so warnings are useful.
		// Some entries (e.g. ateji like Ｙシャツ) have two identical child spans in
		// .text — jisho's annotation artefact. Detect and deduplicate by using the
		// first child span when all element children have the same text.
		const textEl = entry.querySelector(".concept_light-representation .text");
		let slugRaw = textEl?.text ?? "";
		if (textEl) {
			const elChildren = textEl.childNodes.filter(
				(c) => (c as { nodeType?: number }).nodeType === 1,
			);
			if (
				elChildren.length > 1 &&
				elChildren.every(
					(c) =>
						(c as { text?: string }).text?.trim() ===
						(elChildren[0] as { text?: string }).text?.trim(),
				)
			) {
				slugRaw = (elChildren[0] as { text?: string }).text ?? slugRaw;
			}
		}
		const slug = slugRaw.trim();
		if (!slug) continue;

		// Warn on any unexpected classes in this container
		for (const el of [entry, ...entry.querySelectorAll("*")]) {
			const cls = el.getAttribute("class") ?? "";
			if (cls) warnUnknownWordClasses(cls, slug, page);
		}

		// Reading and per-character furigana map.
		// Three formats exist in the wild:
		//   1. Per-kanji spans: <span class="kanji-N-up kanji">reading</span> — one per kanji in slug order
		//   2. Ruby format: <ruby class="furigana-justify"><rb>slug</rb><rt>reading</rt></ruby>
		//   3. Single-block span covering multiple kanji (ateji / irregular: 今日, 煙草, 果物...)
		const furiganaEl = entry.querySelector(
			".concept_light-representation .furigana",
		);
		const slugChars = [...slug]; // Unicode-safe codepoint split
		let reading: string | null = null;
		let furigana: string[] | null = null;

		if (furiganaEl) {
			const rubyEl = furiganaEl.querySelector("ruby.furigana-justify");
			if (rubyEl) {
				// Ruby format: reading covers the whole slug as one unit
				const rt = rubyEl.querySelector("rt")?.text.trim() ?? "";
				reading = rt || null;
				if (rt) {
					furigana = slugChars.map((_, i) => (i === 0 ? rt : ""));
				}
			} else {
				// Jisho emits exactly one span per character position (including kana),
				// with empty spans for kana slots. Zip all spans 1:1 with slug chars.
				// kanji-N-up is a CSS display-width hint only — not a character count.
				const allSpans = furiganaEl.querySelectorAll("span");
				const allReadings = allSpans.map((s) => s.text.trim());

				const map: string[] = [];
				for (let i = 0; i < slugChars.length; i++) {
					map.push(allReadings[i] ?? "");
				}

				furigana = map.some((r) => r) ? map : null;
				reading = map.filter((r) => r).join("") || null;
			}
		}

		// Status tags: Common word / JLPT N5 / Wanikani level N
		const statusTagEls = entry.querySelectorAll(".concept_light-tag");
		let is_common = false;
		const wanikani_levels: number[] = [];

		for (const tagEl of statusTagEls) {
			const text = tagEl.text.trim();
			warnUnknownWordTag(text, slug, page);

			if (tagEl.classList.contains("concept_light-common")) {
				is_common = true;
			}
			const wkMatch = text.match(/^Wanikani level (\d+)$/);
			if (wkMatch) wanikani_levels.push(parseInt(wkMatch[1] ?? "", 10));
		}

		// Audio: first <audio> element's sources
		const audioEl = entry.querySelector("audio");
		let audio: AudioUrls | null = null;
		if (audioEl) {
			const mp3 =
				audioEl
					.querySelector("source[type='audio/mpeg']")
					?.getAttribute("src")
					?.replace(/^\/\//, "https://") ?? undefined;
			const ogg =
				audioEl
					.querySelector("source[type='audio/ogg']")
					?.getAttribute("src")
					?.replace(/^\/\//, "https://") ?? undefined;
			if (mp3 || ogg) audio = { mp3, ogg };
		}

		// JMdict id from the "Edit in JMdict" link: q=NNNN
		let jmdict_id: number | null = null;
		for (const anchor of entry.querySelectorAll("a[href]")) {
			const href = anchor.getAttribute("href") ?? "";
			if (href.includes("jmwsgi/edform")) {
				const match = href.match(/[?&]q=(\d+)/);
				if (match) {
					jmdict_id = parseInt(match[1] ?? "", 10);
					break;
				}
			}
		}

		// Details url
		const details_url =
			entry
				.querySelector(".light-details_link")
				?.getAttribute("href")
				?.replace(/^\/\//, "https://") ?? null;

		// Senses: iterate over meaning-tags + meaning-wrapper pairs
		const meaningsWrapper = entry.querySelector(".meanings-wrapper");
		const senses: Sense[] = [];
		let other_forms: OtherForm[] | null = null;
		let notes: string | null = null;

		if (meaningsWrapper) {
			// Children alternate: .meaning-tags then .meaning-wrapper(s) until next .meaning-tags
			let currentPos: string[] = [];
			let currentTagLabel = "";

			for (const child of meaningsWrapper.childNodes) {
				// node-html-parser: element nodes
				if ((child as { nodeType?: number }).nodeType !== 1) continue;
				const el = child as typeof meaningsWrapper;
				const cls = el.getAttribute("class") ?? "";

				if (cls.includes("meaning-tags")) {
					currentTagLabel = el.text.trim();
					currentPos = SPECIAL_MEANING_TAGS.has(currentTagLabel)
						? []
						: currentTagLabel
								.split(",")
								.map((p) => p.trim())
								.filter(Boolean);
					continue;
				}

				if (!cls.includes("meaning-wrapper")) continue;

				// Special sections
				if (currentTagLabel === "Other forms") {
					other_forms = parseMeaningOtherForms(el);
					continue;
				}
				if (currentTagLabel === "Notes") {
					const text =
						el.querySelector(".meaning-definition")?.text.trim() ?? "";
					if (text) notes = `${notes ? `${notes} ` : ""}${text}`;
					continue;
				}
				if (currentTagLabel === "Wikipedia definition") {
					continue; // skip wikipedia blurbs
				}

				// Normal sense
				const gloss = el.querySelector(".meaning-meaning")?.text.trim() ?? "";
				const tags: string[] = [];
				const antonyms: string[] = [];

				for (const senseTagEl of el.querySelectorAll(".sense-tag")) {
					const tagCls = senseTagEl.getAttribute("class") ?? "";
					warnUnknownSenseTag(tagCls, slug, page);
					if (tagCls.includes("tag-antonym")) {
						// Link text is the antonym slug (e.g. "短い")
						const text = senseTagEl.text.trim();
						if (text) antonyms.push(text);
					} else {
						tags.push(senseTagEl.text.trim());
					}
				}

				// Example sentence (optional)
				let sentence: Sense["sentence"] | undefined;
				const sentenceEl = el.querySelector(".sentence");
				if (sentenceEl) {
					const jaEl = sentenceEl.querySelector("ul.japanese");
					const enEl = sentenceEl.querySelector("span.english");
					if (jaEl && enEl) {
						sentence = {
							ja: jaEl.text.trim(),
							en: enEl.text.trim(),
						};
					}
				}

				if (gloss) {
					senses.push({
						pos: [...currentPos],
						gloss,
						tags,
						...(antonyms.length ? { antonyms } : {}),
						...(sentence ? { sentence } : {}),
					});
				}
			}
		}

		const primary_meaning = senses.find((s) => s.gloss)?.gloss ?? null;

		results.push({
			slug,
			reading,
			jmdict_id,
			is_common,
			jlpt,
			wanikani_levels: wanikani_levels.length ? wanikani_levels : null,
			primary_meaning,
			senses,
			other_forms,
			notes,
			audio,
			furigana,
			details_url,
			source_page: page,
		});
	}

	return results;
}

function parseMeaningOtherForms(
	wrapperEl: ReturnType<typeof parse>["childNodes"][number],
): OtherForm[] {
	const el = wrapperEl as ReturnType<typeof parse>;
	const forms: OtherForm[] = [];
	for (const breakUnit of el.querySelectorAll(".break-unit")) {
		const text = breakUnit.text.trim();
		// Pattern: "川 【がわ】" or just "川"
		const match = text.match(/^(.+?)\s*【(.+?)】$/) ?? text.match(/^(.+)$/);
		if (match) {
			forms.push({
				form: match[1]?.trim() ?? text,
				reading: match[2]?.trim() ?? "",
			});
		}
	}
	return forms;
}
