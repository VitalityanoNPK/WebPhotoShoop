import { useCallback, useEffect, useRef, useState, PointerEvent as PE, type MouseEvent, type CSSProperties } from "react";
import {
  EditorDocument,
  History,
  Snapshot,
  MAX_SIDE,
  validateSize,
  copyCanvas,
} from "./core/EditorDocument";
import { adjustPixels, blurCanvas, sharpenPixels } from "./core/filters";
import { applyPreset, presets } from "./core/presets";
import { Account } from "./Account";
import { encodeBmp } from "./core/exportFormats";
import { extractColors, fillArea, paintShape, palettes, type Point, type Shape } from "./core/paint";
import { accentText, defaultStyle, normalizeStyle, parseStyle, stylePresets } from "./core/workspaceStyle";
import { openProject, saveProject } from "./core/project";
import { ContextMenu, type MenuItem, type MenuState } from "./ContextMenu";
import { captureFrame, comparisonCard, type ComparisonFrame } from "./core/comparison";
import { useDraft } from "./useDraft";
type Tool = "move" | "translate" | "brush" | "eraser" | "text" | "crop" | "selection" | "picker" | "fill" | Shape;
const tools: { id: Tool; icon: string; name: string; key: string }[] = [
  { id: "move", icon: "↖", name: "Просмотр", key: "V" },
  { id: "translate", icon: "✥", name: "Перемещение слоя", key: "P" },
  { id: "brush", icon: "✎", name: "Кисть", key: "B" },
  { id: "eraser", icon: "▱", name: "Ластик", key: "E" },
  { id: "text", icon: "T", name: "Текст", key: "T" },
  { id: "crop", icon: "⌗", name: "Обрезка", key: "C" },
  { id: "selection", icon: "⬚", name: "Выделение и маска", key: "M" },
  { id: "picker", icon: "◈", name: "Пипетка", key: "I" },
  { id: "fill", icon: "◩", name: "Заливка", key: "G" },
  { id: "line", icon: "╱", name: "Линия", key: "L" },
  { id: "rectangle", icon: "□", name: "Прямоугольник", key: "R" },
  { id: "ellipse", icon: "○", name: "Эллипс", key: "O" },
  { id: "gradient", icon: "◐", name: "Градиент", key: "D" },
];
const isShape = (tool: Tool): tool is Shape =>
  tool === "line" || tool === "rectangle" || tool === "ellipse" || tool === "gradient";
