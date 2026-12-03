export function encodeBmp(image: ImageData): Blob {
  const { width, height, data } = image;
  const stride = Math.ceil((width * 3) / 4) * 4;
  const pixelsSize = stride * height;
  const bytes = new Uint8Array(54 + pixelsSize);
  const view = new DataView(bytes.buffer);
  bytes[0] = 0x42;
  bytes[1] = 0x4d;
  view.setUint32(2, bytes.length, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, pixelsSize, true);
  view.setInt32(38, 2835, true);
  view.setInt32(42, 2835, true);
  for (let y = 0; y < height; y++) {
    const row = 54 + (height - 1 - y) * stride;
    for (let x = 0; x < width; x++) {
      const source = (y * width + x) * 4;
      const alpha = data[source + 3] / 255;
      const target = row + x * 3;
      bytes[target] = Math.round(data[source + 2] * alpha + 255 * (1 - alpha));
      bytes[target + 1] = Math.round(data[source + 1] * alpha + 255 * (1 - alpha));
      bytes[target + 2] = Math.round(data[source] * alpha + 255 * (1 - alpha));
    }
  }
  return new Blob([bytes], { type: "image/bmp" });
}
