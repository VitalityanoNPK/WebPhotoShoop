export type LayerMask = {
  points: { x: number; y: number }[];
  inverted: boolean;
  enabled: boolean;
};
type ProjectPoint = LayerMask["points"][number];

export type Layer = {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  canvas: HTMLCanvasElement;
  mask?: LayerMask;
};
export type Snapshot = {
  width: number;
  height: number;
  activeId: string;
  layers: Layer[];
  label: string;
};
export const MAX_PIXELS = 8_000_000;
export const MAX_SIDE = 4096;
export const MAX_DOCUMENT_PIXELS = 16_000_000;
type IdCrypto = {
  randomUUID?: () => string;
  getRandomValues?: (array: Uint8Array) => Uint8Array;
};
export function createLayerId(source: IdCrypto = globalThis.crypto) {
  if (typeof source.randomUUID === "function") return source.randomUUID();
  const bytes = new Uint8Array(16);
  if (source.getRandomValues) source.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.random() * 256;
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
export function validateSize(width: number, height: number) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > MAX_SIDE ||
    height > MAX_SIDE ||
    width * height > MAX_PIXELS
  )
    throw new Error(
      "Укажите целые размеры от 1 до 4096 px. Максимальная площадь — 8 Мп.",
    );
}
export function copyCanvas(source: HTMLCanvasElement) {
  const c = document.createElement("canvas");
  c.width = source.width;
  c.height = source.height;
  c.getContext("2d")!.drawImage(source, 0, 0);
  return c;
}
function drawLayer(ctx: CanvasRenderingContext2D, layer: Layer, dx = 0, dy = 0) {
  ctx.save();
  ctx.translate(dx, dy);
  ctx.globalAlpha = layer.opacity;
  if (layer.mask?.enabled) {
    ctx.beginPath();
    if (layer.mask.inverted) ctx.rect(-dx, -dy, ctx.canvas.width, ctx.canvas.height);
    layer.mask.points.forEach(({ x, y }, i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.clip("evenodd");
  }
  ctx.drawImage(layer.canvas, 0, 0);
  ctx.restore();
}

function mapMask(layer: Layer, transform: (point: ProjectPoint) => ProjectPoint) {
  if (layer.mask) layer.mask = { ...layer.mask, points: layer.mask.points.map(transform) };
}
export class EditorDocument {
  width: number;
  height: number;
  layers: Layer[] = [];
  activeId = "";
  constructor(width = 1200, height = 800) {
    validateSize(width, height);
    this.width = width;
    this.height = height;
    this.addLayer("Фон");
  }
  get active() {
    return this.layers.find((l) => l.id === this.activeId)!;
  }
  addLayer(name = "Новый слой") {
    if (this.layers.length >= 12)
      throw new Error("В этой версии можно создать до 12 слоёв.");
    if (
      (this.layers.length + 1) * this.width * this.height >
      MAX_DOCUMENT_PIXELS
    )
      throw new Error(
        "Для нового слоя недостаточно доступного бюджета памяти. Уменьшите холст или удалите ненужный слой.",
      );
    const c = document.createElement("canvas");
    c.width = this.width;
    c.height = this.height;
    const layer: Layer = {
      id: createLayerId(),
      name,
      visible: true,
      opacity: 1,
      canvas: c,
    };
    this.layers.push(layer);
    this.activeId = layer.id;
    return layer;
  }
  removeLayer(id: string) {
    if (this.layers.length === 1) throw new Error("Нужен хотя бы один слой.");
    this.layers = this.layers.filter((l) => l.id !== id);
    this.activeId = this.layers.at(-1)!.id;
  }
  duplicateLayer(id = this.activeId) {
    const source = this.layers.find((layer) => layer.id === id);
    if (!source) return;
    const layer = this.addLayer(`${source.name.slice(0, 52)} (копия)`);
    layer.canvas.getContext("2d")!.drawImage(source.canvas, 0, 0);
    layer.visible = source.visible;
    layer.opacity = source.opacity;
    layer.mask = source.mask;
    this.layers.pop();
    this.layers.splice(this.layers.indexOf(source) + 1, 0, layer);
  }
  mergeDown(id: string) {
    const index = this.layers.findIndex((layer) => layer.id === id);
    const upper = this.layers[index];
    const lower = this.layers[index - 1];
    if (!upper?.visible || !lower?.visible)
      throw new Error("Для объединения нужны два соседних видимых слоя.");
    const canvas = document.createElement("canvas");
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext("2d")!;
    drawLayer(ctx, lower);
    drawLayer(ctx, upper);
    this.layers.splice(index - 1, 2, { ...lower, canvas, opacity: 1, mask: undefined });
    this.activeId = lower.id;
  }
  resize(width: number, height: number) {
    validateSize(width, height);
    if (width * height * this.layers.length > MAX_DOCUMENT_PIXELS)
      throw new Error("Уменьшите размеры холста или число слоёв.");
    this.layers = this.layers.map((layer) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d")!.drawImage(layer.canvas, 0, 0, width, height);
      const resized = { ...layer, canvas };
      mapMask(resized, ({ x, y }) => ({ x: x * width / this.width, y: y * height / this.height }));
      return resized;
    });
    this.width = width;
    this.height = height;
  }
  moveLayer(id: string, delta: number) {
    const i = this.layers.findIndex((l) => l.id === id),
      j = i + delta;
    if (i < 0 || j < 0 || j >= this.layers.length) return;
    [this.layers[i], this.layers[j]] = [this.layers[j], this.layers[i]];
  }
  render(target: HTMLCanvasElement, preview?: { id: string; dx: number; dy: number }) {
    if (target.width !== this.width) target.width = this.width;
    if (target.height !== this.height) target.height = this.height;
    const ctx = target.getContext("2d")!;
    ctx.clearRect(0, 0, this.width, this.height);
    for (const l of this.layers) {
      if (!l.visible) continue;
      if (preview?.id === l.id) drawLayer(ctx, l, preview.dx, preview.dy);
      else drawLayer(ctx, l);
    }
    ctx.globalAlpha = 1;
  }
  snapshot(label: string): Snapshot {
    return {
      width: this.width,
      height: this.height,
      activeId: this.activeId,
      layers: this.layers.map((l) => ({ ...l, canvas: copyCanvas(l.canvas) })),
      label,
    };
  }
  restore(s: Snapshot) {
    this.width = s.width;
    this.height = s.height;
    this.activeId = s.activeId;
    this.layers = s.layers.map((l) => ({ ...l, canvas: copyCanvas(l.canvas) }));
  }
  rotate() {
    [this.width, this.height] = [this.height, this.width];
    for (const l of this.layers) {
      const c = document.createElement("canvas");
      c.width = this.width;
      c.height = this.height;
      const x = c.getContext("2d")!;
      x.translate(c.width, 0);
      x.rotate(Math.PI / 2);
      x.drawImage(l.canvas, 0, 0);
      l.canvas = c;
      mapMask(l, ({ x, y }) => ({ x: this.width - y, y: x }));
    }
  }
  flip(axis: "horizontal" | "vertical") {
    for (const layer of this.layers) {
      const c = document.createElement("canvas");
      c.width = this.width;
      c.height = this.height;
      const x = c.getContext("2d")!;
      if (axis === "horizontal") {
        x.translate(this.width, 0);
        x.scale(-1, 1);
      } else {
        x.translate(0, this.height);
        x.scale(1, -1);
      }
      x.drawImage(layer.canvas, 0, 0);
      layer.canvas = c;
      mapMask(layer, ({ x, y }) => axis === "horizontal"
        ? { x: this.width - x, y } : { x, y: this.height - y });
    }
  }
  crop(x: number, y: number, w: number, h: number) {
    validateSize(w, h);
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x + w > this.width || y + h > this.height)
      throw new Error("Область обрезки должна находиться внутри холста.");
    for (const l of this.layers) {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d")!.drawImage(l.canvas, x, y, w, h, 0, 0, w, h);
      l.canvas = c;
      mapMask(l, (point) => ({ x: point.x - x, y: point.y - y }));
    }
    this.width = w;
    this.height = h;
  }
  maskSelection(x: number, y: number, w: number, h: number, inverted: boolean) {
    if (![x, y, w, h].every(Number.isInteger) || x < 0 || y < 0 ||
        w < 1 || h < 1 || x + w > this.width || y + h > this.height)
      throw new Error("Выберите непустую область внутри холста.");
    this.active.mask = {
      enabled: true, inverted,
      points: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }],
    };
  }
  transformLayer(id: string, dx: number, dy: number, percent: number, angle: number) {
    if (![dx, dy, percent, angle].every(Number.isFinite) || percent < 5 || percent > 400 ||
        Math.abs(dx) > this.width || Math.abs(dy) > this.height || Math.abs(angle) > 360)
      throw new Error("Проверьте смещение, масштаб 5–400% и угол от −360° до 360°.");
    const layer = this.layers.find((item) => item.id === id);
    if (!layer) throw new Error("Слой не найден.");
    const canvas = document.createElement("canvas");
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext("2d")!;
    const cx = this.width / 2, cy = this.height / 2;
    ctx.translate(cx + dx, cy + dy);
    ctx.rotate(angle * Math.PI / 180);
    ctx.scale(percent / 100, percent / 100);
    ctx.translate(-cx, -cy);
    ctx.drawImage(layer.canvas, 0, 0);
    const matrix = ctx.getTransform();
    mapMask(layer, ({ x, y }) => matrix.transformPoint({ x, y }));
    layer.canvas = canvas;
  }
}
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  constructor(private limit = 12) {}
  get canUndo() {
    return this.past.length > 1;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  get entries() {
    return [...this.past];
  }
  push(state: T) {
    this.past.push(state);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }
  undo() {
    if (!this.canUndo) return;
    this.future.push(this.past.pop()!);
    return this.past.at(-1);
  }
  redo() {
    const s = this.future.pop();
    if (s !== undefined) this.past.push(s);
    return s;
  }
  clear() {
    this.past = [];
    this.future = [];
  }
  trim(count: number) {
    this.past = this.past.slice(-Math.max(2, count));
    this.future = [];
  }
}
