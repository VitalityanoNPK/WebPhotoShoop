export function adjustPixels(
  data: Uint8ClampedArray,
  brightness: number,
  contrast: number,
  saturation: number,
) {
  const b = brightness * 2.55,
    c = (259 * (contrast + 255)) / (255 * (259 - contrast)),
    s = saturation / 100;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    for (let k = 0; k < 3; k++)
      data[i + k] = c * (gray + (data[i + k] - gray) * s - 128) + 128 + b;
  }
  return data;
}

/** Увеличивает локальный контраст и сохраняет исходные значения альфа-канала. */
export function sharpenPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  amount = 1,
) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    data.length !== width * height * 4
  )
    throw new Error("Некорректный размер изображения.");
  const source = new Uint8ClampedArray(data);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const center = source[i + channel];
        const left = source[(y * width + Math.max(0, x - 1)) * 4 + channel];
        const right =
          source[(y * width + Math.min(width - 1, x + 1)) * 4 + channel];
        const top = source[(Math.max(0, y - 1) * width + x) * 4 + channel];
        const bottom =
          source[(Math.min(height - 1, y + 1) * width + x) * 4 + channel];
        data[i + channel] =
          center + amount * (4 * center - left - right - top - bottom);
      }
    }
  }
  return data;
}

export function blurCanvas(source: HTMLCanvasElement, radius: number) {
  if (!Number.isFinite(radius) || radius < 0 || radius > 30)
    throw new Error("Сила размытия должна быть от 0 до 30 пикселей.");
  const result = document.createElement("canvas");
  result.width = source.width;
  result.height = source.height;
  const context = result.getContext("2d");
  if (!context) throw new Error("Не удалось подготовить размытие.");
  context.filter = `blur(${radius}px)`;
  context.drawImage(source, 0, 0);
  context.filter = "none";
  return result;
}
