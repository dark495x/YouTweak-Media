import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join, relative, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const [folder, captionsPath] = process.argv.slice(2);
const source = folder ? resolve(folder) : resolve(here, "../functions");
const captions = captionsPath ? JSON.parse(readFileSync(captionsPath, "utf8")) : {};
const catalog = join(here, "catalog.js");
const published = new Map();
if (existsSync(catalog)) {
	const data = readFileSync(catalog, "utf8").replace(/^window\.reviewVideos = /, "").replace(/;\s*$/, "");
	for (const item of JSON.parse(data)) published.set(item.id, item);
}
const videos = [];
for (const id of readdirSync(source).sort()) {
	if (!/^[a-z][a-z0-9-]*$/.test(id)) continue;
	const file = join(source, id, "zh-CN.webm");
	if (!existsSync(file)) continue;
	const path = relative(here, file).split(sep).map(encodeURIComponent).join("/");
	const version = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16);
	const script = captionsPath && join(dirname(captionsPath), "scenes", id + ".ts");
	if (script && !existsSync(script)) continue;
	const panel = script ? /\bbackdrop\s*:/.test(readFileSync(script, "utf8")) : (published.get(id)?.panel ?? false);
	videos.push({ id, title: published.get(id)?.title ?? captions[id]?.toggle?.["zh-CN"] ?? id, path, version, panel });
}
if (!videos.length) throw Error("No Chinese videos found in " + source);
const output = folder ? "local.js" : "catalog.js";
writeFileSync(join(here, output), "window.reviewVideos = " + JSON.stringify(videos, null, "\t") + ";\n");
console.log(output, videos.length);
