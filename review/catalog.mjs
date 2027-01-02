import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join, relative, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const [folder, captionsPath, ...excluded] = process.argv.slice(2);
const source = folder ? resolve(folder) : resolve(here, "../functions");
const captions = captionsPath ? JSON.parse(readFileSync(captionsPath, "utf8")) : {};
const catalog = join(here, "catalog.js");
const published = new Map();
if (existsSync(catalog)) {
	const data = readFileSync(catalog, "utf8").replace(/^window\.reviewVideos = /, "").replace(/;\s*$/, "");
	for (const item of JSON.parse(data)) if (!published.has(item.id)) published.set(item.id, item);
}
const videos = [];
for (const id of readdirSync(source).sort()) {
	if (!/^[a-z][a-z0-9-]*$/.test(id)) continue;
	const script = captionsPath && join(dirname(captionsPath), "scenes", id + ".ts");
	if (script && !existsSync(script)) continue;
	const panel = script ? /\bbackdrop\s*:/.test(readFileSync(script, "utf8")) : (published.get(id)?.panel ?? false);
	const title = published.get(id)?.title ?? captions[id]?.toggle?.["zh-CN"] ?? id;
	for (const locale of ["zh-CN", "en-US", "ja-JP"]) {
		const name = id + "/" + locale + ".webm";
		const file = join(source, name);
		if (excluded.includes(name) || !existsSync(file)) continue;
		const path = relative(here, file).split(sep).map(encodeURIComponent).join("/");
		const version = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16);
		videos.push({ id, title, path, version, panel, locale });
	}
}
if (!videos.length) throw Error("No videos found in " + source);
const output = folder ? "local.js" : "catalog.js";
writeFileSync(join(here, output), "window.reviewVideos = " + JSON.stringify(videos, null, "\t") + ";\n");
console.log(output, videos.length);
