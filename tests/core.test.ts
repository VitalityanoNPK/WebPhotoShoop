import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createLayerId,
  History,
  validateSize,
} from "../src/core/EditorDocument";
import { adjustPixels, sharpenPixels } from "../src/core/filters";
test("Отмена, повтор и новая ветка изменений", () => {
  const h = new History<string>();
  h.push("a");
  h.push("b");
  assert.equal(h.undo(), "a");
  assert.equal(h.redo(), "b");
  h.undo();
  h.push("c");
  assert.equal(h.canRedo, false);
  assert.equal(h.undo(), "a");
  assert.equal(h.undo(), undefined);
});
test("История ограничивает число снимков", () => {
  const h = new History<number>(3);
  [1, 2, 3, 4].forEach((x) => h.push(x));
  assert.deepEqual(h.entries, [2, 3, 4]);
});
test("Размеры холста проверяются до выделения памяти", () => {
  for (const [w, h] of [
    [0, 1],
    [-1, 2],
    [1.5, 2],
    [10000, 10000],
    [4097, 1],
    [1, 4097],
    [NaN, 2],
  ])
    assert.throws(() => validateSize(w, h));
  assert.doesNotThrow(() => validateSize(2000, 4000));
});
test("ID слоя работает и без crypto.randomUUID в HTTP-контексте", () => {
  const id = createLayerId({
    getRandomValues: (bytes) => {
      bytes.fill(0);
      return bytes;
    },
  });
  assert.match(
    id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
});
test("Нейтральная коррекция не меняет изображение и альфа канал", () => {
  const p = new Uint8ClampedArray([12, 100, 220, 54]);
  assert.deepEqual(
    adjustPixels(p, 0, 0, 100),
    new Uint8ClampedArray([12, 100, 220, 54]),
  );
});
test("Нулевая насыщенность даёт серый и сохраняет прозрачность", () => {
  const p = adjustPixels(new Uint8ClampedArray([255, 0, 0, 128]), 0, 0, 0);
  assert.equal(p[0], p[1]);
  assert.equal(p[1], p[2]);
  assert.equal(p[3], 128);
});
test("Яркость ограничивается диапазоном каналов", () => {
  assert.deepEqual(
    adjustPixels(new Uint8ClampedArray([200, 200, 200, 255]), 100, 0, 100),
    new Uint8ClampedArray([255, 255, 255, 255]),
  );
});
test("Резкость выделяет границу, не меняя альфа-канал", () => {
  const pixels = new Uint8ClampedArray([
    20, 20, 20, 255, 100, 100, 100, 80, 100, 100, 100, 0,
  ]);
  sharpenPixels(pixels, 3, 1, 0.5);
  assert.ok(pixels[4] > 100);
  assert.equal(pixels[7], 80);
  assert.equal(pixels[11], 0);
});
