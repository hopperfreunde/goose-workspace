// Was ein Messlauf voraussichtlich kostet, bevor jemand ihn startet.
//
// Der Prüfstand kann teuer werden: sechs Läufe für den Vergleich Einzelagent gegen Aufteilung, ein Vielfaches für die
// Verbundaufgabe. Bisher stand dort nur «kostet ein Vielfaches» – keine Zahl, mit der man entscheiden kann. Diese Datei
// rechnet die Zahl aus zwei Quellen, die beide schon da sind:
//
// 1. Wie viele Tokens ein Lauf braucht: der Median der bisher gemessenen Läufe, am liebsten derselben Kombination aus
//    Aufgabe und Aufbau, sonst derselben Vorhabensgröße, sonst derselben Aufgabe. Median und nicht Mittel, weil ein
//    einzelner Ausreißer sonst die ganze Schätzung verschiebt.
// 2. Was ein Token kostet: die tatsächlich abgerechneten Kosten aus dem Verbrauchsprotokoll geteilt durch die Tokens
//    desselben Zeitraums. Fehlt das Protokoll, dient der teuerste eingetragene Preis als Obergrenze – das ist bewusst
//    vorsichtig und wird in der Anzeige auch so genannt, statt eine Genauigkeit vorzutäuschen.
//
// Die Schätzung ist eine Auskunft, keine Zusage: Tokens streuen von Lauf zu Lauf stark. Sie sagt, ob ein Knopf ein
// paar Cent oder ein paar Euro kostet, und genau das fehlte.
import fs from 'node:fs';
import path from 'node:path';
import * as usage from '../usage.ts';

// Ein geplanter Lauf, so wie ihn die Messung anstoßen würde.
export type Lauf = { aufgabe?: string; klasse?: string; aufbau?: string };

// Die beiden Verläufe, aus denen der Verbrauch geschätzt wird: was je Aufbau und Größe gemessen wurde, und was je
// Aufgabe in einem ganzen Prüfstandslauf verbraucht wurde.
export type Historie = {
  bauten: { klasse: string; aufbau: string; tokens: number }[];
  aufgaben: { aufgabe: string; tokens: number }[];
};

export type Schaetzung = {
  laeufe: number;
  tokens: number | null;
  proLauf: number | null;
  satz: number | null;      // Dollar je Token
  kosten: number | null;    // Dollar für alle Läufe
  obergrenze: boolean;      // der Preis stammt aus der Preistabelle, nicht aus Abrechnungen
  grundlage: string;        // ein Satz für die Anzeige
};

export function median(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
}

// Höchstens die letzten acht Läufe je Gruppe: ältere Messungen sagen weniger über den jetzigen Stand als junge.
const FENSTER = 8;
const letzte = <T,>(xs: T[]) => xs.slice(-FENSTER);

// Der Verbrauch je Lauf, in der Reihenfolge von der genauesten zur gröbsten Auskunft. Fehlt jede, ist es null – und
// dann gibt es keine Schätzung. Eine erfundene Zahl wäre schlimmer als keine.
export function proLauf(l: Lauf, h: Historie): { tokens: number | null; wie: string } {
  const bauten = (f: (x: Historie['bauten'][number]) => boolean) => median(letzte(h.bauten.filter(f)).map((x) => x.tokens));
  if (l.aufbau && l.klasse) {
    const t = bauten((x) => x.aufbau === l.aufbau && x.klasse === l.klasse);
    if (t != null) return { tokens: t, wie: 'bisherigen Läufen dieser Art' };
  }
  if (l.klasse) {
    const t = bauten((x) => x.klasse === l.klasse);
    if (t != null) return { tokens: t, wie: 'bisherigen Läufen dieser Größe' };
  }
  if (l.aufgabe) {
    const t = median(letzte(h.aufgaben.filter((x) => x.aufgabe === l.aufgabe)).map((x) => x.tokens));
    if (t != null) return { tokens: t, wie: 'bisherigen Läufen dieser Aufgabe' };
  }
  const t = median(h.bauten.map((x) => x.tokens)) ?? median(h.aufgaben.map((x) => x.tokens));
  return { tokens: t, wie: 'allen bisherigen Läufen' };
}

