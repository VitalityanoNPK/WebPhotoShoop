import { test } from "node:test";
import assert from "node:assert/strict";
import { extractColors, fillArea } from "../src/core/paint";
import { accentText, parseStyle, stylePresets } from "../src/core/workspaceStyle";
import { parseProject } from "../src/core/project";
import { comparisonCard } from "../src/core/comparison";

test("Код оформления восстанавливает только поддерживаемые параметры", () => {
  const preset = stylePresets["Морская студия"];
  assert.deepEqual(parseStyle(JSON.stringify({version: 1, ...preset, autosave: false})), preset);
  assert.throws(() => parseStyle(JSON.stringify({version: 1, ...preset, accent: "blue"})));
  assert.equal(accentText("#FFFFFF"), "#000000");
  assert.equal(accentText("#000000"), "#ffffff");
});

test("Палитра сортирует цвета по частоте и исключает прозрачные пиксели", () => {
  const pixels = Uint8ClampedArray.from([
    250, 12, 12, 255, 242, 10, 10, 255, 0, 40, 255, 255, 0, 255, 0, 0,
  ]);
  assert.deepEqual(extractColors(pixels), ["#f60b0b", "#0028ff"]);
});

test("Заливка не пересекает границу и учитывает прозрачность", () => {
  const source = [
    0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0,
    5, 5, 5, 20, 0, 0, 0, 255, 0, 0, 0, 0,
  ];
  const pixels = { width: 3, height: 2, data: Uint8ClampedArray.from(source) } as ImageData;
  assert.equal(fillArea(pixels, { x: 0, y: 0 }, [180, 90, 45, 255], 25), true);
  assert.deepEqual([...pixels.data], [
    180, 90, 45, 255, 0, 0, 0, 255, 0, 0, 0, 0,
    180, 90, 45, 255, 0, 0, 0, 255, 0, 0, 0, 0,
  ]);
  assert.equal(fillArea(pixels, { x: 0, y: 0 }, [180, 90, 45, 255]), false);
});

test("Карточка сравнения экранирует пользовательские названия", async () => {
  const frame = {
    title: '<img src=x onerror="example()">',
    png: "data:image/png;base64,",
    width: 10,
    height: 10,
  };
  const html = await comparisonCard("<Работа>", frame, [frame]).text();
  assert.match(html, /&lt;Работа&gt;/);
  assert.match(html, /&lt;img src=x onerror=&quot;example\(\)&quot;&gt;/);
  assert.doesNotMatch(html, /<img src=x/);
});

test("Проект проверяет версию, размер и свойства слоёв до декодирования", () => {
  const layer = {
    name: "Фон", visible: false, opacity: 0.4,
    png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ",
  };
  const project = { version: 1, title: "Этюд", width: 1, height: 1, active: 0, layers: [layer] };
  assert.deepEqual(parseProject(JSON.stringify(project)), project);
  for (const invalid of [
    { ...project, version: 2 },
    { ...project, width: 2 },
    { ...project, active: 1 },
    { ...project, layers: [{ ...layer, opacity: -1 }] },
    { ...project, layers: [{ ...layer, png: "https://example.com/image.png" }] },
  ]) {
    assert.throws(() => parseProject(JSON.stringify(invalid)));
  }
});
