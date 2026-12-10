import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/** True while the element is wider inside than it is shown, i.e. it scrolls sideways. */
function useScrollsSideways<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const check = () => setScrolls(element.scrollWidth > element.clientWidth + 1);
    const observer = new ResizeObserver(check);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    check();
    return () => observer.disconnect();
  }, []);
  return [ref, scrolls] as const;
}

/**
 * The scroll container of a table inside a .table-card. It is always a named region. When the
 * table is wider than the screen it also becomes focusable (so keyboard users can scroll it with
 * the arrow keys), shows "Scroll sideways to see all columns" and an edge shadow.
 */
export function ScrollRegion({ label, children }: { label: string; children: ReactNode }) {
  const [wrapRef, scrolls] = useScrollsSideways<HTMLDivElement>();
  const hintId = useId();
  return (
    <>
      {scrolls && (
        <p className="scroll-hint" id={hintId}>
          <span aria-hidden="true">↔</span> Scroll sideways to see all columns
        </p>
      )}
      <div
        ref={wrapRef}
        className={`table-wrap${scrolls ? " scrolls-x" : ""}`}
        role="region"
        aria-label={label}
        aria-describedby={scrolls ? hintId : undefined}
        tabIndex={scrolls ? 0 : undefined}
      >
        {children}
      </div>
    </>
  );
}