// Alle geplanten Läufe zusammen. Gibt es für keinen Lauf einen Erfahrungswert, wird nicht gerechnet: eine erfundene
// Zahl wäre schlimmer als keine.
export function schaetze(laeufe: Lauf[], h: Historie, satz: { wert: number | null; obergrenze: boolean }): Schaetzung {
  const zahl = Math.max(0, laeufe.length);
  const je = laeufe.map((l) => proLauf(l, h));
  if (!je.length || je.some((x) => x.tokens == null)) {
    return { laeufe: zahl, tokens: null, proLauf: null, satz: satz.wert, kosten: null, obergrenze: satz.obergrenze, grundlage: 'Für diese Läufe gibt es noch keine Erfahrungswerte.' };
  }
  const tokens = je.reduce((s, x) => s + (x.tokens || 0), 0);
  const kosten = satz.wert != null ? tokens * satz.wert : null;
  // Die Quelle wird als die häufigste genannt; bei gemischten Quellen sagt der Tooltip trotzdem die Wahrheit, weil
  // alle genannten Quellen «bisherige Läufe» sind.
  const zaehl = new Map<string, number>();
  for (const x of je) zaehl.set(x.wie, (zaehl.get(x.wie) || 0) + 1);
  const quelle = [...zaehl.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const teile = [zahl + (zahl === 1 ? ' Lauf' : ' Läufe') + ', Erfahrung aus ' + quelle];
  teile.push(satz.wert == null ? 'Preis unbekannt' : satz.obergrenze ? 'Preis als Obergrenze aus der Preistabelle' : 'Preis aus dem Verbrauchsprotokoll');
  return { laeufe: zahl, tokens, proLauf: Math.round(tokens / zahl), satz: satz.wert, kosten, obergrenze: satz.obergrenze, grundlage: teile.join(', ') + '.' };
}

// Ein Takt Zwischenspeicher: die Dateien ändern sich nur, wenn ein Lauf dazukommt, und die Anzeige fragt bei jedem
// Aufruf. Der Schlüssel enthält Größe und Zeitpunkt beider Dateien.
let cache: { key: string; at: number; wert: Historie } | null = null;

export function historie(dir: string): Historie {
  const zeilen = (f: string): any[] => {
    let roh = '';
    try { roh = fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return []; }
    const out: any[] = [];
    for (const ln of roh.split(/\r?\n/)) { if (!ln.trim()) continue; try { out.push(JSON.parse(ln)); } catch { /* halbe Zeile */ } }
    return out;
  };
  const key = [dir, ...['aufbau.jsonl', 'laeufe.jsonl'].map((f) => { try { const s = fs.statSync(path.join(dir, f)); return s.size + ':' + s.mtimeMs; } catch { return '-'; } })].join('|');
  if (cache && cache.key === key && Date.now() - cache.at < 15000) return cache.wert;
  const bauten: Historie['bauten'] = [];
  for (const x of zeilen('aufbau.jsonl')) {
    const tokens = Number(x?.tokens) || 0;
    if (tokens <= 0) continue;
    bauten.push({ klasse: String(x?.klasse || ''), aufbau: String(x?.aufbau || ''), tokens });
  }
  const aufgaben: Historie['aufgaben'] = [];
  for (const lauf of zeilen('laeufe.jsonl')) {
    for (const r of Array.isArray(lauf?.ergebnisse) ? lauf.ergebnisse : []) {
      const tokens = Number(r?.tokens) || 0;
      // Abgebrochene und vorab beendete Läufe verbrauchten weniger als ein voller Lauf; als Maßstab taugen sie nicht.
      if (tokens <= 0 || r?.abgebrochen || r?.vorab) continue;
      aufgaben.push({ aufgabe: String(r?.slug || ''), tokens });
    }
  }
  cache = { key, at: Date.now(), wert: { bauten, aufgaben } };
  return cache.wert;
}

// Was ein Token in Dollar kostet. Zuerst die Abrechnung: Kosten des Monats geteilt durch die Tokens desselben Monats,
// über alle Konten. Das ist der ehrlichste Wert, weil er die eigenen Preise und den tatsächlichen Mix aus Eingabe und
// Ausgabe enthält. Fehlt beides, bleibt der Satz unbekannt.
export function satzAusVerbrauch(uv: ReturnType<typeof usage.usageView>): { wert: number | null; obergrenze: boolean } {
  let tok = 0; let cost = 0;
  for (const a of Object.values<any>(uv?.accounts || {})) { tok += Number(a?.total?.month?.tok) || 0; cost += Number(a?.total?.month?.cost) || 0; }
  if (tok > 0 && cost > 0) return { wert: cost / tok, obergrenze: false };
  return { wert: null, obergrenze: false };
}

// Der teuerste eingetragene Preis, als Obergrenze: pro Token ist das Maximum aus Eingabe- und Ausgabepreis, weil der
// Anteil beider an einem Lauf nicht feststeht. Lieber zu hoch schätzen als eine Zahl nennen, die nicht reicht.
export function satzObergrenze(preise: Record<string, Record<string, { pin: number; pout: number }> | undefined>): { wert: number | null; obergrenze: boolean } {
  let max = 0;
  for (const konto of Object.values(preise || {})) for (const p of Object.values(konto || {})) {
    const w = Math.max(Number(p?.pin) || 0, Number(p?.pout) || 0);
    if (w > max) max = w;
  }
  return max > 0 ? { wert: max / 1e6, obergrenze: true } : { wert: null, obergrenze: false };
}

export function satz(preise: Record<string, Record<string, { pin: number; pout: number }> | undefined>, uv: ReturnType<typeof usage.usageView> | null) {
  const ausVerbrauch = uv ? satzAusVerbrauch(uv) : { wert: null, obergrenze: false };
  return ausVerbrauch.wert != null ? ausVerbrauch : satzObergrenze(preise);
}

// Ein Satz für die Anzeige, in Alltagssprache, ohne Nachkommastellen-Wüste.
export function text(s: Schaetzung): string {
  const laeufe = s.laeufe + (s.laeufe === 1 ? ' Lauf' : ' Läufe');
  if (s.tokens == null) return laeufe + ': noch keine Erfahrungswerte, keine Schätzung möglich.';
  const tok = s.tokens >= 1e6 ? (s.tokens / 1e6).toFixed(1) + ' Mio Tokens' : Math.round(s.tokens / 1000) + 'k Tokens';
  if (s.kosten == null) return laeufe + ', rund ' + tok + '; ein Preis ist nicht eingetragen.';
  const geld = s.kosten < 0.1 ? 'unter 10 Cent' : 'etwa ' + s.kosten.toFixed(s.kosten < 10 ? 2 : 0).replace('.', ',') + ' Dollar';
  return laeufe + ', rund ' + tok + ', ' + geld + (s.obergrenze ? ' als Obergrenze' : '') + '.';
}
