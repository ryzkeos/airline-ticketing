import { useLayoutEffect, useRef, useState } from "react";

/** one line of text. when it is wider than its box it slides, stops, slides back, stops, and repeats. */
export function Marquee({ children }: { children: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const [shift, set_shift] = useState(0);

  useLayoutEffect(() => {
    const measure = () => {
      if (!box.current || !text.current) return;
      set_shift(Math.max(0, Math.ceil(text.current.scrollWidth - box.current.clientWidth)));
    };
    measure();
    if (typeof ResizeObserver === "undefined" || !box.current) return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, [children]);

  return (
    <span className="marquee" ref={box} title={children}>
      <span
        className={shift > 0 ? "marquee_text marquee_run" : "marquee_text"}
        ref={text}
        style={shift > 0 ? ({ "--marquee_shift": `-${shift}px`, "--marquee_time": `${Math.max(6, 4 + shift / 20)}s` } as React.CSSProperties) : undefined}
      >
        {children}
      </span>
    </span>
  );
}
