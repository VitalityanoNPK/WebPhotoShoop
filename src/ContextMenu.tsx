import { useLayoutEffect, useRef } from "react";

export type MenuItem = { label: string; run: () => void; disabled?: boolean };
export type MenuState = {
  label: string;
  x: number;
  y: number;
  anchor: HTMLElement;
  items: MenuItem[];
};

export function ContextMenu({ menu, close }: { menu: MenuState; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current!;
    const bounds = panel.getBoundingClientRect();
    panel.style.left = `${Math.max(8, Math.min(menu.x, innerWidth - bounds.width - 8))}px`;
    panel.style.top = `${Math.max(8, Math.min(menu.y, innerHeight - bounds.height - 8))}px`;
    panel.querySelector<HTMLElement>("button:not(:disabled)")?.focus({ preventScroll: true });

    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel.contains(event.target)) close();
    };
    document.addEventListener("pointerdown", dismissOutside);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      window.removeEventListener("resize", close);
    };
  }, [menu, close]);
  return (
    <div ref={ref} className="context-menu" role="menu" aria-label={menu.label}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape" || event.key === "Tab") {
          close();
          menu.anchor.focus({ preventScroll: true });
          if (event.key === "Escape") event.preventDefault();
          return;
        }
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const buttons = Array.from(ref.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
        if (!buttons.length) return;
        const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 :
          (current + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next].focus();
      }}>
      {menu.items.map((item) => (
        <button key={item.label} role="menuitem" disabled={item.disabled} onClick={() => {
          close();
          menu.anchor.focus({ preventScroll: true });
          item.run();
        }}>{item.label}</button>
      ))}
    </div>
  );
}
