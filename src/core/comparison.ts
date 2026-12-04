import type { EditorDocument } from "./EditorDocument";

export type ComparisonFrame = { title: string; png: string; width: number; height: number };

export function captureFrame(doc: EditorDocument, title: string): ComparisonFrame {
  const full = document.createElement("canvas");
  doc.render(full);
  const scale = Math.min(1, 1280 / Math.max(doc.width, doc.height));
  const preview = document.createElement("canvas");
  preview.width = Math.max(1, Math.round(doc.width * scale));
  preview.height = Math.max(1, Math.round(doc.height * scale));
  preview.getContext("2d")!.drawImage(full, 0, 0, preview.width, preview.height);
  return { title, png: preview.toDataURL("image/png"), width: preview.width, height: preview.height };
}

const escape = (text: string) => text.replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

export function comparisonCard(title: string, before: ComparisonFrame, frames: ComparisonFrame[]) {
  const [first] = frames;
  const width = Math.max(before.width, ...frames.map((frame) => frame.width));
  const height = Math.max(before.height, ...frames.map((frame) => frame.height));
  return new Blob([`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)} — До / После</title>
<style>
body{margin:0;background:#141521;color:#f5f2ff;font:16px system-ui}
main{max-width:1000px;margin:auto;padding:clamp(16px,4vw,36px)}
h1{font-size:clamp(24px,5vw,36px);overflow-wrap:anywhere}
#comparison{position:relative;overflow:hidden;border:1px solid #554b76;border-radius:12px;background:#282638;--split:50%;aspect-ratio:${width}/${height};max-height:70vh}
img{position:absolute;width:100%;height:100%;object-fit:contain;inset:0}
#results{position:absolute;inset:0;background:#282638;clip-path:inset(0 0 0 var(--split))}
#divider{position:absolute;top:0;bottom:0;left:var(--split);width:2px;background:#fff}
label{display:block;margin:16px 0}
input{width:100%;accent-color:#c9b8ff}
select{max-width:100%;font:inherit;padding:8px;color:#f5f2ff;background:#282638;border:1px solid #8277a9;border-radius:8px}
.legend{display:flex;justify-content:space-between;gap:12px;margin:8px 0}
</style></head>
<body><main><h1>${escape(title)}</h1>
<div id="comparison"><img src="${escape(before.png)}" alt="Исходный кадр">
<div id="results">${frames.map((frame, i) => `<img src="${escape(frame.png)}" alt="${escape(frame.title)}"${i ? " hidden" : ""}>`).join("")}</div>
<div id="divider" aria-hidden="true"></div></div>
<div class="legend"><span>До</span><span id="current">${escape(first.title)}</span></div>
<label for="split">Граница «До / После»</label><input id="split" type="range" min="0" max="100" value="50">
<label for="stage">Этап</label><select id="stage">${frames.map((frame, i) => `<option value="${i}">${escape(frame.title)}</option>`).join("")}</select>
</main><script>
const comparison = document.getElementById("comparison");
const split = document.getElementById("split");
const stage = document.getElementById("stage");
split.addEventListener("input", () => comparison.style.setProperty("--split", split.value + "%"));
stage.addEventListener("change", () => {
  document.querySelectorAll("#results img").forEach((img, i) => { img.hidden = i !== Number(stage.value); });
  document.getElementById("current").textContent = stage.selectedOptions[0].textContent;
});
</script></body></html>`], { type: "text/html;charset=utf-8" });
}
