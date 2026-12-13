// Bedienung der Netzansicht: Ziehen mit Nachlauf, Handzeiger, Zoom auf den Zeiger,
// zwei Finger zum Zoomen und «Alles zeigen» – nach dem Vorbild der Graphansicht von Obsidian.
// Rechnet nur mit dem sichtbaren Ausschnitt (sicht) und meldet Knotenbewegungen nach aussen.
import { useCallback, useRef, useState } from 'react';
import type { Dispatch, PointerEvent as RPointerEvent, RefObject, SetStateAction, WheelEvent as RWheelEvent } from 'react';

export type Sicht = { x: number; y: number; w: number; h: number };
export type Zeiger = { x: number; y: number };
export type Punkt = { x: number; y: number };

// Grenzen, damit man sich nicht aus dem Netz hinauszoomt
const KLEINSTE = 90;
const GROESSTE = 9000;
// Nachlauf: Anteil der Geschwindigkeit, der nach einer Sekunde noch übrig ist
const REIBUNG = 0.0012;
const RUHE = 45; // darunter gilt der Schwung als verklungen (Welteinheiten je Sekunde)

type Zug = {
  art: 'flaeche' | 'knoten';
  id?: string;
  // Versatz zwischen Griffpunkt und Knotenmitte, damit der Knoten nicht unter dem Zeiger wegspringt
  ox: number; oy: number;
  sx: number; sy: number;
  vx: number; vy: number;
  tx: number; ty: number; tt: number;
  gx: number; gy: number;
  bewegt: boolean;
};

type Kneif = { abstand: number; mitteX: number; mitteY: number; sicht: Sicht; rect: DOMRect };

export type NetzGeste = {
  runter: (e: RPointerEvent) => void;
  knotenRunter: (e: RPointerEvent, id: string) => void;
  bewegen: (e: RPointerEvent) => void;
  hoch: (e: RPointerEvent) => void;
  rad: (e: RWheelEvent) => void;
  passeAn: (rahmen: Sicht, sanft?: boolean) => void;
  zoome: (faktor: number) => void;
  zieht: boolean;
};

