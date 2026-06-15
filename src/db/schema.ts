import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const kanji = sqliteTable("kanji", {
	literal: text("literal").primaryKey(),
	strokes: integer("strokes"),
	jlpt: text("jlpt").notNull(),
	grade: integer("grade"),
	is_jouyou: integer("is_jouyou", { mode: "boolean" }).notNull().default(false),
	meanings: text("meanings", { mode: "json" })
		.$type<string[]>()
		.notNull()
		.default([]),
	kun_readings: text("kun_readings", { mode: "json" })
		.$type<string[]>()
		.notNull()
		.default([]),
	on_readings: text("on_readings", { mode: "json" })
		.$type<string[]>()
		.notNull()
		.default([]),
	nanori: text("nanori", { mode: "json" }).$type<string[]>(),
	details_url: text("details_url"),
	source_page: integer("source_page"),
	info_raw: text("info_raw"),
});

export type KanjiInsert = typeof kanji.$inferInsert;
export type KanjiSelect = typeof kanji.$inferSelect;

export type Sense = {
	pos: string[];
	gloss: string;
	tags: string[];
	antonyms?: string[];
	sentence?: { ja: string; en: string };
};

export type AudioUrls = {
	mp3?: string;
	ogg?: string;
};

export type OtherForm = {
	form: string;
	reading: string;
};

export const words = sqliteTable("words", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	slug: text("slug").notNull(),
	reading: text("reading"),
	jmdict_id: integer("jmdict_id").unique(),
	is_common: integer("is_common", { mode: "boolean" }).notNull().default(false),
	jlpt: text("jlpt").notNull(),
	wanikani_levels: text("wanikani_levels", { mode: "json" }).$type<number[]>(),
	primary_meaning: text("primary_meaning"),
	senses: text("senses", { mode: "json" })
		.$type<Sense[]>()
		.notNull()
		.default([]),
	other_forms: text("other_forms", { mode: "json" }).$type<OtherForm[]>(),
	notes: text("notes"),
	audio: text("audio", { mode: "json" }).$type<AudioUrls>(),
	// Per-character reading array parallel to slug codepoints.
	// Entry is the kana reading for that character if it is kanji, "" if it is already kana/other.
	// For ruby-format words (furigana-justify), entry[0] holds the full reading and the rest are "".
	furigana: text("furigana", { mode: "json" }).$type<string[]>(),
	details_url: text("details_url"),
	source_page: integer("source_page"),
});

export type WordInsert = typeof words.$inferInsert;
export type WordSelect = typeof words.$inferSelect;

export const scrape_meta = sqliteTable("scrape_meta", {
	set: text("set").primaryKey(),
	reported_count: integer("reported_count"),
	ingested_count: integer("ingested_count"),
	last_page: integer("last_page"),
	scraped_at: text("scraped_at"),
});
