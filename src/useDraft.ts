import { useEffect, useRef, useState, type RefObject } from "react";
import { createLayerId, type EditorDocument } from "./core/EditorDocument";
import { readDraft, writeDraft, type Draft } from "./core/drafts";
import { saveProject } from "./core/project";

export function useDraft(
  doc: RefObject<EditorDocument | null>, title: string, revision: number, enabled: boolean,
) {
  const [draft, setDraft] = useState<Draft>();
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("");
  const previous = useRef<string | undefined>(undefined);

  useEffect(() => {
    let active = true;
    readDraft().then((saved) => {
      if (!active) return;
      previous.current = saved?.id;
      setDraft(saved);
      setPending(Boolean(saved));
      setReady(true);
    }).catch(() => {
      if (active) setStatus("Хранилище черновика недоступно");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!ready || !enabled || pending || !revision) return;
    setStatus("Сохраняем черновик…");
    let active = true;
    const timer = window.setTimeout(async () => {
      if (!doc.current) return;
      try {
        const next: Draft = {
          id: createLayerId(), title, updatedAt: Date.now(),
          project: await saveProject(doc.current, title).arrayBuffer(),
        };
        if (!active) return;
        const result = await writeDraft(next, previous.current);
        previous.current = result.current?.id;
        setDraft(result.current);
        setPending(!result.written && Boolean(result.current));
        setStatus(result.written ? "Черновик сохранён" : "Черновик изменён в другой вкладке");
      } catch {
        if (active) setStatus("Черновик не сохранился. Скачайте проект .wps.");
      }
    }, 850);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [doc, title, revision, enabled, pending, ready]);

  const remove = async () => {
    const result = await writeDraft(undefined, previous.current);
    previous.current = result.current?.id;
    setDraft(result.current);
    setPending(!result.written && Boolean(result.current));
    setStatus(result.written ? "Черновик удалён" : "Черновик изменён в другой вкладке");
    return result.written;
  };
  return { draft, pending, status, remove, dismiss: () => setPending(false) };
}
