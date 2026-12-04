import { readFile, writeFile } from "node:fs/promises";

const dist = new URL("../dist/", import.meta.url);
let html = await readFile(new URL("index.html", dist), "utf8");
const script = html.match(/<script type="module"[^>]+src="([^"]+)"[^>]*><\/script>/);
const stylesheet = html.match(/<link rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/);
if (!script || !stylesheet) throw new Error("Сборка не содержит ожидаемые JS и CSS.");
const js = await readFile(new URL(script[1], dist), "utf8");
const css = await readFile(new URL(stylesheet[1], dist), "utf8");
html = html.replace(script[0], () => `<script type="module">${js.replace(/<\/script/gi, "<\\/script")}</script>`);
html = html.replace(stylesheet[0], () => `<style>${css}</style>`);
await writeFile(new URL("WebPhotoShoop.html", dist), html);
console.log("Автономная версия: dist/WebPhotoShoop.html");
