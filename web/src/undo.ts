// Rückgängig mit Strg+Z (Cmd+Z): Aktionen mit sinnvoller Umkehrung legen hier ihre Umkehr ab, die jüngste wird zuerst zurückgenommen.
// In Eingabefeldern bleibt Strg+Z beim Browser (Text rückgängig), damit Tippen nicht plötzlich Löschungen zurückholt.
type Entry = { label: string; run: () => Promise<unknown> | unknown; at: number };
const stack: Entry[] = [];
const MAX = 30;
let notify: (t: string) => void = () => {};
let busy = false;

export function setUndoNotify(fn: (t: string) => void) { notify = fn; }
export function pushUndo(label: string, run: Entry['run']) {
  stack.push({ label, run, at: Date.now() });
  if (stack.length > MAX) stack.shift();
}
export async function undoLast() {
  if (busy) return;
  const e = stack.pop();
  if (!e) { notify('Nichts zum Rückgängigmachen'); return; }
  busy = true;
  try { await e.run(); notify('Rückgängig: ' + e.label); }
  catch (err: any) { notify('Rückgängig nicht möglich: ' + (err?.message || err)); }
  finally { busy = false; }
}
const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null; if (!el) return false;
  const tag = el.tagName; return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
};
if (typeof window !== 'undefined' && !(window as any).__gwUndo) {
  (window as any).__gwUndo = true;
  window.addEventListener('keydown', (ev) => {
    if (!(ev.ctrlKey || ev.metaKey) || ev.shiftKey || ev.altKey || ev.key.toLowerCase() !== 'z') return;
    if (typing(ev.target)) return;
    ev.preventDefault(); undoLast();
  });
}
