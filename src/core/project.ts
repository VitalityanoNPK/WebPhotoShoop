import { EditorDocument, MAX_DOCUMENT_PIXELS, validateSize, type LayerMask } from "./EditorDocument";

export const MAX_PROJECT_BYTES = 100 * 1024 * 1024;
const prefix = "data:image/png;base64,";

type Project = {
  version: 1;
  title: string;
  width: number;
  height: number;
  active: number;
  layers: { name: string; visible: boolean; opacity: number; png: string; mask?: LayerMask }[];
};

export function saveProject(doc: EditorDocument, title: string) {
  const project: Project = {
    version: 1, title, width: doc.width, height: doc.height,
    active: doc.layers.findIndex((layer) => layer.id === doc.activeId),
    layers: doc.layers.map(({ name, visible, opacity, canvas, mask }) => ({
      name, visible, opacity, mask, png: canvas.toDataURL("image/png"),
    })),
  };
  const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
  if (blob.size > MAX_PROJECT_BYTES) throw new Error("Проект превышает 100 МБ.");
  return blob;
}

export function parseProject(text: string): Project {
  const invalid = () => new Error("Файл проекта повреждён или его версия не поддерживается.");
  let data;
  try { data = JSON.parse(text); } catch { throw invalid(); }
  if (!data || data.version !== 1 || typeof data.title !== "string" ||
      data.title.length > 100 || !Array.isArray(data.layers) ||
      data.layers.length < 1 || data.layers.length > 12 ||
      !Number.isInteger(data.active) || data.active < 0 || data.active >= data.layers.length) {
    throw invalid();
  }
  validateSize(data.width, data.height);
  if (data.width * data.height * data.layers.length > MAX_DOCUMENT_PIXELS) throw invalid();
  for (const layer of data.layers) {
    if (!layer || typeof layer.name !== "string" || layer.name.length > 60 ||
        typeof layer.visible !== "boolean" || !Number.isFinite(layer.opacity) ||
        layer.opacity < 0 || layer.opacity > 1 || typeof layer.png !== "string" ||
        !layer.png.startsWith(prefix + "iVBORw0KGgoAAAANSUhEUg")) throw invalid();
    let header: string;
    try { header = atob(layer.png.slice(prefix.length, prefix.length + 32)); }
    catch { throw invalid(); }
    const bytes = new DataView(Uint8Array.from(header, (char) => char.charCodeAt(0)).buffer);
    if (bytes.getUint32(16) !== data.width || bytes.getUint32(20) !== data.height) throw invalid();
    if (layer.mask !== undefined) {
      const mask = layer.mask;
      if (!mask || typeof mask.enabled !== "boolean" || typeof mask.inverted !== "boolean" ||
          !Array.isArray(mask.points) || mask.points.length !== 4 ||
          !mask.points.every((p: { x: number; y: number }) => p && Number.isFinite(p.x) && Number.isFinite(p.y)))
        throw invalid();
    }
  }
  return data;
}

export async function openProject(file: File) {
  if (file.size > MAX_PROJECT_BYTES) throw new Error("Проект превышает 100 МБ.");
  const project = parseProject(await file.text());
  const doc = new EditorDocument(project.width, project.height);
  for (const [index, layer] of project.layers.entries()) {
    const target = index === 0 ? doc.active : doc.addLayer();
    target.name = layer.name;
    target.visible = layer.visible;
    target.opacity = layer.opacity;
    target.mask = layer.mask;
    const png = atob(layer.png.slice(prefix.length));
    const bitmap = await createImageBitmap(new Blob([
      Uint8Array.from(png, (char) => char.charCodeAt(0)),
    ], { type: "image/png" }));
    try {
      if (bitmap.width !== project.width || bitmap.height !== project.height)
        throw new Error("Размер слоя не соответствует проекту.");
      target.canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    } finally { bitmap.close(); }
  }
  doc.activeId = doc.layers[project.active].id;
  return { doc, title: project.title };
}
