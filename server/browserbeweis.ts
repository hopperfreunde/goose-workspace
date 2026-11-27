// Browserbeweis (Fahrplan S12, Spike): Der Prüfer formuliert Schritte, dieser Baustein führt sie im
// Wegwerf-Browser aus, legt Bildschirmfotos unter data/bilder/<projekt>/ ab und setzt die Belegart browser.
// Nur ein Kriterium, dessen letzter Prüfschritt wirklich zutrifft, gilt als belegt; alles andere bleibt «nicht belegt»,
// damit ein falsches Kriterium nie versehentlich grün wird. Geschrieben wird nichts ins Projekt, nur Bilder.
import fs from 'node:fs';
import path from 'node:path';
import type { WorkspaceBrowser } from './browser.ts';

export type Schritt =
  | { tu: 'gehe'; url: string }
  | { tu: 'klick'; text: string; nr?: number }
  | { tu: 'tippe'; text: string; feld?: string }
  | { tu: 'warte'; ms: number }
  | { tu: 'sieht'; text: string }
  | { tu: 'nicht'; text: string }
  | { tu: 'js'; ausdruck: string; gleich?: string };

export type Auftrag = { k: string; text?: string; schritte: Schritt[] };
export type Ergebnis = { k: string; ok: boolean; beleg: 'browser' | 'keiner'; bild: string; dauerMs: number; schritte: number; grund?: string };
export type Lauf = { ok: boolean; dauerMs: number; kriterien: Ergebnis[]; bilder: string[]; abgebrochen?: string };

const TU = new Set(['gehe', 'klick', 'tippe', 'warte', 'sieht', 'nicht', 'js']);
const s = (t: unknown, n: number) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const MAX_SCHRITTE = 20;

// Schritte aus der Antwort des Prüfers lesen: nur bekannte Arten, gekürzt, höchstens zwanzig je Kriterium.
// Was nicht passt, fällt still weg; ein Kriterium ohne brauchbare Schritte wird gar nicht erst ausgeführt.
export function schritteLesen(roh: unknown): Schritt[] {
  const out: Schritt[] = [];
  for (const x of Array.isArray(roh) ? roh.slice(0, MAX_SCHRITTE) : []) {
    const o: any = x || {}; const tu = String(o.tu || '');
    if (!TU.has(tu)) continue;
    if (tu === 'warte') { const ms = Math.max(0, Math.min(15000, Number(o.ms) || 0)); out.push({ tu: 'warte', ms }); continue; }
    if (tu === 'gehe') { const url = s(o.url, 500); if (url) out.push({ tu: 'gehe', url }); continue; }
    if (tu === 'js') { const ausdruck = s(o.ausdruck, 500); if (ausdruck) out.push({ tu: 'js', ausdruck, ...(s(o.gleich, 200) ? { gleich: s(o.gleich, 200) } : {}) }); continue; }
    const text = s(o.text, 200); if (!text) continue;
    if (tu === 'klick') out.push({ tu: 'klick', text, ...(Number.isFinite(+o.nr) ? { nr: Math.max(0, Math.round(+o.nr)) } : {}) });
    else if (tu === 'tippe') out.push({ tu: 'tippe', text, ...(s(o.feld, 100) ? { feld: s(o.feld, 100) } : {}) });
    else out.push({ tu: tu as 'sieht' | 'nicht', text });
  }
  return out;
}

// Kriterien mit diesen Marken prüft der Prüfer an der Oberfläche, also lohnt der Browserbeweis
const MARKE = /\[(Oberfläche|Oberflaeche|Durchstich)\]/i;
export const brauchtBrowser = (text: unknown) => MARKE.test(String(text ?? ''));

