import { parse } from "node-html-parser";

export function hasNextPage(html: string): boolean {
	const root = parse(html);
	// a.more with href containing ?page= is the pagination link.
	// The radical/handwriting .show_more divs are different elements entirely.
	const moreLink = root.querySelector("a.more");
	return (
		moreLink !== null &&
		(moreLink.getAttribute("href") ?? "").includes("?page=")
	);
}

export function resultCount(html: string): number | null {
	const root = parse(html);
	const el = root.querySelector(".result_count");
	if (!el) return null;
	const match = el.text.match(/(\d+)\s+found/);
	return match ? parseInt(match[1] ?? "", 10) : null;
}
