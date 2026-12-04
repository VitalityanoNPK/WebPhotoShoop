export const palettes = {
  "Масляная мастерская": ["#f3e5c4", "#d0a34f", "#a35334", "#773842", "#405848", "#284e76"],
  "Морской этюд": ["#e6f4f1", "#a7dad5", "#5cb9bf", "#2a819b", "#28536c", "#1a293f"],
  "Ботаника": ["#ece9bb", "#b3c18a", "#789762", "#3f6e58", "#284b44", "#302d29"],
  "Город в сумерках": ["#f4af9c", "#d47b95", "#a95d89", "#764d77", "#483958", "#272639"],
  "Пастель": ["#ffe4d5", "#fac3d3", "#e7c5f6", "#c5cefa", "#b7e5df", "#f7e9ae"],
  "Пустыня": ["#fff0cc", "#f4ce91", "#d9945c", "#af644c", "#884633", "#522e35"],
  "Плакат": ["#fff1c8", "#ffc947", "#f8724f", "#d73559", "#226bb3", "#253251"],
  "Графит": ["#ffffff", "#dcdce1", "#adadb8", "#797986", "#4b4b55", "#1d1d24"],
  "Неон": ["#f76aff", "#ab83ff", "#61dfff", "#aefa83", "#fbff74", "#ff906b"],
  "Осенний лес": ["#f4d395", "#eb9e54", "#c5683d", "#8d4735", "#6c794b", "#3b4e43"],
};

export type Point = { x: number; y: number };
export function extractColors(pixels: Uint8ClampedArray, limit = 6) {
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    bucket.count++;
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    buckets.set(key, bucket);
  }
  return [...buckets.values()].sort((a, b) => b.count - a.count).slice(0, limit)
    .map(({ count, r, g, b }) => "#" + [r, g, b].map((channel) =>
      Math.round(channel / count).toString(16).padStart(2, "0")).join(""));
}
export type Shape = "line" | "rectangle" | "ellipse" | "gradient";

export function paintShape(
  ctx: CanvasRenderingContext2D, shape: Shape, start: Point, end: Point,
  color: string, secondary: string, size: number, solid: boolean,
) {
  if (start.x === end.x && start.y === end.y) return;
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineWidth = size;
  ctx.lineCap = "round";
  ctx.beginPath();
  if (shape === "gradient") {
    const gradient = ctx.createLinearGradient(start.x, start.y, end.x, end.y);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, secondary);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  } else if (shape === "line") {
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
  } else {
    const w = end.x - start.x, h = end.y - start.y;
    if (shape === "ellipse") {
      ctx.ellipse(start.x + w / 2, start.y + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2);
    } else {
      ctx.rect(start.x, start.y, w, h);
    }
    if (solid) ctx.fill(); else ctx.stroke();
  }
  ctx.restore();
}

export function fillArea(data: ImageData, point: Point, rgba: number[], tolerance = 24) {
  const { width, height, data: pixels } = data;
  const x = Math.floor(point.x), y = Math.floor(point.y);
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  const first = y * width + x;
  const origin = pixels.slice(first * 4, first * 4 + 4);
  if (origin.every((value, i) => value === rgba[i])) return false;
  const visited = new Uint8Array(width * height);
  const queue = new Uint32Array(width * height);
  let length = 0;
  const add = (index: number) => {
    if (visited[index]) return;
    visited[index] = 1;
    for (let channel = 0; channel < 4; channel++) {
      if (Math.abs(pixels[index * 4 + channel] - origin[channel]) > tolerance) return;
    }
    queue[length++] = index;
  };
  add(first);
  for (let head = 0; head < length; head++) {
    const i = queue[head];
    pixels.set(rgba, i * 4);
    if (i % width !== 0) add(i - 1);
    if (i % width !== width - 1) add(i + 1);
    if (i >= width) add(i - width);
    if (i + width < visited.length) add(i + width);
  }
  return true;
}