// Dateiname aus Projekt und Kriterium: nur harmlose Zeichen, damit nichts aus dem Ordner ausbricht
export const dateiName = (teile: string[]) => teile.map((t) => String(t ?? '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.\-]+|[.\-]+$/g, '').slice(0, 40) || 'x').join('-') + '.png';

const warte = (ms: number) => new Promise<void>((ok) => setTimeout(ok, Math.max(0, ms)));

// Warten, bis die Seite fertig geladen ist (höchstens so lange wie angegeben)
async function ruhig(b: WorkspaceBrowser, ms: number) {
  const bis = Date.now() + ms;
  while (b.s.laedt && Date.now() < bis) await warte(100);
}

function ziel(adresse: string, u: string): string {
  if (/^https?:/i.test(u)) return u;
  try { return new URL(u, adresse).href; } catch { return adresse; }
}

type Einzeln = { ok: boolean; grund?: string };

// Ins richtige Eingabefeld klicken: entweder das genannte Feld (Platzhalter, Beschriftung, Name),
// sonst das erste sichtbare Feld der Seite. Ohne Feld schlägt das Tippen fehl, statt ins Leere zu gehen.
const FOKUS = (feld: string) => '(() => {'
  + ' const s = ' + JSON.stringify(feld) + '.toLowerCase();'
  + ' const felder = Array.from(document.querySelectorAll("input,textarea,[contenteditable=true],[contenteditable=\'\']"));'
  + ' const sichtbar = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; };'
  + ' const namen = (e) => [e.getAttribute("placeholder"), e.getAttribute("aria-label"), e.getAttribute("name"), e.getAttribute("title"), e.id, (e.labels && e.labels[0] ? e.labels[0].textContent : "")].join(" ").toLowerCase();'
  + ' const frei = felder.filter(sichtbar);'
  + ' const e = s ? (frei.find((x) => namen(x).includes(s)) || frei.find((x) => (x.type || "") !== "submit" && (x.type || "") !== "button")) : (frei.find((x) => (x.type || "") !== "submit" && (x.type || "") !== "button") || frei[0]);'
  + ' if (!e) return JSON.stringify({ ok: false, text: "" });'
  + ' e.focus(); if (e.select) e.select();'
  + ' return JSON.stringify({ ok: true, text: (namen(e) || e.tagName).slice(0, 80) });'
  + ' })()';

async function fokussiere(b: WorkspaceBrowser, feld = ''): Promise<Einzeln> {
  const roh = await b.js(FOKUS(feld)); let z: any = {};
  try { z = typeof roh === 'string' ? JSON.parse(roh) : roh || {}; } catch { z = {}; }
  return z.ok ? { ok: true } : { ok: false, grund: feld ? 'kein Eingabefeld gefunden: ' + feld : 'kein Eingabefeld auf der Seite gefunden' };
}

// Einen Schritt ausführen. Alles, was nicht zutrifft, ist ein Fehlschlag mit lesbarem Grund.
async function schritt(b: WorkspaceBrowser, a: Schritt, adresse: string): Promise<Einzeln> {
  if (a.tu === 'gehe') { await b.navigieren(ziel(adresse, a.url)); await ruhig(b, 8000); await warte(400); return { ok: true }; }
  if (a.tu === 'warte') { await warte(a.ms); return { ok: true }; }
  if (a.tu === 'klick') {
    const r = await b.klickText(a.text, a.nr || 0); await ruhig(b, 4000); await warte(300);
    return r.ok ? { ok: true } : { ok: false, grund: 'nichts zum Anklicken gefunden: ' + a.text };
  }
  if (a.tu === 'tippe') {
    const f = await fokussiere(b, a.feld); if (!f.ok) return f;
    await b.einfuegen(a.text); await warte(150); return { ok: true };
  }
  if (a.tu === 'sieht' || a.tu === 'nicht') {
    const text = await b.text(); const da = text.includes(a.text);
    if (a.tu === 'sieht' && !da) return { ok: false, grund: 'auf der Seite nicht zu sehen: ' + a.text };
    if (a.tu === 'nicht' && da) return { ok: false, grund: 'dürfte nicht zu sehen sein: ' + a.text };
    return { ok: true };
  }
  const wert = await b.js(a.ausdruck);
  if (a.gleich !== undefined) return String(wert) === a.gleich ? { ok: true } : { ok: false, grund: 'Ausdruck ergab «' + String(wert).slice(0, 120) + '», erwartet «' + a.gleich + '»' };
  return wert ? { ok: true } : { ok: false, grund: 'Ausdruck ergab nichts: ' + a.ausdruck.slice(0, 120) };
}

// Ein Vorhaben beweisen: je Kriterium die Schritte, danach ein Bildschirmfoto als Beleg.
// zeitgrenzeMs schützt den Lauf davor, an einer hängenden Seite die ganze Prüfung zu blockieren.
export async function beweisen(b: WorkspaceBrowser, o: { adresse: string; auftraege: Auftrag[]; bildOrdner: string; vorhaben: string; pauseMs?: number; zeitgrenzeMs?: number }): Promise<Lauf> {
  const t0 = Date.now(); const grenze = o.zeitgrenzeMs ?? 90000;
  const kriterien: Ergebnis[] = []; const bilder: string[] = []; let abgebrochen: string | undefined;
  fs.mkdirSync(o.bildOrdner, { recursive: true });
  for (const a of o.auftraege) {
    const k = /^K\d{1,3}$/.test(String(a.k)) ? String(a.k) : 'K' + (kriterien.length + 1);
    if (Date.now() - t0 > grenze) { abgebrochen = 'Zeitgrenze erreicht, ' + k + ' blieb ungeprüft'; kriterien.push({ k, ok: false, beleg: 'keiner', bild: '', dauerMs: 0, schritte: 0, grund: 'Zeitgrenze erreicht' }); continue; }
    const t1 = Date.now(); let ok = true; let grund: string | undefined; let gelaufen = 0;
    try {
      for (const st of a.schritte) {
        if (Date.now() - t0 > grenze) { ok = false; grund = 'Zeitgrenze erreicht'; break; }
        gelaufen++;
        const e = await schritt(b, st, o.adresse);
        if (!e.ok) { ok = false; grund = e.grund; break; }
      }
      if (!a.schritte.length) { ok = false; grund = 'keine Schritte vom Prüfer'; }
      else if (ok && !a.schritte.some((st) => st.tu === 'sieht' || st.tu === 'nicht' || st.tu === 'js')) { ok = false; grund = 'kein Prüfschritt, nur Aktionen: nichts belegt'; }
    } catch (e: any) { ok = false; grund = 'Browser Fehler: ' + String(e?.message || e).slice(0, 160); }
    // Das Bild entsteht in jedem Fall: es zeigt, was wirklich zu sehen war, auch beim Fehlschlag
    let bild = '';
    try {
      const datei = path.join(o.bildOrdner, dateiName([o.vorhaben, k]));
      fs.writeFileSync(datei, await b.bild()); bild = datei; bilder.push(datei);
    } catch { /* ohne Bild bleibt der Befund */ }
    await warte(o.pauseMs ?? 100);
    kriterien.push({ k, ok, beleg: ok ? 'browser' : 'keiner', bild, dauerMs: Date.now() - t1, schritte: gelaufen, ...(grund ? { grund } : {}) });
  }
  return { ok: kriterien.every((x) => x.ok), dauerMs: Date.now() - t0, kriterien, bilder, ...(abgebrochen ? { abgebrochen } : {}) };
}