const settingsKey = "webphotoshoop.settings";
const staticEditor = location.protocol === "file:" || import.meta.env.VITE_STATIC_DEMO === "1";
function readSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) ?? "{}");
    return { ...normalizeStyle(saved), grid: saved?.grid === true,
      guides: saved?.guides === true, autosave: saved?.autosave !== false };
  } catch {
    return { ...defaultStyle, grid: false, guides: false, autosave: true };
  }
}
export default function App() {
  const doc = useRef<EditorDocument | null>(null),
    history = useRef(new History<Snapshot>(8)),
    canvas = useRef<HTMLCanvasElement>(null),
    viewport = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    layerInput = useRef<HTMLInputElement>(null),
    layerName = useRef<HTMLInputElement>(null);
  const [revision, bump] = useState(0),
    [tool, setTool] = useState<Tool>("move"),
    [color, setColor] = useState("#c6fa68"),
    [secondary, setSecondary] = useState("#284e76"),
    [palette, setPalette] = useState<keyof typeof palettes | "Из изображения">("Масляная мастерская"),
    [imagePalette, setImagePalette] = useState<string[]>([]),
    [styleCode, setStyleCode] = useState(""),
    [commandQuery, setCommandQuery] = useState(""),
    [focusMode, setFocusMode] = useState(false),
    [brush, setBrush] = useState<"round" | "marker" | "pencil" | "glow">("round"),
    [solid, setSolid] = useState(false),
    [tolerance, setTolerance] = useState(24),
    [settings, setSettings] = useState(readSettings),
    [size, setSize] = useState(24),
    [zoom, setZoom] = useState(0),
    [viewSize, setViewSize] = useState({ w: 0, h: 0 }),
    [welcome, setWelcome] = useState(true),
    [message, setMessage] = useState("Готово к работе"),
    [busy, setBusy] = useState(false),
    [modal, setModal] = useState<"new" | "resize" | "export" | "adjust" | "settings" | "save" | "transform" | "comparison" | "draft" | "commands" | null>(null),
    [transform, setTransform] = useState({ dx: 0, dy: 0, scale: 100, angle: 0 }),
    [before, setBefore] = useState<ComparisonFrame>(),
    [frames, setFrames] = useState<ComparisonFrame[]>([]),
    [frameName, setFrameName] = useState(""),
    [title, setTitle] = useState("Без названия"),
    [text, setText] = useState("Новый взгляд"),
    [format, setFormat] = useState("image/png"),
    [exportName, setExportName] = useState("Изображение"),
    [quality, setQuality] = useState(92),
    [exportSize, setExportSize] = useState({ w: 1200, h: 800 }),
    [keepAspect, setKeepAspect] = useState(true),
    [avifSupported, setAvifSupported] = useState(false),
    [brightness, setBrightness] = useState(0),
    [contrast, setContrast] = useState(0),
    [saturation, setSaturation] = useState(100),
    [blurRadius, setBlurRadius] = useState(6),
    [tab, setTab] = useState<"layers" | "palette" | "effects" | "history">("layers"),
    [dimensions, setDimensions] = useState({ w: 1200, h: 800 }),
    [cropBox, setCropBox] = useState({ x: 0, y: 0, w: 1200, h: 800 });
  const [error, setError] = useState("");
  const [draftRevision, setDraftRevision] = useState(0);
  const drafts = useDraft(doc, title, draftRevision, settings.autosave);
  const markDirty = () => {
    edited.current = true;
    setDraftRevision((current) => current + 1);
  };
  const [menu, setMenu] = useState<MenuState | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const resetComparison = (current: EditorDocument) => {
    setBefore(captureFrame(current, "До"));
    setFrames([]);
    setFrameName("");
  };
  const drawing = useRef(false),
    moveStart = useRef<{ id: string; point: Point } | null>(null),
    shapeStart = useRef<{ point: Point; tool: Shape } | null>(null),
    pointer = useRef<number | null>(null),
    cropStart = useRef<{ x: number; y: number } | null>(null),
    last = useRef({ x: 0, y: 0 }),
    edited = useRef(false);
  const refresh = () => {
    if (doc.current && canvas.current) doc.current.render(canvas.current);
    bump((n) => n + 1);
  };
  const commit = (label: string) => {
    history.current.push(doc.current!.snapshot(label));
    history.current.trim(
      Math.floor(
        128_000_000 /
          (doc.current!.width *
            doc.current!.height *
            doc.current!.layers.length *
            4),
      ),
    );
    markDirty();
    setWelcome(false);
    refresh();
    setMessage(label);
  };
  const safe = (action: () => void) => {
    try {
      action();
    } catch (e) {
      const msg =
        e instanceof Error
          ? e.message
          : "Действие не выполнено. Повторите попытку.";
      setMessage(msg);
      setError(msg);
    }
  };
  useEffect(() => {
    try { localStorage.setItem(settingsKey, JSON.stringify(settings)); } catch {}
  }, [settings]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setViewSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    if (viewport.current) observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    doc.current = new EditorDocument();
    history.current.clear();
    history.current.push(doc.current.snapshot("Холст создан"));
    resetComparison(doc.current);
    refresh();
  }, []);
  useEffect(() => {
    const probe = document.createElement("canvas");
    probe.width = probe.height = 1;
    probe.toBlob((blob) => setAvifSupported(blob?.type === "image/avif"), "image/avif");
  }, []);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (edited.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);
  const undo = () =>
    safe(() => {
      const s = history.current.undo();
      if (s) {
        doc.current!.restore(s);
        setCropBox({ x: 0, y: 0, w: s.width, h: s.height });
        markDirty();
        refresh();
        setMessage("Действие отменено");
      }
    });
  const redo = () =>
    safe(() => {
      const s = history.current.redo();
      if (s) {
        doc.current!.restore(s);
        setCropBox({ x: 0, y: 0, w: s.width, h: s.height });
        markDirty();
        refresh();
        setMessage("Действие повторено");
      }
    });
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (
        (e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.matches("input,textarea,select"))) ||
        busy || pointer.current !== null || menu ||
        modal ||
        document.querySelector("dialog[open]")
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyY") {
        e.preventDefault();
        redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyS") {
        e.preventDefault();
        setModal("save");
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyK") {
        e.preventDefault();
        setCommandQuery("");
        setModal("commands");
        return;
      }
      if (e.ctrlKey || e.metaKey) return;
      const t = tools.find((t) => `Key${t.key}` === e.code);
      if (t) setTool(t.id);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };
  const load = async (file?: File, asLayer = false) => {
    if (!file || busy || pointer.current !== null) return;
    if (!asLayer && edited.current && !window.confirm("Заменить текущую работу?")) {
      if (input.current) input.current.value = "";
      return;
    }
    setBusy(true);
    const projectFile = /\.wps$/i.test(file.name);
    setMessage(projectFile ? "Открываем проект…" : "Открываем изображение…");
    try {
      if (projectFile && !asLayer) {
        const project = await openProject(file);
        doc.current = project.doc;
        history.current.clear();
        history.current.push(project.doc.snapshot("Проект открыт"));
        resetComparison(project.doc);
        setCropBox({ x: 0, y: 0, w: project.doc.width, h: project.doc.height });
        setTitle(project.title);
        setZoom(0);
        setWelcome(false);
        edited.current = false;
        setDraftRevision(0);
        refresh();
        setMessage("Проект открыт. Слои доступны для редактирования.");
        return;
      }
      if (!["image/png", "image/jpeg", "image/webp", "image/bmp", "image/x-ms-bmp", "image/gif", "image/avif"].includes(file.type) &&
          !(!file.type && /\.(png|jpe?g|webp|bmp|gif|avif)$/i.test(file.name)))
        throw new Error("Выберите PNG, JPEG, WebP, BMP, GIF или AVIF.");
      if (file.size > 20 * 1024 * 1024)
        throw new Error("Файл слишком большой. Допустимо до 20 МБ.");
      const bitmap = await createImageBitmap(file);
      try {
        if (asLayer && doc.current) {
          validateSize(bitmap.width, bitmap.height);
          const current = doc.current;
          const fit = Math.min(1, current.width / bitmap.width, current.height / bitmap.height);
          const w = Math.max(1, Math.round(bitmap.width * fit));
          const h = Math.max(1, Math.round(bitmap.height * fit));
          const name = file.name.replace(/\.[^.]+$/, "").slice(0, 60) || "Изображение";
          const layer = current.addLayer(name);
          layer.canvas.getContext("2d")!.drawImage(bitmap, Math.floor((current.width - w) / 2), Math.floor((current.height - h) / 2), w, h);
          setTab("layers");
          commit("Изображение добавлено новым слоем");
          return;
        }
        const next = new EditorDocument(bitmap.width, bitmap.height);
        next.active.name = "Исходное изображение";
        next.active.canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
        doc.current = next;
        history.current.clear();
        history.current.push(next.snapshot("Изображение открыто"));
        resetComparison(next);
        setCropBox({ x: 0, y: 0, w: bitmap.width, h: bitmap.height });
        setTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 100));
        setZoom(0);
        setWelcome(false);
        edited.current = false;
        setDraftRevision(0);
        refresh();
        setMessage(`${file.type === "image/gif" ? "Первый кадр GIF открыт" : "Изображение открыто"}. Оригинал остаётся на вашем устройстве.`);
      } finally {
        bitmap.close();
      }
    } catch (e) {
      setMessage(
        e instanceof Error
          ? e.message
          : "Не удалось прочитать изображение. Возможно, файл повреждён.",
      );
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
      if (layerInput.current) layerInput.current.value = "";
    }
  };
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      if (document.querySelector("dialog[open], .overlay [role='dialog']") ||
          (event.target instanceof HTMLElement &&
            (event.target.isContentEditable || event.target.matches("input,textarea,select")))) return;
      const file = Array.from(event.clipboardData?.files ?? []).find((item) =>
        item.type.startsWith("image/"),
      );
      if (file) {
        event.preventDefault();
        void load(file);
      }
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  });
  const demo = () =>
    safe(() => {
      if (edited.current && !window.confirm("Заменить текущую работу демонстрационным холстом?")) return;
      const d = new EditorDocument(1200, 800),
        x = d.active.canvas.getContext("2d")!,
        g = x.createLinearGradient(0, 0, 1000, 800);
      g.addColorStop(0, "#d9bd9b");
      g.addColorStop(0.55, "#9b6746");
      g.addColorStop(1, "#362f30");
      x.fillStyle = g;
      x.fillRect(0, 0, 1200, 800);
      x.fillStyle = "#e8d6bd";
      x.beginPath();
      x.ellipse(570, 290, 260, 360, -0.3, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "#567260";
      x.beginPath();
      x.moveTo(0, 800);
      x.lineTo(300, 400);
      x.lineTo(550, 800);
      x.fill();
      x.fillStyle = "#293c36";
      x.beginPath();
      x.moveTo(280, 800);
      x.lineTo(810, 260);
      x.lineTo(1200, 800);
      x.fill();
      x.fillStyle = "#b58f6b";
      x.beginPath();
      x.moveTo(620, 800);
      x.lineTo(1030, 460);
      x.lineTo(1200, 800);
      x.fill();
      x.fillStyle = "#f3dfb0";
      x.beginPath();
      x.arc(880, 170, 72, 0, Math.PI * 2);
      x.fill();
      d.active.name = "Пейзаж";
      const l = d.addLayer("Надпись");
      const ctx = l.canvas.getContext("2d")!;
      ctx.fillStyle = "#fff8ed";
      ctx.font = "bold 92px Georgia";
      ctx.fillText("Тише. Ближе.", 82, 180);
      ctx.font = "22px Arial";
      ctx.fillText("КОЛЛЕКЦИЯ МОМЕНТОВ  /  2026", 86, 230);
      doc.current = d;
      setCropBox({ x: 0, y: 0, w: d.width, h: d.height });
      history.current.clear();
      history.current.push(d.snapshot("Демо открыто"));
      resetComparison(d);
      setTitle("Тёплый горизонт");
      setZoom(0);
      setWelcome(false);
      edited.current = false;
      setDraftRevision(0);
      refresh();
    });
  const restoreDraft = async () => {
    if (!drafts.draft || busy) return;
    if (edited.current && !window.confirm("Заменить текущий холст сохранённым черновиком?")) return;
    setError("");
    setBusy(true);
    try {
      const saved = await openProject(new Blob([drafts.draft.project], { type: "application/json" }));
      doc.current = saved.doc;
      history.current.clear();
      history.current.push(saved.doc.snapshot("Черновик восстановлен"));
      setCropBox({ x: 0, y: 0, w: saved.doc.width, h: saved.doc.height });
      setTitle(saved.title);
      setZoom(0);
      setWelcome(false);
      resetComparison(saved.doc);
      edited.current = true;
      setDraftRevision(0);
      drafts.dismiss();
      refresh();
      setMessage("Черновик восстановлен");
      setModal(null);
    } catch {
      setError("Не удалось открыть черновик. Текущий холст доступен для редактирования.");
    } finally { setBusy(false); }
  };
  const point = (e: PE<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * doc.current!.width) / r.width,
      y: ((e.clientY - r.top) * doc.current!.height) / r.height,
    };
  };
  const stroke = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const ctx = doc.current!.active.canvas.getContext("2d")!;
    ctx.globalCompositeOperation =
      tool === "eraser" ? "destination-out" : "source-over";
    ctx.strokeStyle = color;
    ctx.save();
    ctx.lineWidth = tool === "brush" && brush === "pencil" ? Math.max(1, size / 5) : size;
    ctx.lineCap = tool === "brush" && brush === "marker" ? "square" : "round";
    ctx.lineJoin = "round";
    if (tool === "brush" && brush === "marker") ctx.globalAlpha = 0.22;
    if (tool === "brush" && brush === "glow") {
      ctx.shadowColor = color;
      ctx.shadowBlur = size;
    }
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x + 0.01, b.y + 0.01);
    ctx.stroke();
    ctx.restore();
    ctx.globalCompositeOperation = "source-over";
    doc.current!.render(canvas.current!);
  };
  const down = (e: PE<HTMLCanvasElement>) =>
    safe(() => {
      if (busy || !doc.current || !e.isPrimary || e.button !== 0 ||
          pointer.current !== null || tool === "move") return;
      const p = point(e);
      if (tool === "picker") {
        const [r, g, b, alpha] = e.currentTarget.getContext("2d")!
          .getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1).data;
        if (!alpha) throw new Error("Выберите непрозрачный участок.");
        const hex = "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("");
        setColor(hex);
        setMessage(`Выбран цвет ${hex}`);
        return;
      }
      if (tool !== "crop" && tool !== "selection" && !doc.current.active.visible)
        throw new Error("Слой скрыт. Включите видимость, чтобы рисовать.");
      if (tool === "translate") {
        e.currentTarget.setPointerCapture(e.pointerId);
        pointer.current = e.pointerId;
        moveStart.current = { id: doc.current.activeId, point: p };
        return;
      }
      if (isShape(tool)) {
        e.currentTarget.setPointerCapture(e.pointerId);
        pointer.current = e.pointerId;
        shapeStart.current = { point: p, tool };
        return;
      }
      if (tool === "fill") {
        const ctx = doc.current.active.canvas.getContext("2d")!;
        const pixels = ctx.getImageData(0, 0, doc.current.width, doc.current.height);
        const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
        if (fillArea(pixels, p, [...rgb, 255], tolerance)) {
          ctx.putImageData(pixels, 0, 0);
          commit("Область залита цветом");
        }
        return;
      }
      if (tool === "crop" || tool === "selection") {
        const start = {
          x: Math.max(0, Math.min(doc.current.width - 1, Math.floor(p.x))),
          y: Math.max(0, Math.min(doc.current.height - 1, Math.floor(p.y))),
        };
        cropStart.current = start;
        setCropBox({ ...start, w: 1, h: 1 });
        e.currentTarget.setPointerCapture(e.pointerId);
        pointer.current = e.pointerId;
        return;
      }
      if (tool === "text") {
        const x = doc.current.active.canvas.getContext("2d")!;
        x.fillStyle = color;
        x.font = `bold ${size * 3}px Arial`;
        x.fillText(text.slice(0, 200), p.x, p.y);
        commit("Текст добавлен");
      }
      if (tool === "brush" || tool === "eraser") {
        drawing.current = true;
        last.current = p;
        e.currentTarget.setPointerCapture(e.pointerId);
        pointer.current = e.pointerId;
        stroke(p, p);
      }
    });
  const layerOffset = (event: PE<HTMLCanvasElement>, start: Point) => {
    const end = point(event);
    const { width, height } = doc.current!;
    return {
      dx: Math.max(-width, Math.min(width, Math.round(end.x - start.x))),
      dy: Math.max(-height, Math.min(height, Math.round(end.y - start.y))),
    };
  };
  const finish = (event: PE<HTMLCanvasElement>) => {
    if (event.pointerId !== pointer.current) return;
    pointer.current = null;
    cropStart.current = null;
    const moving = moveStart.current;
    moveStart.current = null;
    if (moving) {
      const { dx, dy } = layerOffset(event, moving.point);
      if (event.type === "pointerup" && (dx || dy)) {
        safe(() => {
          doc.current!.transformLayer(moving.id, dx, dy, 100, 0);
          commit("Слой перемещён");
        });
      } else refresh();
    }
    const shape = shapeStart.current;
    shapeStart.current = null;
    if (shape) {
      const end = point(event);
      if (event.type === "pointerup" && (end.x !== shape.point.x || end.y !== shape.point.y)) {
        safe(() => {
          paintShape(doc.current!.active.canvas.getContext("2d")!, shape.tool, shape.point, end, color, secondary, size, solid);
          commit(`${tools.find((item) => item.id === shape.tool)!.name} · добавлено`);
        });
      } else refresh();
    }
    if (drawing.current) {
      drawing.current = false;
      commit(tool === "eraser" ? "Ластик применён" : "Мазок кисти");
    }
  };
  const exportImage = async () => {
    setError("");
    setBusy(true);
    setMessage("Подготавливаем файл…");
    try {
      await new Promise((r) => setTimeout(r, 30));
      const c = document.createElement("canvas");
      doc.current!.render(c);
      const { w: width, h: height } = exportSize;
      validateSize(width, height);
      if (width !== c.width || height !== c.height) {
        const resized = document.createElement("canvas");
        resized.width = width;
        resized.height = height;
        resized.getContext("2d")!.drawImage(c, 0, 0, width, height);
        c.width = width;
        c.height = height;
        c.getContext("2d")!.drawImage(resized, 0, 0);
      }
      let blob: Blob;
      if (format === "image/bmp") {
        blob = encodeBmp(c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height));
      } else {
      if (format === "image/jpeg") {
        const ctx = c.getContext("2d")!;
        ctx.globalCompositeOperation = "destination-over";
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
      }
      blob = await new Promise<Blob>((resolve, reject) =>
        c.toBlob(
          (b) =>
            b ? resolve(b) : reject(new Error("Не удалось подготовить файл.")),
          format,
          quality / 100,
        ),
      );
      if (blob.type !== format)
        throw new Error(
          "Браузер не поддерживает выбранный формат. Выберите PNG.",
        );
      }
      download(
        blob,
        `${exportName.trim().replace(/[<>:"/\\|?*]/g, "_") || "Изображение"}.${format === "image/jpeg" ? "jpg" : format.split("/")[1]}`,
      );
      setMessage(`Файл готов · ${(blob.size / 1024).toFixed(0)} КБ`);
      setModal(null);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Экспорт не выполнен.";
      setMessage(message);
      setError(message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    setError("");
    if (!modal) return;
    const panel = document.querySelector<HTMLElement>(".modal");
    const focusable = () =>
      Array.from(
        panel?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)",
        ) ?? [],
      );
    const first = modal === "commands" ? panel?.querySelector("input") : focusable()[0];
    first?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const nodes = focusable(),
        first = nodes[0],
        last = nodes.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => document.removeEventListener("keydown", trap);
  }, [modal]);
  const d = doc.current;
  const scale = zoom ? zoom / 100 : Math.min(
    1,
    Math.max(1, viewSize.w) / (d?.width ?? 1200),
    Math.max(1, viewSize.h) / (d?.height ?? 800),
  );
  const displaySize = { width: (d?.width ?? 1200) * scale, height: (d?.height ?? 800) * scale };
  const showMenu = (event: MouseEvent<HTMLElement>, label: string, items: MenuItem[]) => {
    event.preventDefault();
    if (!d || busy || pointer.current !== null) return;
    const anchor = event.currentTarget;
    const bounds = anchor.getBoundingClientRect();
    const atCursor = event.type === "contextmenu" && (event.clientX !== 0 || event.clientY !== 0);
    setMenu({ label, anchor, items, x: atCursor ? event.clientX : bounds.left,
      y: atCursor ? event.clientY : bounds.bottom + 5 });
  };
  const canvasItems: MenuItem[] = [
    { label: "Вписать холст", run: () => setZoom(0) },
    { label: "Масштаб 100%", run: () => setZoom(100) },
    { label: "Открыть изображение как слой", run: () => layerInput.current?.click() },
    { label: "Карточка «До / После»", run: () => setModal("comparison") },
    { label: "Отменить действие", run: undo, disabled: !history.current.canUndo },
    { label: "Повторить действие", run: redo, disabled: !history.current.canRedo },
  ];
  const openTransform = (id: string) => {
    d!.activeId = id;
    refresh();
    setTransform({ dx: 0, dy: 0, scale: 100, angle: 0 });
    setModal("transform");
  };
  const layerItems = (id: string): MenuItem[] => {
    const index = d!.layers.findIndex((layer) => layer.id === id);
    const layer = d!.layers[index];
    return [
      { label: "Трансформировать слой", run: () => openTransform(id) },
      { label: "Переименовать", run: () => {
        d!.activeId = id;
        refresh();
        requestAnimationFrame(() => { layerName.current?.focus(); layerName.current?.select(); });
      } },
      { label: layer.visible ? "Скрыть слой" : "Показать слой", run: () => safe(() => {
        layer.visible = !layer.visible;
        commit("Видимость изменена");
      }) },
      { label: "Дублировать слой", run: () => safe(() => {
        d!.duplicateLayer(id);
        commit("Слой продублирован");
      }) },
      { label: "Объединить с нижним", disabled: !layer.visible || !d!.layers[index - 1]?.visible,
        run: () => safe(() => { d!.mergeDown(id); commit("Слои объединены"); }) },
      ...(layer.mask ? [
        { label: layer.mask.enabled ? "Выключить маску" : "Включить маску", run: () => {
          layer.mask = { ...layer.mask!, enabled: !layer.mask!.enabled };
          commit("Состояние маски изменено");
        } },
        { label: "Удалить маску", run: () => {
          layer.mask = undefined;
          commit("Маска удалена");
        } },
      ] : []),
      { label: "Очистить пиксели слоя", run: () => safe(() => {
        layer.canvas.getContext("2d")!.clearRect(0, 0, d!.width, d!.height);
        commit("Слой очищен");
      }) },
    ];
  };
  const colorItems = (paint: string): MenuItem[] => [
    { label: "Сделать основной краской", run: () => setColor(paint) },
    { label: "Сделать акцентом интерфейса", run: () => {
      setSettings((current) => ({ ...current, accent: paint }));
      setMessage("Акцент рабочего пространства обновлён");
    } },
    { label: "Сделать цветом конца градиента", run: () => {
      setSecondary(paint);
      setTool("gradient");
      setMessage(`Конечный цвет градиента: ${paint.toUpperCase()}`);
    } },
    { label: "Скопировать HEX", run: async () => {
      try {
        await navigator.clipboard.writeText(paint.toUpperCase());
        setMessage(`Скопирован цвет ${paint.toUpperCase()}`);
      } catch {
        setMessage(`Код цвета: ${paint.toUpperCase()}`);
      }
    } },
  ];
  const commandResults = [
    { label: "Показать слои", run: () => { setTab("layers"); setFocusMode(false); } },
    { label: "Открыть палитру", run: () => { setTab("palette"); setFocusMode(false); } },
    { label: "Показать эффекты", run: () => { setTab("effects"); setFocusMode(false); } },
    { label: "Показать историю", run: () => { setTab("history"); setFocusMode(false); } },
    { label: "Настройки оформления", run: () => setModal("settings") },
    { label: "Сохранить проект WPS", run: () => setModal("save") },
    { label: "Карточка «До / После»", run: () => setModal("comparison") },
    ...tools.map((entry) => ({ label: entry.name, run: () => setTool(entry.id) })),
  ].filter((entry) => entry.label.toLocaleLowerCase("ru").includes(commandQuery.trim().toLocaleLowerCase("ru")));
  const runCommand = (command: (typeof commandResults)[number]) => {
    setModal(null);
    command.run();
  };
  return (
    <div className="app" data-revision={revision} data-theme={settings.theme}
      data-surface={settings.surface} data-density={settings.density} data-motion={settings.motion}
      data-focus={focusMode} style={{ "--accent": settings.accent, "--accent-ink": accentText(settings.accent) } as CSSProperties}>
      <header>
        <div className="brand" aria-label="WebPhotoShoop">
          <span className="brand-mark" aria-hidden="true">✦</span>
          <span className="brand-word">WebPhotoShoop</span>
        </div>
        <div className="project-name">
          <strong>{title}</strong>
          <span>
            {edited.current ? "Есть несохранённые изменения" : "Локальный проект"}
          </span>
        </div>
        <div className="header-actions">
          {!staticEditor && <Account />}
          <button onClick={() => setModal("new")} disabled={busy}>
            Новый холст
          </button>
          <button onClick={() => input.current?.click()} disabled={busy}>
            Открыть
          </button>
          <button onClick={() => setModal("save")} disabled={!d || busy}>Сохранить проект</button>
          <button
            className="primary"
            onClick={() => {
              if (!d) return;
              setExportName(title);
              setExportSize({ w: d.width, h: d.height });
              setModal("export");
            }}
            disabled={busy}
          >
            Экспорт <span>↗</span>
          </button>
          <button aria-label="Найти инструмент или команду" title="Найти инструмент или команду (Ctrl+K)" disabled={busy}
            onClick={() => { setCommandQuery(""); setModal("commands"); }}>⌕</button>
          <button className="settings-button" aria-label="Настройки" title="Настройки" onClick={() => setModal("settings")}>⚙</button>
        </div>
      </header>
      {drafts.pending && drafts.draft && (
        <div className="draft-banner" role="region" aria-label="Восстановление работы">
          <span>Есть черновик <strong>{drafts.draft.title || "Без названия"}</strong></span>
          <button disabled={busy} onClick={() => setModal("draft")}>Открыть черновик</button>
          <button disabled={busy} onClick={drafts.dismiss}>Продолжить текущую работу</button>
        </div>
      )}
      <div className="options">
        <div>
          <span className="eyebrow">ИНСТРУМЕНТ</span>{" "}
          <strong>{tools.find((t) => t.id === tool)?.name}</strong>
        </div>
        {["brush", "eraser", "text", "line", "rectangle", "ellipse"].includes(tool) && <label>
          Размер{" "}
          <input
            aria-label="Размер инструмента"
            type="range"
            min="1"
            max="100"
            value={size}
            onChange={(e) => setSize(+e.target.value)}
          />
          <b>{size} px</b>
        </label>}
        {!["move", "translate", "eraser", "crop", "selection"].includes(tool) && <label className="color-label">
          Цвет{" "}
          <input
            aria-label="Цвет"
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
        </label>}
        {tool === "brush" && (
          <label>Кисть
            <select value={brush} onChange={(e) => setBrush(e.target.value as typeof brush)}>
              <option value="round">Круглая</option>
              <option value="pencil">Карандаш</option>
              <option value="marker">Маркер</option>
              <option value="glow">Свечение</option>
            </select>
          </label>
        )}
        {tool === "fill" && <label>Допуск
          <input type="range" min="0" max="120" value={tolerance} onChange={(e) => setTolerance(+e.target.value)} />
          <output>{tolerance}</output>
        </label>}
        {(tool === "rectangle" || tool === "ellipse") && <label>
          <input type="checkbox" checked={solid} onChange={(e) => setSolid(e.target.checked)} /> Залитая фигура
        </label>}
        {tool === "gradient" && <div className="gradient-options">
          <label>Конечный цвет
            <input type="color" value={secondary} onChange={(e) => setSecondary(e.target.value)} />
          </label>
          <button type="button" onClick={() => { setColor(secondary); setSecondary(color); }}>Поменять цвета</button>
        </div>}
        {tool === "text" && (
          <input
            aria-label="Текст надписи"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={200}
          />
        )}
        <div className="history-buttons">
          <button
            aria-label="Отменить"
            title="Ctrl+Z"
            disabled={!history.current.canUndo || busy}
            onClick={undo}
          >
            ↶
          </button>
          <button
            aria-label="Повторить"
            title="Ctrl+Shift+Z"
            disabled={!history.current.canRedo || busy}
            onClick={redo}
          >
            ↷
          </button>
        </div>
      </div>
      <div className="workspace">
        <nav className="toolbar" aria-label="Инструменты">
          {tools.map((t) => (
            <button
              aria-label={t.name}
              title={`${t.name} (${t.key})`}
              className={tool === t.id ? "active" : ""}
              aria-pressed={tool === t.id}
              onClick={() => setTool(t.id)}
              key={t.id}
            >
              {t.icon}
            </button>
          ))}
          <div className="divider" />
          <button
            aria-label="Повернуть на 90 градусов"
            title="Повернуть холст"
            disabled={busy}
            onClick={() =>
              safe(() => {
                d!.rotate();
                setCropBox({ x: 0, y: 0, w: d!.width, h: d!.height });
                commit("Холст повёрнут");
              })
            }
          >
            ⟳
          </button>
          <button
            aria-label="Коррекция"
            title="Яркость и цвет"
            disabled={busy}
            onClick={() => {
              setBrightness(0);
              setContrast(0);
              setSaturation(100);
              setModal("adjust");
            }}
          >
            ☼
          </button>
          <button
            aria-label="Изменить размер холста"
            title="Изменить размер холста"
            disabled={!d || busy}
            onClick={() => {
              setDimensions({ w: d!.width, h: d!.height });
              setModal("resize");
            }}
          >
            ⤢
          </button>
        </nav>
        <main
          className="stage"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!busy) void load(e.dataTransfer.files[0]);
          }}
        >
          <div className="stage-top">
            <span>
              {title} <span className="muted">/ RGB · 8 бит</span>
            </span>
            <div className="stage-actions">
              <button onClick={() => setFocusMode(!focusMode)} aria-pressed={focusMode}>{focusMode ? "Показать панели" : "Фокус"}</button>
              <button onClick={demo} disabled={busy}>Открыть демо ↗</button>
              <button aria-label="Действия с холстом" aria-haspopup="menu" disabled={busy}
                onClick={(event) => showMenu(event, "Действия с холстом", canvasItems)}>⋯</button>
            </div>
          </div>
          <div className="canvas-scroll" ref={viewport} data-grid={settings.grid}>
            <canvas
              ref={canvas}
              tabIndex={0}
              aria-label="Холст"
              onContextMenu={(event) => showMenu(event, "Действия с холстом", canvasItems)}
              style={{
                ...displaySize,
                cursor: tool === "move" ? "default" : tool === "translate" ? "move" : "crosshair",
              }}
              onPointerDown={down}
              onPointerMove={(e) => {
                if (e.pointerId !== pointer.current) return;
                if (moveStart.current && d) {
                  d.render(e.currentTarget, { id: moveStart.current.id, ...layerOffset(e, moveStart.current.point) });
                  return;
                }
                if (shapeStart.current && d) {
                  const shape = shapeStart.current;
                  d.render(e.currentTarget);
                  paintShape(e.currentTarget.getContext("2d")!, shape.tool, shape.point, point(e), color, secondary, size, solid);
                  return;
                }
                if (cropStart.current && d) {
                  const p = point(e),
                    start = cropStart.current,
                    x = Math.max(
                      0,
                      Math.min(d.width - 1, Math.floor(Math.min(start.x, p.x))),
                    ),
                    y = Math.max(
                      0,
                      Math.min(
                        d.height - 1,
                        Math.floor(Math.min(start.y, p.y)),
                      ),
                    ),
                    right = Math.max(
                      x + 1,
                      Math.min(d.width, Math.ceil(Math.max(start.x, p.x))),
                    ),
                    bottom = Math.max(
                      y + 1,
                      Math.min(d.height, Math.ceil(Math.max(start.y, p.y))),
                    );
                  setCropBox({ x, y, w: right - x, h: bottom - y });
                  return;
                }
                if (drawing.current) {
                  const p = point(e);
                  stroke(last.current, p);
                  last.current = p;
                }
              }}
              onPointerUp={finish}
              onPointerCancel={finish}
              onLostPointerCapture={finish}
            />
            {settings.guides && <div className="canvas-guides" style={displaySize} aria-hidden="true" />}
            {(tool === "crop" || tool === "selection") && d && (
              <div
                className="crop-overlay"
                aria-hidden="true"
                style={displaySize}
              >
                <div
                  className="crop-window"
                  style={{
                    left: `${(cropBox.x / d.width) * 100}%`,
                    top: `${(cropBox.y / d.height) * 100}%`,
                    width: `${(cropBox.w / d.width) * 100}%`,
                    height: `${(cropBox.h / d.height) * 100}%`,
                  }}
                />
              </div>
            )}
            {welcome && (
                <div className="welcome">
                  <span className="welcome-mark">✳</span>
                  <h1>Место для нового взгляда</h1>
                  <p>
                    Перетащите фотографию сюда
                    <br />
                    или начните с чистого холста
                  </p>
                  <button
                    className="primary"
                    onClick={() => input.current?.click()}
                    disabled={busy}
                  >
                    Открыть изображение
                  </button>
                  <button onClick={demo} disabled={busy}>
                    Попробовать на демо
                  </button>
                  <small>PNG, JPEG, WebP, BMP, GIF, AVIF · до 20 МБ</small>
                </div>
              )}
          </div>
          <div className="stage-bottom">
            <span>
              {d?.width} × {d?.height} px
            </span>
            <label>
              Масштаб{" "}
              <select
                aria-label="Масштаб"
                value={zoom}
                onChange={(e) => setZoom(+e.target.value)}
              >
                <option value={0}>Вписать</option>
                {[25, 50, 60, 75, 100, 125, 200]
                  .sort((a, b) => a - b)
                  .map((z) => (
                    <option key={z} value={z}>
                      {z}%
                    </option>
                  ))}
              </select>
            </label>
          </div>
        </main>
        <aside className="inspector">
          <nav className="tabs inspector-tabs" aria-label="Панели редактора">
            {([["layers","Слои"],["palette","Палитра"],["effects","Эффекты"],["history","История"]] as const).map(([id,label]) => (
              <button key={id} type="button" aria-pressed={tab === id}
                className={tab === id ? "selected" : ""} onClick={() => setTab(id)}>{label}</button>
            ))}
          </nav>
          {tab === "palette" && <section className="properties palette-panel inspector-panel" aria-label="Художественная палитра">
            <div className="palette-heading">
              <h2>Палитра</h2>
              <label className="selected-paint">
                <input aria-label="Текущая краска" type="color" value={color} onChange={(e) => setColor(e.target.value)} />
                <span>{color.toUpperCase()}</span>
              </label>
              <button className="more-button" aria-label="Действия с текущей краской" aria-haspopup="menu"
                onClick={(event) => showMenu(event, "Действия с краской", colorItems(color))}>⋯</button>
            </div>
            <select aria-label="Художественная палитра" value={palette} onChange={(e) => setPalette(e.target.value as typeof palette)}>
              {Object.keys(palettes).map((name) => <option key={name}>{name}</option>)}
              {imagePalette.length > 0 && <option>Из изображения</option>}
            </select>
            <button className="sample-palette" disabled={busy || !d} onClick={() => safe(() => {
              const sample = document.createElement("canvas");
              const ratio = Math.min(1, 96 / Math.max(d!.width, d!.height));
              sample.width = Math.max(1, Math.round(d!.width * ratio));
              sample.height = Math.max(1, Math.round(d!.height * ratio));
              const ctx = sample.getContext("2d")!;
              ctx.drawImage(canvas.current!, 0, 0, sample.width, sample.height);
              const colors = extractColors(ctx.getImageData(0, 0, sample.width, sample.height).data);
              if (!colors.length) throw new Error("На холсте нет видимых цветов.");
              setImagePalette(colors);
              setPalette("Из изображения");
              setColor(colors[0]);
              setMessage("Палитра собрана из видимого изображения");
            })}>Палитра из изображения</button>
            <div className="swatches">
              {(palette === "Из изображения" ? imagePalette : palettes[palette]).map((paint) => (
                <button key={paint} style={{ backgroundColor: paint }} title={paint}
                  aria-label={`Выбрать краску ${paint}`} aria-pressed={paint === color}
                  onContextMenu={(event) => showMenu(event, "Действия с краской", colorItems(paint))}
                  onClick={() => setColor(paint)} />
              ))}
            </div>
          </section>}
          {tab === "effects" && <section className="properties effects-panel inspector-panel" aria-label="Фильтры и эффекты">
            <div className="details-body">
            <div className="preset-buttons">
              {presets.map((preset) => (
                <button
                  key={preset.id}
                  disabled={busy}
                  onClick={() =>
                    safe(() => {
                      const ctx = d!.active.canvas.getContext("2d")!;
                      const pixels = ctx.getImageData(
                        0,
                        0,
                        d!.width,
                        d!.height,
                      );
                      applyPreset(pixels.data, preset.id);
                      ctx.putImageData(pixels, 0, 0);
                      commit(`Эффект: ${preset.name}`);
                    })
                  }
                >
                  {preset.name}
                </button>
              ))}
            </div>
            <label>
              Размытие <output>{blurRadius} px</output>
              <input
                aria-label="Сила размытия"
                type="range"
                min="1"
                max="30"
                value={blurRadius}
                onChange={(e) => setBlurRadius(+e.target.value)}
              />
            </label>
            <div className="preset-buttons filter-actions">
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setMessage("Размываем слой…");
                  await new Promise((r) => setTimeout(r, 20));
                  safe(() => {
                    d!.active.canvas = blurCanvas(d!.active.canvas, blurRadius);
                    commit(`Размытие ${blurRadius} px применено`);
                  });
                  setBusy(false);
                }}
              >
                Применить размытие
              </button>
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setMessage("Повышаем резкость…");
                  await new Promise((r) => setTimeout(r, 20));
                  safe(() => {
                    const c = copyCanvas(d!.active.canvas),
                      ctx = c.getContext("2d")!,
                      pixels = ctx.getImageData(0, 0, c.width, c.height);
                    sharpenPixels(pixels.data, c.width, c.height);
                    ctx.putImageData(pixels, 0, 0);
                    d!.active.canvas = c;
                    commit("Резкость повышена");
                  });
                  setBusy(false);
                }}
              >
                Резкость
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  safe(() => {
                    d!.flip("horizontal");
                    commit("Отражено по горизонтали");
                  })
                }
              >
                Отразить ↔
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  safe(() => {
                    d!.flip("vertical");
                    commit("Отражено по вертикали");
                  })
                }
              >
                Отразить ↕
              </button>
            </div>
            </div>
          </section>}
          {tab === "layers" && (
            <section className="inspector-panel" aria-label="Слои документа">
              <div className="layer-list">
                {d &&
                  [...d.layers].reverse().map((l) => (
                    <div
                      className={`layer ${l.id === d.activeId ? "selected" : ""}`}
                      key={l.id}
                      tabIndex={-1}
                      onContextMenu={(event) => showMenu(event, "Действия со слоем", layerItems(l.id))}
                    >
                      <button
                        aria-label={`Видимость ${l.name}`}
                        onClick={() =>
                          safe(() => {
                            l.visible = !l.visible;
                            commit("Видимость изменена");
                          })
                        }
                      >
                        {l.visible ? "◉" : "○"}
                      </button>
                      <button
                        className="layer-name"
                        onClick={() => {
                          d.activeId = l.id;
                          refresh();
                        }}
                      >
                        <span className="layer-thumb">▧</span>
                        <span>
                          {l.name}
                          <small>
                            {l.id === d.activeId
                              ? "Активный слой"
                              : "Растровый слой"}
                            {l.mask && (l.mask.enabled ? " · маска" : " · маска выкл.")}
                          </small>
                        </span>
                      </button>
                      <button className="more-button" aria-label={`Действия со слоем ${l.name}`} aria-haspopup="menu"
                        disabled={busy} onClick={(event) => showMenu(event, "Действия со слоем", layerItems(l.id))}>⋯</button>
                    </div>
                  ))}
              </div>
              <div className="layer-actions">
                <button
                  onClick={() =>
                    safe(() => {
                      d!.addLayer(`Слой ${d!.layers.length + 1}`);
                      commit("Слой добавлен");
                    })
                  }
                >
                  ＋ Добавить слой
                </button>
                <button
                  aria-label="Дублировать слой"
                  title="Дублировать слой"
                  onClick={() => safe(() => {
                    d!.duplicateLayer();
                    commit("Слой продублирован");
                  })}
                >
                  ▣
                </button>
                <button
                  aria-label="Удалить слой"
                  disabled={!d || d.layers.length === 1}
                  onClick={() =>
                    safe(() => {
                      d!.removeLayer(d!.activeId);
                      commit("Слой удалён");
                    })
                  }
                >
                  ⌫
                </button>
              </div>
              <div className="properties">
                <span className="eyebrow">СВОЙСТВА СЛОЯ</span>
                <div className="row"><button disabled={!d || busy}
                  onClick={() => openTransform(d!.activeId)}>Трансформация слоя</button></div>
                <label>
                  Название{" "}
                  <input
                    ref={layerName}
                    aria-label="Название слоя"
                    key={`${d?.activeId}:${d?.active.name}`}
                    defaultValue={d?.active.name ?? ""}
                    maxLength={60}
                    onBlur={(e) =>
                      safe(() => {
                        if (d && e.target.value.trim() !== d.active.name) {
                          d.active.name = e.target.value.trim() || "Слой";
                          commit("Слой переименован");
                        }
                      })
                    }
                  />
                </label>
                <label>
                  Непрозрачность{" "}
                  <output>{Math.round((d?.active.opacity ?? 1) * 100)}%</output>
                  <input
                    aria-label="Непрозрачность"
                    type="range"
                    min="0"
                    max="100"
                    value={(d?.active.opacity ?? 1) * 100}
                    onChange={(e) => {
                      if (d) {
                        d.active.opacity = +e.target.value / 100;
                        refresh();
                      }
                    }}
                    onPointerUp={() => commit("Непрозрачность изменена")}
                    onKeyUp={() => commit("Непрозрачность изменена")}
                  />
                </label>
                <div className="row">
                  <button
                    disabled={!d || d.active === d.layers.at(-1)}
                    onClick={() =>
                      safe(() => {
                        d!.moveLayer(d!.activeId, 1);
                        commit("Порядок слоёв изменён");
                      })
                    }
                  >
                    ↑ Выше
                  </button>
                  <button
                    disabled={!d || d.active === d.layers[0]}
                    onClick={() =>
                      safe(() => {
                        d!.moveLayer(d!.activeId, -1);
                        commit("Порядок слоёв изменён");
                      })
                    }
                  >
                    ↓ Ниже
                  </button>
                </div>
              </div>
            </section>
          )}
          {tab === "history" && (
            <ol className="history-list inspector-panel">
              {history.current.entries.map((s, i) => (
                <li key={i}>
                  <span>↳</span>
                  {s.label}
                </li>
              ))}
            </ol>
          )}
          {(tool === "crop" || tool === "selection") && (
            <div className="properties crop-properties">
              <span className="eyebrow">{tool === "crop" ? "ОБРЕЗКА В ПИКСЕЛЯХ" : "ВЫДЕЛЕНИЕ В ПИКСЕЛЯХ"}</span>
              {(["x", "y", "w", "h"] as const).map((k) => (
                <label key={k}>
                  {{ x: "Слева", y: "Сверху", w: "Ширина", h: "Высота" }[k]}
                  <input
                    type="number"
                    min={k === "x" || k === "y" ? 0 : 1}
                    max={
                      k === "x"
                        ? d!.width - 1
                        : k === "y"
                          ? d!.height - 1
                          : k === "w"
                            ? d!.width - cropBox.x
                            : d!.height - cropBox.y
                    }
                    value={cropBox[k]}
                    onChange={(e) =>
                      setCropBox({ ...cropBox, [k]: +e.target.value })
                    }
                  />
                </label>
              ))}
              {tool === "selection" ? (
                <div className="preset-buttons">
                  {[false, true].map((inverted) => (
                    <button className={inverted ? "" : "primary"} key={String(inverted)}
                      onClick={() => safe(() => {
                        d!.maskSelection(cropBox.x, cropBox.y, cropBox.w, cropBox.h, inverted);
                        commit("Маска создана");
                      })}>{inverted ? "Скрыть выделенное" : "Оставить выделенное"}</button>
                  ))}
                </div>
              ) : <button
                className="primary"
                onClick={() =>
                  safe(() => {
                    d!.crop(cropBox.x, cropBox.y, cropBox.w, cropBox.h);
                    setCropBox({ x: 0, y: 0, w: d!.width, h: d!.height });
                    commit("Изображение обрезано");
                  })
                }
              >
                Применить обрезку
              </button>}
            </div>
          )}
          <div className="tip">
            <span>✦</span>
            <strong>Ваш оригинал в безопасности</strong>
            <p>
              Редактирование происходит в браузере. Фотографии не отправляются
              на сервер.
            </p>
          </div>
        </aside>
      </div>
      <footer>
        <span role="status" aria-live="polite" className={busy ? "busy" : ""}>
          <span key={message} className="status-message">{busy ? "◌" : "●"} {message}</span>
        </span>
        <span>
          {settings.autosave && drafts.status ? drafts.status : "WebPhotoShoop"}
        </span>
      </footer>
      <input
        hidden
        ref={input}
        type="file"
        accept=".wps,image/png,image/jpeg,image/webp,image/bmp,image/x-ms-bmp,image/gif,image/avif"
        onChange={(e) => void load(e.target.files?.[0])}
      />
      <input hidden ref={layerInput} type="file" accept="image/*"
        onChange={(event) => void load(event.target.files?.[0], true)} />
      {menu && <ContextMenu menu={menu} close={closeMenu} />}
      {modal && (
        <div
          className="overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setModal(null);
          }}
        >
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialog-title"
            onKeyDown={(e) => {
              if (e.key === "Escape" && !busy) setModal(null);
            }}
          >
            <div className="modal-heading">
              <span className="eyebrow">WEBPHOTOSHOOP</span>
              <button
                aria-label="Закрыть"
                disabled={busy}
                onClick={() => setModal(null)}
              >
                ×
              </button>
            </div>
            <h2 id="dialog-title">
              {modal === "new"
                ? "Начнём с чистого холста"
                : modal === "resize"
                  ? "Изменить размер холста"
                : modal === "settings"
                  ? "Настройки редактора"
                : modal === "save"
                  ? "Сохранить многослойный проект"
                : modal === "transform"
                  ? "Трансформация слоя"
                : modal === "comparison"
                  ? "Карточка «До / После»"
                : modal === "draft"
                  ? "Локальный черновик"
                : modal === "commands"
                  ? "Поиск инструментов и команд"
                : modal === "export"
                  ? "Готово к публикации"
                  : "Свет и цвет"}
            </h2>
            {error && (
              <p role="alert" className="notice">
                {error}
              </p>
            )}
            {modal === "commands" ? (
              <>
                <label>Название инструмента или команды
                  <input value={commandQuery} onChange={(event) => setCommandQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && commandResults[0]) runCommand(commandResults[0]);
                    }} />
                </label>
                <div className="command-results">
                  {commandResults.map((item) => <button key={item.label} onClick={() => runCommand(item)}>{item.label}</button>)}
                  {commandResults.length === 0 && <p role="status">Ничего не найдено</p>}
                </div>
              </>
            ) : modal === "draft" ? (
              <>
                <p>{drafts.draft?.title || "Без названия"}</p>
                {drafts.draft && <p>Сохранён {new Intl.DateTimeFormat("ru", {
                  dateStyle: "short", timeStyle: "short",
                }).format(drafts.draft.updatedAt)}.</p>}
                <p>Черновик хранится в текущем профиле браузера. Для переноса работы скачайте проект .wps.</p>
                <button className="primary wide" disabled={!drafts.draft || busy}
                  onClick={() => void restoreDraft()}>Восстановить черновик</button>
                <div className="row"><button disabled={!drafts.draft || busy} onClick={async () => {
                  if (!window.confirm("Удалить сохранённый черновик из этого браузера?")) return;
                  setDraftRevision(0);
                  setBusy(true);
                  try {
                    if (await drafts.remove()) {
                      setMessage("Черновик удалён");
                      setModal(null);
                    } else setError("В другой вкладке появился новый черновик. Откройте его или подтвердите удаление снова.");
                  } catch { setError("Не удалось удалить черновик."); }
                  finally { setBusy(false); }
                }}>Удалить черновик</button></div>
              </>
            ) : modal === "transform" ? (
              <>
                <p>Поворот и масштабирование выполняются относительно центра холста. Пиксели, вышедшие за границы, обрезаются. Действие можно отменить.</p>
                {([
                  ["dx", "Смещение X, px", -(d?.width ?? 0), d?.width ?? 0],
                  ["dy", "Смещение Y, px", -(d?.height ?? 0), d?.height ?? 0],
                  ["scale", "Масштаб, %", 5, 400],
                  ["angle", "Поворот, °", -360, 360],
                ] as const).map(([key, label, min, max]) => (
                  <label key={key}>{label}<input type="number" min={min} max={max}
                    value={transform[key]} onChange={(e) => setTransform({ ...transform, [key]: +e.target.value })} /></label>
                ))}
                <button className="primary wide" onClick={() => safe(() => {
                  d!.transformLayer(d!.activeId, transform.dx, transform.dy, transform.scale, transform.angle);
                  commit("Слой трансформирован");
                  setModal(null);
                })}>Применить трансформацию</button>
              </>
            ) : modal === "comparison" ? (
              <>
                <p>Исходный кадр берётся из начала работы. Добавьте до пяти этапов, которые хотите показать. При скачивании карточка автоматически добавит текущий результат.</p>
                <button onClick={() => safe(() => {
                  setBefore(captureFrame(d!, "До"));
                  setMessage("Кадр «До» обновлён");
                })}>Использовать текущий вид как «До»</button>
                {before && <img className="comparison-thumb" src={before.png} alt="Кадр «До»" />}
                <label>Название этапа<input maxLength={70} value={frameName} onChange={(e) => setFrameName(e.target.value)} /></label>
                <button disabled={frames.length >= 5} onClick={() => safe(() => {
                  setFrames([...frames, captureFrame(d!, frameName.trim() || `Этап ${frames.length + 1}`)]);
                  setFrameName("");
                })}>Добавить текущий этап</button>
                {frames.length > 0 && <ul className="comparison-frames">{frames.map((frame, i) => (
                  <li key={i}><span>{frame.title}</span><button aria-label={`Убрать этап ${i + 1}`}
                    onClick={() => setFrames(frames.filter((_, index) => index !== i))}>×</button></li>
                ))}</ul>}
                <button className="primary wide" disabled={!before} onClick={() => safe(() => {
                  const after = captureFrame(d!, "После");
                  const name = title.trim() || "Сравнение";
                  download(comparisonCard(name, before!, [after, ...frames]), `${name.replace(/[<>:"/\\|?*]/g, "_")}-сравнение.html`);
                  setMessage("Карточка «До / После» готова");
                  setModal(null);
                })}>Скачать HTML-карточку</button>
              </>
            ) : modal === "settings" ? (
              <>
                <label>Оформление
                  <select aria-label="Оформление" value={settings.theme} onChange={(e) => setSettings({ ...settings, theme: e.target.value as typeof settings.theme })}>
                    <option value="dark">Тёмное</option>
                    <option value="light">Светлое</option>
                  </select>
                </label>
                <div className="style-presets" aria-label="Готовые стили рабочего пространства">
                  {Object.entries(stylePresets).map(([name, preset]) => (
                    <button key={name} onClick={() => setSettings({ ...settings, ...preset })}>
                      <span style={{ backgroundColor: preset.accent }} aria-hidden="true" />{name}
                    </button>
                  ))}
                </div>
                <div className="style-fields">
                  <label>Акцент интерфейса<input type="color" value={settings.accent}
                    onChange={(e) => setSettings({ ...settings, accent: e.target.value })} /></label>
                  <label>Фон студии<select aria-label="Фон студии" value={settings.surface} onChange={(e) => setSettings({ ...settings, surface: e.target.value as typeof settings.surface })}>
                    <option value="dusk">Сумерки</option><option value="lagoon">Лагуна</option>
                    <option value="sand">Песок</option><option value="graphite">Графит</option>
                  </select></label>
                  <label>Плотность<select aria-label="Плотность" value={settings.density} onChange={(e) => setSettings({ ...settings, density: e.target.value as typeof settings.density })}>
                    <option value="comfortable">Обычная</option><option value="compact">Компактная</option>
                  </select></label>
                </div>
                <label className="inline-check"><input type="checkbox" checked={settings.motion}
                  onChange={(e) => setSettings({ ...settings, motion: e.target.checked })} /> Анимации интерфейса</label>
                <label className="inline-check"><input type="checkbox" checked={settings.grid}
                  onChange={(e) => setSettings({ ...settings, grid: e.target.checked })} /> Сетка рабочей области</label>
                <label className="inline-check"><input type="checkbox" checked={settings.guides}
                  onChange={(e) => setSettings({ ...settings, guides: e.target.checked })} /> Направляющие по центру холста</label>
                <label className="inline-check"><input type="checkbox" checked={settings.autosave}
                  onChange={(e) => setSettings({ ...settings, autosave: e.target.checked })} /> Автосохранение в этом браузере</label>
                {drafts.draft && <p><button disabled={busy} onClick={() => setModal("draft")}>Открыть последний черновик</button></p>}
                <details className="style-transfer">
                  <summary>Поделиться стилем</summary>
                  <label>Код стиля<textarea value={styleCode} maxLength={2000}
                    onChange={(e) => setStyleCode(e.target.value)} rows={4} /></label>
                  <div className="row">
                    <button onClick={() => {
                      setError("");
                      setStyleCode(JSON.stringify({ version: 1, ...normalizeStyle(settings) }, null, 2));
                    }}>Получить код</button>
                    <button onClick={() => safe(() => {
                      setSettings({ ...settings, ...parseStyle(styleCode) });
                      setError("");
                    })}>Применить код</button>
                  </div>
                </details>
                <button className="primary wide" onClick={() => setModal(null)}>Готово</button>
              </>
            ) : modal === "save" ? (
              <>
                <p>Файл .wps хранит пиксели, имена, порядок, видимость и непрозрачность всех слоёв. Чтобы продолжить работу, выберите «Открыть» и укажите этот файл.</p>
                <label>Название проекта
                  <input value={title} maxLength={100} onChange={(e) => {
                    setTitle(e.target.value);
                    markDirty();
                  }} />
                </label>
                <button className="primary wide" onClick={() => safe(() => {
                  const name = title.trim() || "Без названия";
                  const blob = saveProject(d!, name);
                  download(blob, `${name.replace(/[<>:"/\\|?*]/g, "_")}.wps`);
                  setTitle(name);
                  edited.current = false;
                  setMessage("Файл проекта подготовлен к скачиванию");
                  setModal(null);
                })}>Скачать проект .wps</button>
              </>
            ) : modal === "new" || modal === "resize" ? (
              <>
                <p>До {MAX_SIDE} px по каждой стороне и до 8 Мп. {modal === "resize" && "Все слои масштабируются вместе с холстом."}</p>
                <label>
                  Ширина, px
                  <input
                    autoFocus
                    type="number"
                    min="1"
                    max={MAX_SIDE}
                    value={dimensions.w}
                    onChange={(e) =>
                      setDimensions({ ...dimensions, w: +e.target.value })
                    }
                  />
                </label>
                <label>
                  Высота, px
                  <input
                    type="number"
                    min="1"
                    max={MAX_SIDE}
                    value={dimensions.h}
                    onChange={(e) =>
                      setDimensions({ ...dimensions, h: +e.target.value })
                    }
                  />
                </label>
                {modal === "new" && edited.current && <p className="notice">
                  Создание нового холста заменит текущую работу. Сначала
                  экспортируйте нужный результат.
                </p>}
                <button
                  className="primary wide"
                  onClick={() =>
                    safe(() => {
                      if (modal === "resize" && d) {
                        d.resize(dimensions.w, dimensions.h);
                        setCropBox({ x: 0, y: 0, w: d.width, h: d.height });
                        commit("Размер холста изменён");
                        setModal(null);
                        return;
                      }
                      doc.current = new EditorDocument(
                        dimensions.w,
                        dimensions.h,
                      );
                      history.current.clear();
                      history.current.push(
                        doc.current.snapshot("Холст создан"),
                      );
                      resetComparison(doc.current);
                      setCropBox({
                        x: 0,
                        y: 0,
                        w: doc.current.width,
                        h: doc.current.height,
                      });
                      setTitle("Без названия");
                      setZoom(0);
                      setWelcome(false);
                      setMessage("Холст создан");
                      edited.current = false;
                      setDraftRevision(0);
                      refresh();
                      setModal(null);
                    })
                  }
                >
                  {modal === "resize" ? "Изменить размер" : "Создать холст"}
                </button>
              </>
            ) : modal === "export" ? (
              <>
                <button onClick={() => setModal("comparison")}>Сделать карточку «До / После»</button>
                <p>
                  Выберите формат и размеры файла. JPEG и WebP уменьшаются при снижении качества; GIF импортируется как один кадр.
                  Скрытые слои не попадут в файл.
                </p>
                <label>
                  Имя файла
                  <input
                    autoFocus
                    value={exportName}
                    maxLength={100}
                    onChange={(e) => setExportName(e.target.value)}
                  />
                </label>
                <label>
                  Формат
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value)}
                  >
                    <option value="image/png">PNG — прозрачный фон</option>
                    <option value="image/jpeg">JPEG — белый фон</option>
                    <option value="image/webp">WebP — компактный файл</option>
                    <option value="image/bmp">BMP — без потерь</option>
                    {avifSupported && <option value="image/avif">AVIF — компактный файл</option>}
                  </select>
                </label>
                <label>
                  Качество / сжатие {quality}%
                  <input
                    disabled={["image/png", "image/bmp"].includes(format)}
                    type="range"
                    min="10"
                    max="100"
                    value={quality}
                    onChange={(e) => setQuality(+e.target.value)}
                  />
                </label>
                <div className="export-meta">Размер при экспорте · до {MAX_SIDE} px на сторону и до 8 Мп</div>
                <div className="dimension-fields">
                  <label>Ширина<input type="number" min="1" max={MAX_SIDE} value={exportSize.w} onChange={(e) => { const w = +e.target.value; setExportSize({ w, h: keepAspect && d ? Math.max(1, Math.round(w * d.height / d.width)) : exportSize.h }); }} /></label>
                  <button type="button" className={keepAspect ? "active" : ""} aria-label="Сохранять пропорции" title="Сохранять пропорции" onClick={() => setKeepAspect(!keepAspect)}>⛓</button>
                  <label>Высота<input type="number" min="1" max={MAX_SIDE} value={exportSize.h} onChange={(e) => { const h = +e.target.value; setExportSize({ h, w: keepAspect && d ? Math.max(1, Math.round(h * d.width / d.height)) : exportSize.w }); }} /></label>
                </div>
                <div className="export-meta">
                  {d?.width} × {d?.height} px ·{" "}
                  {d?.layers.filter((l) => l.visible).length} видимых слоёв
                </div>
                <button
                  className="primary wide"
                  disabled={busy}
                  onClick={() => void exportImage()}
                >
                  {busy ? "Подготавливаем…" : "Скачать изображение ↗"}
                </button>
              </>
            ) : (
              <>
                <p>
                  Коррекция применяется к активному слою. Изменение можно
                  отменить.
                </p>
                {[
                  {
                    name: "Яркость",
                    value: brightness,
                    set: setBrightness,
                    min: -100,
                    max: 100,
                  },
                  {
                    name: "Контраст",
                    value: contrast,
                    set: setContrast,
                    min: -100,
                    max: 100,
                  },
                  {
                    name: "Насыщенность",
                    value: saturation,
                    set: setSaturation,
                    min: 0,
                    max: 200,
                  },
                ].map((s) => (
                  <label key={s.name}>
                    {s.name} <output>{s.value}</output>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      value={s.value}
                      onChange={(e) => s.set(+e.target.value)}
                    />
                  </label>
                ))}
                <button
                  className="primary wide"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setMessage("Применяем коррекцию…");
                    await new Promise((r) => setTimeout(r, 30));
                    safe(() => {
                      const c = copyCanvas(d!.active.canvas),
                        x = c.getContext("2d")!,
                        pixels = x.getImageData(0, 0, c.width, c.height);
                      adjustPixels(
                        pixels.data,
                        brightness,
                        contrast,
                        saturation,
                      );
                      x.putImageData(pixels, 0, 0);
                      d!.active.canvas = c;
                      commit("Коррекция применена");
                      setModal(null);
                    });
                    setBusy(false);
                  }}
                >
                  Применить
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
