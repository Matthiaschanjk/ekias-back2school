/** Small pieces of the host page. */
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

/** For anything that can't be undone: the first press only asks. */
export function Sure({ children, ask = "Really? Press again", onYes, class: name = "" }: { children: ComponentChildren; ask?: string; onYes: () => void; class?: string }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => { if (!asking) return; const t = setTimeout(() => setAsking(false), 4_000); return () => clearTimeout(t); }, [asking]);
  return <button type="button" class={`btn ${asking ? "danger" : ""} ${name}`} onClick={() => { if (asking) onYes(); setAsking(!asking); }}>{asking ? ask : children}</button>;
}
export function Window({ title, close, children, foot }: { title: string; close: () => void; children: ComponentChildren; foot: ComponentChildren }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  return <dialog class="window" ref={box} onClose={close}><header><h2>{title}</h2><button type="button" class="shut" aria-label="Close" onClick={() => box.current?.close()}>×</button></header><div class="scroll">{children}</div><footer>{foot}</footer></dialog>;
}
/** Hands the host a file. The mark at the start tells Excel that it is UTF-8. */
export function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text.startsWith("\uFEFF") ? text : "\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1_000);
}
export const today = () => new Date().toLocaleDateString("sv"); // 2027-01-14
