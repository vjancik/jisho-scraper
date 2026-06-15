// Exhaustive inventories of every CSS class token we knowingly handle in each
// container type. Any class NOT in these sets triggers a warning so we can
// discover and handle new/unexpected markup on unseen pages.

// Classes that are structural/layout utilities, not content — always ignored.
const GLOBAL_IGNORE = new Set([
	"clearfix",
	"zero-padding",
	"columns",
	"medium-9",
	"small",
	"large",
	"reveal-modal",
	"f-dropdown",
	"no-bullet",
	"row",
	"hide",
	"show",
]);

export const KNOWN_KANJI_CLASSES = new Set([
	"entry",
	"kanji_light",
	"kanji_light_content",
	"debug",
	"info",
	"strokes",
	"literal_block",
	"character",
	"literal",
	"japanese_gothic",
	"meanings",
	"english",
	"sense",
	"kun",
	"on",
	"readings",
	"type",
	"light-details_link",
]);

export const KNOWN_WORD_CLASSES = new Set([
	"concept_light",
	"concept_light-wrapper",
	"concept_light-readings",
	"japanese",
	"japanese_gothic",
	"concept_light-representation",
	// long_representation: layout variant for long slugs (e.g. お祖母さん, エレベーター)
	"concept_light-long_representation",
	"furigana",
	// furigana-justify: spacing modifier for multi-kanji furigana alignment
	"furigana-justify",
	"kanji",
	"text",
	"concept_light-status",
	"concept_light-tag",
	"label",
	"concept_light-common",
	"success",
	"concept_audio",
	"concept_light-status_link",
	"concept_light-meanings",
	// medium-3: narrower meanings column used alongside concept_light-long_representation
	"medium-3",
	"meanings-wrapper",
	"meaning-tags",
	"meaning-wrapper",
	"meaning-definition",
	"meaning-definition-section_divider",
	"meaning-meaning",
	"meaning-abstract",
	"meaning-representation_notes",
	"supplemental_info",
	"sense-tag",
	"tag-tag",
	"tag-info",
	"tag-see_also",
	"tag-antonym",
	"tag-source",
	"tag-restriction",
	"break-unit",
	"sentences",
	"sentence",
	"unlinked",
	"hit",
	"english",
	"light-details_link",
	// show_inflection_table: link to verb/adj conjugation table
	"show_inflection_table",
]);

// Kanji .info free-text patterns we recognize (text nodes, not spans).
// Note: the browser DOM splits these into separate text nodes, but node-html-parser
// may merge adjacent text into one node with embedded newlines.
const KNOWN_INFO_PATTERNS = [
	/\d+ strokes?\./, // "4 strokes."
	/JLPT N\d\./, // "JLPT N5."
	/Jōyō kanji/, // "Jōyō kanji, taught in grade 1."
	/Jinmeiyō kanji/, // name-use kanji
	/not a Jōyō/,
	/Hyōgai kanji/,
	/Rarely-used kanji/,
	/taught in grade \d/,
];

// Known meaning-tags section headers that are NOT part-of-speech labels
export const SPECIAL_MEANING_TAGS = new Set([
	"Other forms",
	"Notes",
	"Wikipedia definition",
]);

// Known sense-tag tag-* suffixes
export const KNOWN_SENSE_TAGS = new Set([
	"tag-tag",
	"tag-info",
	"tag-see_also",
	"tag-antonym",
	"tag-source",
	"tag-restriction",
]);

// De-duplicate warnings within a process run (class → true once warned)
const warned = new Set<string>();

function warn(msg: string) {
	if (!warned.has(msg)) {
		warned.add(msg);
		console.warn(`[parser:unknown] ${msg}`);
	}
}

export function warnUnknownKanjiClasses(
	classAttr: string,
	literal: string,
	page: number,
) {
	for (const token of classAttr.split(/\s+/)) {
		if (!token || GLOBAL_IGNORE.has(token) || KNOWN_KANJI_CLASSES.has(token))
			continue;
		warn(`kanji class "${token}" on literal="${literal}" page=${page}`);
	}
}

// kanji-N-up classes (e.g. kanji-2-up) are per-character furigana alignment
const KANJI_N_UP = /^kanji-\d+-up$/;

export function warnUnknownWordClasses(
	classAttr: string,
	slug: string,
	page: number,
) {
	for (const token of classAttr.split(/\s+/)) {
		if (!token || GLOBAL_IGNORE.has(token) || KNOWN_WORD_CLASSES.has(token))
			continue;
		if (KANJI_N_UP.test(token)) continue;
		warn(`word class "${token}" on slug="${slug}" page=${page}`);
	}
}

export function warnUnknownInfoText(
	text: string,
	literal: string,
	page: number,
) {
	// text is already NFC-normalized by the caller
	const trimmed = text.trim();
	if (!trimmed) return;
	if (KNOWN_INFO_PATTERNS.some((re) => re.test(trimmed))) return;
	warn(
		`kanji info text unrecognized: "${trimmed}" on literal="${literal}" page=${page}`,
	);
}

export function warnUnknownSenseTag(
	tagClass: string,
	slug: string,
	page: number,
) {
	const suffix = tagClass.replace(/^sense-tag\s+/, "");
	if (!KNOWN_SENSE_TAGS.has(suffix)) {
		warn(`word sense-tag class "${tagClass}" on slug="${slug}" page=${page}`);
	}
}

export function warnUnknownWordTag(
	tagText: string,
	slug: string,
	page: number,
) {
	// concept_light-tag labels we recognize
	if (
		tagText === "Common word" ||
		/^JLPT N\d$/.test(tagText) ||
		/^Wanikani level \d+$/.test(tagText)
	)
		return;
	warn(
		`word status tag unrecognized: "${tagText}" on slug="${slug}" page=${page}`,
	);
}
