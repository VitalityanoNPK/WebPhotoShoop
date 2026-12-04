export const stylePresets = {
  "Сиреневые сумерки": { theme: "dark", accent: "#c9b8ff", surface: "dusk", density: "comfortable", motion: true },
  "Морская студия": { theme: "dark", accent: "#69decf", surface: "lagoon", density: "comfortable", motion: true },
  "Тёплая бумага": { theme: "light", accent: "#b65b3b", surface: "sand", density: "comfortable", motion: true },
  "Графит": { theme: "dark", accent: "#c7d0de", surface: "graphite", density: "compact", motion: false },
} as const;

export type WorkspaceStyle = {
  theme: "dark" | "light";
  accent: string;
  surface: "dusk" | "lagoon" | "sand" | "graphite";
  density: "comfortable" | "compact";
  motion: boolean;
};

export const defaultStyle: WorkspaceStyle = stylePresets["Сиреневые сумерки"];
export function normalizeStyle(input: unknown): WorkspaceStyle {
  const data = input as Partial<WorkspaceStyle> | null;
  return {
    theme: data?.theme === "light" ? "light" : "dark",
    accent: typeof data?.accent === "string" && /^#[0-9a-f]{6}$/i.test(data.accent)
      ? data.accent : defaultStyle.accent,
    surface: data?.surface === "lagoon" || data?.surface === "sand" || data?.surface === "graphite"
      ? data.surface : "dusk",
    density: data?.density === "compact" ? "compact" : "comfortable",
    motion: data?.motion !== false,
  };
}

export function parseStyle(text: string): WorkspaceStyle {
  if (text.length > 2000) throw new Error("Слишком длинный код стиля.");
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("Проверьте код стиля."); }
  if (data?.version !== 1 || !["dark", "light"].includes(data.theme) ||
      typeof data.accent !== "string" || !/^#[0-9a-f]{6}$/i.test(data.accent) ||
      !["dusk", "lagoon", "sand", "graphite"].includes(data.surface) ||
      !["comfortable", "compact"].includes(data.density) || typeof data.motion !== "boolean")
    throw new Error("Этот код стиля не поддерживается.");
  return normalizeStyle(data);
}

export function accentText(hex: string) {
  const channels = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  return luminance > 0.179 ? "#000000" : "#ffffff";
}