export function useNetzGeste(o: {
  flaeche: RefObject<SVGSVGElement | null>;
  sicht: Sicht;
  setSicht: Dispatch<SetStateAction<Sicht>>;
  knotenZug: (id: string, x: number, y: number, vx: number, vy: number) => void;
  knotenLos: (id: string, bewegt: boolean) => void;
  knotenLage?: (id: string) => Punkt | null;
  flaecheKlick: () => void;
}): NetzGeste {
  const sichtRef = useRef(o.sicht);
  sichtRef.current = o.sicht;
  const zeiger = useRef(new Map<number, Zeiger>());
  const zug = useRef<Zug | null>(null);
  const kneif = useRef<Kneif | null>(null);
  const lauf = useRef<number | null>(null);
  const [zieht, setZieht] = useState(false);

  const halte = () => {
    if (lauf.current !== null) { cancelAnimationFrame(lauf.current); lauf.current = null; }
  };

  // Weltkoordinaten aus einem Punkt im Fenster
  const welt = (cx: number, cy: number, s: Sicht, r: DOMRect) => ({
    x: s.x + ((cx - r.left) / Math.max(1, r.width)) * s.w,
    y: s.y + ((cy - r.top) / Math.max(1, r.height)) * s.h,
  });

  const nachlauf = (gx: number, gy: number) => {
    halte();
    // sehr schnelle Wischer begrenzen, sonst fliegt die Ansicht weit hinaus
    const grenze = 3600; const v = Math.hypot(gx, gy) || 1; const q = Math.min(1, grenze / v);
    let vx = gx * q, vy = gy * q, letzte = performance.now();
    const schritt = (t: number) => {
      const dt = Math.min(0.05, Math.max(0, (t - letzte) / 1000));
      letzte = t;
      o.setSicht((s) => ({ ...s, x: s.x - vx * dt, y: s.y - vy * dt }));
      const d = Math.pow(REIBUNG, dt);
      vx *= d; vy *= d;
      if (Math.hypot(vx, vy) > RUHE) lauf.current = requestAnimationFrame(schritt);
      else lauf.current = null;
    };
    lauf.current = requestAnimationFrame(schritt);
  };

  const kneifen = () => {
    const el = o.flaeche.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const [a, b] = [...zeiger.current.values()];
    if (!a || !b) return;
    kneif.current = {
      abstand: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mitteX: (a.x + b.x) / 2, mitteY: (a.y + b.y) / 2,
      sicht: sichtRef.current, rect: r,
    };
  };

  const runter = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = o.flaeche.current; if (!el) return;
    el.setPointerCapture?.(e.pointerId);
    zeiger.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    halte();
    if (zeiger.current.size >= 2) { zug.current = null; kneifen(); setZieht(true); return; }
    const s = sichtRef.current;
    zug.current = { art: 'flaeche', ox: 0, oy: 0, sx: e.clientX, sy: e.clientY, vx: s.x, vy: s.y, tx: e.clientX, ty: e.clientY, tt: performance.now(), gx: 0, gy: 0, bewegt: false };
    setZieht(true);
  };

  const knotenRunter = (e: RPointerEvent, id: string) => {
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = o.flaeche.current; if (!el) return;
    el.setPointerCapture?.(e.pointerId);
    zeiger.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    halte();
    if (zeiger.current.size >= 2) { zug.current = null; kneifen(); setZieht(true); return; }
    const s = sichtRef.current;
    // Wo im Knoten wurde gegriffen? Der Versatz bleibt während des ganzen Zugs erhalten.
    const p = welt(e.clientX, e.clientY, s, el.getBoundingClientRect());
    const q = o.knotenLage?.(id);
    const ox = q ? p.x - q.x : 0, oy = q ? p.y - q.y : 0;
    zug.current = { art: 'knoten', id, ox, oy, sx: e.clientX, sy: e.clientY, vx: s.x, vy: s.y, tx: e.clientX, ty: e.clientY, tt: performance.now(), gx: 0, gy: 0, bewegt: false };
    // Schon beim Drücken festhalten: sonst wandert der Knoten unter dem ruhenden Finger weg.
    o.knotenZug(id, p.x - ox, p.y - oy, 0, 0);
    setZieht(true);
  };

  const bewegen = (e: RPointerEvent) => {
    if (zeiger.current.has(e.pointerId)) zeiger.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const el = o.flaeche.current; if (!el) return;
    const r = el.getBoundingClientRect();

    // Zwei Finger: zoomen um den Punkt zwischen den Fingern, der mitwandert
    const k = kneif.current;
    if (k && zeiger.current.size >= 2) {
      const [a, b] = [...zeiger.current.values()];
      const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const verhaeltnis = Math.min(GROESSTE, Math.max(KLEINSTE, k.sicht.w * (k.abstand / d))) / k.sicht.w;
      const w = k.sicht.w * verhaeltnis;
      const h = k.sicht.h * verhaeltnis;
      const links = welt(k.mitteX, k.mitteY, k.sicht, k.rect);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      o.setSicht({
        x: links.x - ((mx - k.rect.left) / Math.max(1, k.rect.width)) * w,
        y: links.y - ((my - k.rect.top) / Math.max(1, k.rect.height)) * h,
        w, h,
      });
      return;
    }

    const z = zug.current; if (!z) return;
    const dxZeiger = e.clientX - z.sx;
    const dyZeiger = e.clientY - z.sy;
    if (Math.abs(dxZeiger) + Math.abs(dyZeiger) > 3) z.bewegt = true;

    if (z.art === 'flaeche') {
      const mx = (dxZeiger * sichtRef.current.w) / Math.max(1, r.width);
      const my = (dyZeiger * sichtRef.current.h) / Math.max(1, r.height);
      o.setSicht((s) => ({ ...s, x: z.vx - mx, y: z.vy - my }));
      // Geschwindigkeit für den Nachlauf, leicht geglättet
      const jetzt = performance.now();
      const dt = (jetzt - z.tt) / 1000;
      if (dt > 0.006) {
        const gx = ((e.clientX - z.tx) * sichtRef.current.w) / Math.max(1, r.width) / dt;
        const gy = ((e.clientY - z.ty) * sichtRef.current.h) / Math.max(1, r.height) / dt;
        z.gx = z.gx * 0.35 + gx * 0.65;
        z.gy = z.gy * 0.35 + gy * 0.65;
        z.tx = e.clientX; z.ty = e.clientY; z.tt = jetzt;
      }
    } else if (z.id && z.bewegt) {
      const p = welt(e.clientX, e.clientY, sichtRef.current, r);
      // Geschwindigkeit des Zeigers mitnehmen, damit der Knoten nach dem Loslassen kurz nachläuft
      const jetzt = performance.now();
      const dt = (jetzt - z.tt) / 1000;
      if (dt > 0.006) {
        const gx = ((e.clientX - z.tx) * sichtRef.current.w) / Math.max(1, r.width) / dt;
        const gy = ((e.clientY - z.ty) * sichtRef.current.h) / Math.max(1, r.height) / dt;
        z.gx = z.gx * 0.35 + gx * 0.65;
        z.gy = z.gy * 0.35 + gy * 0.65;
        z.tx = e.clientX; z.ty = e.clientY; z.tt = jetzt;
      }
      // Die Physik rechnet in Schritten je Bild, der Zeiger in Einheiten je Sekunde:
      // daher umrechnen, sonst schießt der Knoten beim Loslassen mit voller Grenzgeschwindigkeit los.
      o.knotenZug(z.id, p.x - z.ox, p.y - z.oy, z.gx / 60, z.gy / 60);
    }
  };

  const hoch = (e: RPointerEvent) => {
    zeiger.current.delete(e.pointerId);
    if (kneif.current) {
      if (zeiger.current.size >= 2) return;
      kneif.current = null;
      if (zeiger.current.size === 0) { setZieht(false); return; }
      // ein Finger bleibt liegen: als neues Ziehen beginnen
      const [rest] = [...zeiger.current.values()];
      const s = sichtRef.current;
      zug.current = rest ? { art: 'flaeche', ox: 0, oy: 0, sx: rest.x, sy: rest.y, vx: s.x, vy: s.y, tx: rest.x, ty: rest.y, tt: performance.now(), gx: 0, gy: 0, bewegt: false } : null;
      return;
    }
    const z = zug.current;
    if (zeiger.current.size > 0) return; // es liegt noch ein Finger auf
    zug.current = null;
    setZieht(false);
    if (!z) return;
    if (!z.bewegt) {
      if (z.art === 'flaeche') o.flaecheKlick();
      else if (z.id) o.knotenLos(z.id, false);
      return;
    }
    if (z.art === 'knoten') { if (z.id) o.knotenLos(z.id, true); return; }
    if (Math.hypot(z.gx, z.gy) > 120) nachlauf(z.gx, z.gy);
  };

  const rad = (e: RWheelEvent) => {
    const el = o.flaeche.current; if (!el) return;
    halte();
    const r = el.getBoundingClientRect();
    const s = sichtRef.current;
    const p = welt(e.clientX, e.clientY, s, r);
    const roh = Math.exp((e.deltaY > 0 ? 1 : -1) * Math.min(80, Math.abs(e.deltaY)) / 400);
    const w = Math.min(GROESSTE, Math.max(KLEINSTE, s.w * roh));
    const f = w / s.w;
    o.setSicht({
      x: p.x - ((e.clientX - r.left) / Math.max(1, r.width)) * w,
      y: p.y - ((e.clientY - r.top) / Math.max(1, r.height)) * s.h * f,
      w, h: s.h * f,
    });
  };

  // Zoom um die Mitte des Ausschnitts, für die Knöpfe − und +
  const zoome = (faktor: number) => {
    halte();
    const s = sichtRef.current;
    const w = Math.min(GROESSTE, Math.max(KLEINSTE, s.w * faktor));
    const q = w / s.w;
    o.setSicht({ x: s.x + (s.w - w) / 2, y: s.y + (s.h - s.h * q) / 2, w, h: s.h * q });
  };

  // Rahmen so dehnen, dass er das Fenster füllt, und dorthin gleiten
  const passeAn = useCallback((rahmen: Sicht, sanft = true) => {
    const el = o.flaeche.current;
    let ziel = rahmen;
    if (el) {
      const b = el.getBoundingClientRect();
      // Bei geschlossener oder noch nicht vermessener Leiste ist die Flaeche 0 breit.
      // Dann waere das Seitenverhaeltnis 0 und die Hoehe des Ausschnitts unendlich.
      if (b.width < 8 || b.height < 8) { o.setSicht(rahmen); return; }
      const seite = b.width / b.height;
      let { x, y, w, h } = rahmen;
      if (w / h > seite) { const nh = w / seite; y -= (nh - h) / 2; h = nh; }
      else { const nw = h * seite; x -= (nw - w) / 2; w = nw; }
      ziel = { x, y, w, h };
    }
    halte();
    if (!sanft) { o.setSicht(ziel); return; }
    const von = sichtRef.current;
    const t0 = performance.now();
    const dauer = 300;
    const schritt = (t: number) => {
      const q = Math.min(1, (t - t0) / dauer);
      const e = 1 - Math.pow(1 - q, 3);
      o.setSicht({ x: von.x + (ziel.x - von.x) * e, y: von.y + (ziel.y - von.y) * e, w: von.w + (ziel.w - von.w) * e, h: von.h + (ziel.h - von.h) * e });
      lauf.current = q < 1 ? requestAnimationFrame(schritt) : null;
    };
    lauf.current = requestAnimationFrame(schritt);
  }, [o]);

  return { runter, knotenRunter, bewegen, hoch, rad, passeAn, zoome, zieht };
}
