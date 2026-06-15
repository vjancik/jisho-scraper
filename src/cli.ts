import { exportMarkdown } from "./export.ts";
import { fetchSet } from "./fetcher.ts";
import { ingestAll } from "./ingest.ts";

const VALID_LEVELS = ["n5", "n4", "n3", "n2", "n1"] as const;
type Level = (typeof VALID_LEVELS)[number];
const VALID_TYPES = ["kanji", "words"] as const;
type Type = (typeof VALID_TYPES)[number];
const VALID_COMMANDS = ["fetch", "ingest", "all", "export"] as const;
type Command = (typeof VALID_COMMANDS)[number];

function parseArgs(argv: string[]): {
	command: Command;
	level: Level | undefined;
	type: Type | undefined;
} {
	const [, , command, ...rest] = argv;

	if (!VALID_COMMANDS.includes(command as Command)) {
		console.error(
			"Usage: bun run src/cli.ts <fetch|ingest|all|export> [--level n5] [--type kanji|words]",
		);
		process.exit(1);
	}

	let level: Level | undefined;
	let type: Type | undefined;

	for (let i = 0; i < rest.length; i++) {
		const arg = rest[i];
		if (arg === "--level" || arg === "-l") {
			const val = rest[++i] as Level;
			if (!VALID_LEVELS.includes(val)) {
				console.error(
					`Invalid level: ${val}. Choose from ${VALID_LEVELS.join(", ")}`,
				);
				process.exit(1);
			}
			level = val;
		} else if (arg === "--type" || arg === "-t") {
			const val = rest[++i] as Type;
			if (!VALID_TYPES.includes(val)) {
				console.error(
					`Invalid type: ${val}. Choose from ${VALID_TYPES.join(", ")}`,
				);
				process.exit(1);
			}
			type = val;
		}
	}

	return { command: command as Command, level, type };
}

async function runFetch(level: Level, type: Type | undefined) {
	const types: Type[] = type ? [type] : ["kanji", "words"];
	for (const t of types) {
		await fetchSet(level, t);
	}
}

async function runIngest(level: Level, type: Type | undefined) {
	await ingestAll({ level, type });
}

const { command, level, type } = parseArgs(process.argv);

if (command === "fetch" || command === "ingest" || command === "all") {
	const resolvedLevel: Level = level ?? "n5";
	if (command === "fetch") {
		await runFetch(resolvedLevel, type);
	} else if (command === "ingest") {
		await runIngest(resolvedLevel, type);
	} else {
		await runFetch(resolvedLevel, type);
		await runIngest(resolvedLevel, type);
	}
} else {
	// export — level is optional (all levels if omitted)
	await exportMarkdown(level);
}
