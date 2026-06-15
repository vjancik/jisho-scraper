# jisho-scraper

Scrapes JLPT-level kanji and vocabulary from [jisho.org](https://jisho.org) and stores them in a local SQLite database. Built as the data foundation for a JLPT learning/memorization app.

## What it does

- **Fetches** paginated search result pages for a given JLPT level (e.g. `#jlpt-n5 #kanji`, `#jlpt-n5 #words`) and saves them as HTML files
- **Parses** the saved HTML into structured records — kanji with stroke count, grade, readings and meanings; words with readings, senses, parts of speech, Wanikani levels and example sentences
- **Ingests** all parsed records into SQLite via Drizzle ORM, idempotently (safe to re-run)
- **Warns** on any unknown HTML selectors discovered in new pages, so the parser can be improved iteratively

## Database schema

| Table | PK | Key columns |
|---|---|---|
| `kanji` | `literal` (the char) | `strokes`, `grade`, `is_jouyou`, `meanings` (JSON), `kun_readings` (JSON), `on_readings` (JSON) |
| `words` | `id` (autoincrement) | `slug`, `reading`, `jmdict_id` (unique), `is_common`, `wanikani_levels` (JSON), `primary_meaning`, `senses` (JSON) |
| `scrape_meta` | `set` (e.g. `n5-kanji`) | `reported_count`, `ingested_count`, `last_page`, `scraped_at` |

## Setup

```bash
bun install
bun run db:generate
bun run db:migrate
```

The database is created at `data/jisho.sqlite`.

## Usage

### Fetch + ingest in one step

```bash
bun run scrape --level n5
```

### Fetch only (download HTML pages)

Downloads pages to `data/html/jisho/`, skipping any already present (resumable).

```bash
bun run fetch --level n5
bun run fetch --level n5 --type kanji   # kanji only
bun run fetch --level n5 --type words   # words only
```

### Ingest only (parse saved HTML into SQLite)

Parses all HTML files in `data/html/jisho/` and upserts into the database. Safe to re-run.

```bash
bun run ingest
bun run ingest --level n5 --type kanji
```

### Export to Markdown

Dumps kanji and word lists from the database to `data/export/`. These files are committed to version control.

```bash
bun run export                # all levels → data/export/all-levels-kanji-and-words.md
bun run export --level n5    # single level → data/export/jlpt-level-n5-kanji-and-words.md
```

Output format:

```
JLPT level N5:

Kanji: 
一, 七, 万, ...

Words: 
あの, いいえ, 学校, 時計 (とけい), 煙草 (タバコ), ...
```

Word entries that contain kanji above the target level are shown as `original (normalized)`, where the normalized form substitutes those kanji with their in-word kana reading. Kanji at or below the target level are always kept as-is. Words where all kanji are within level appear without brackets.

### Available levels

`n5`, `n4`, `n3`, `n2`, `n1`

## Development

```bash
bun run typecheck     # TypeScript type check
bun run codecheck     # Biome lint + format check
bun run codecheck:fix # Auto-fix lint/format issues
bun run db:generate   # Regenerate Drizzle migrations after schema changes
bun run db:migrate    # Apply migrations
```

## Stack

- **Runtime**: [Bun](https://bun.com)
- **HTML parsing**: [node-html-parser](https://github.com/taoqf/node-html-parser)
- **Database**: `bun:sqlite` + [Drizzle ORM](https://orm.drizzle.team)
- **Linting/formatting**: [Biome](https://biomejs.dev)
