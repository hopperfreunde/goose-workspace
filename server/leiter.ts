// Eskalationsleiter und Messung je Rolle und Modell (S15).
// Ein gescheiterter Umsetzer Versuch wird mit der naechsten Stufe der Leiter wiederholt; jede Runde wird mit Tokens,
// Dauer und Erfolg in plan/leiter.jsonl festgehalten, damit belegt ist, welches Modell wirklich spart.
// Reine Rechnung und Dateiarbeit, kein Modellaufruf.
import fs from 'node:fs';
import path from 'node:path';
import * as ll from './litellm.ts';
import * as usage from './usage.ts';
import { modellstand } from './laeufer/gates/modellstand.ts';

export type Stufe = { nr: number; rolle: string; name: string; warum: string };

// Die Leiter: erster Versuch kostenlos, zweiter mittleres Modell, dritter starkes Modell oder Abo.
// Die Rollen sind gewoehnliche Rollen der App (Reiter Rollen); fehlt eine, gilt die vorige Stufe weiter.
export const LEITER: Stufe[] = [
  { nr: 1, rolle: 'umsetzer', name: 'kostenloses Modell', warum: 'erster Versuch' },
  { nr: 2, rolle: 'umsetzer-mittel', name: 'mittleres Modell', warum: 'erst nach einem Fehlschlag' },
  { nr: 3, rolle: 'umsetzer-stark', name: 'starkes Modell oder Abo', warum: 'letzte Stufe vor der Eskalation' },
];

// Der Alias, unter dem die Rolle in der LiteLLM Konfiguration steht. Das Rezept spricht diesen Namen an.
export const alias = (rolle: string) => 'rolle-' + rolle;

// Welche Rollen es in der LiteLLM Konfiguration wirklich gibt, als kurze Namen (ohne das Praefix rolle-).
// Ist die Datei nicht lesbar, gilt keine Rolle als vorhanden und es bleibt beim bisherigen Verhalten.
export function vorhanden(dir: string): Set<string> {
  for (const name of ['config.yaml', 'litellm-config.yaml']) {
    try {
      const t = fs.readFileSync(path.join(dir, name), 'utf8');
      return new Set(ll.parseConfig(t).entries.map((e) => String(e.name).replace(/^rolle-/, '')));
    } catch { /* naechster Name */ }
  }
  return new Set();
}

// Die Stufe fuer einen Versuch. Ohne Angabe, welche Rollen es gibt, gilt die Leiter wie eingetragen.
export function stufeFuer(versuch: number, gibt?: (rolle: string) => boolean): Stufe {
  const nr = Math.max(1, Math.floor(Number(versuch)) || 1);
  const bis = LEITER.filter((s) => s.nr <= nr);
  for (let i = bis.length - 1; i >= 0; i--) if (!gibt || gibt(bis[i].rolle)) return bis[i];
  return LEITER[0];
}

// Wie viele Versuche agentctl zulaesst. Die dritte Stufe der Leiter bekommt nur dann eine Chance, wenn dort
// mindestens drei Versuche erlaubt sind; kleiner wird nie etwas, eine hoehere Einstellung bleibt stehen.
export function versucheSichern(folder: string): number {
  const f = path.join(folder, '.goose-agents', 'config.json');
  let cfg: any = {};
  try { cfg = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { cfg = {}; }
  const jetzt = Math.max(0, Number(cfg.max_versuche) || 0);
  const soll = Math.max(jetzt, LEITER.length);
  if (jetzt !== soll) {
    cfg.max_versuche = soll;
    try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(cfg, null, 2) + '\n', 'utf8'); } catch { /* Einstellung bleibt, wie sie ist */ }
  }
  return soll;
}

// Eine gemessene Runde: ein Umsetzer Versuch eines Pakets. Erfolg heisst: der Umsetzer meldet das Paket erledigt;
// die Abnahme des Pruefers entscheidet danach und kann das Paket trotzdem zurueckgeben.
export type Eintrag = {
  at: string; paket: string; versuch: number; stufe: number; rolle: string; modell: string;
  erfolg: boolean; tokens: number; dauerS: number; kosten: number;
  // Modellstand dieses Versuchs (<rolle>:<modelle>). Nur Läufe mit gleichem Stand dürfen als Erfolgsquote
  // verglichen werden; fehlt die Angabe, gilt der Lauf als «unbekannt» (Aufgabe 3, server/messung.ts).
  modellstand?: string;
};
const datei = (folder: string) => path.join(folder, 'plan', 'leiter.jsonl');

export function merken(folder: string, e: Eintrag) {
  try { fs.mkdirSync(path.join(folder, 'plan'), { recursive: true }); fs.appendFileSync(datei(folder), JSON.stringify(e) + '\n', 'utf8'); } catch { /* Messung verloren, Lauf laeuft weiter */ }
}

// Eine Runde messen: Tokens und Kosten aus dem LiteLLM Protokoll im Zeitfenster des Versuchs, Dauer von der Uhr.
// Laufen zwei Pakete derselben Stufe gleichzeitig, teilen sie sich das Fenster; die Erfolgsquote bleibt brauchbar.
export function messe(folder: string, dir: string, e: { paket: string; versuch: number; stufe: Stufe; seit: number; erfolg: boolean }) {
  let tok = 0; let kosten = 0; let modell = alias(e.stufe.rolle);
  // Die Modelle dieses Versuchs, für den Modellstand: sprang ein Ausweichmodell ein, stehen zwei Namen darin.
  let stand = modellstand(alias(e.stufe.rolle), []);
  try {
    const u = usage.sumWindow(dir, e.seit, Date.now());
    const g = u.roles[modell]; if (g) { tok = Math.round(g.tok); kosten = Math.round(g.cost * 10000) / 10000; }
    const mm = Object.values(u.modelle).find((x: any) => x.rolle === modell); if (mm) modell = String((mm as any).modell);
    const ms = Object.values(u.modelle).filter((x: any) => x.rolle === alias(e.stufe.rolle)).map((x: any) => String(x.modell));
    if (ms.length) stand = modellstand(alias(e.stufe.rolle), ms);
  } catch { /* ohne Protokoll bleibt die Zeile ohne Tokens */ }
  merken(folder, { at: new Date(e.seit).toISOString(), paket: e.paket, versuch: e.versuch, stufe: e.stufe.nr, rolle: e.stufe.rolle, modell, erfolg: e.erfolg, tokens: tok, dauerS: Math.round((Date.now() - e.seit) / 1000), kosten, modellstand: stand });
}

export function lies(folder: string): Eintrag[] {
  const f = datei(folder); if (!fs.existsSync(f)) return [];
  const out: Eintrag[] = [];
  for (const l of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    if (!l.trim()) continue;
    try { const e = JSON.parse(l); if (e && typeof e === 'object') out.push(e); } catch { /* kaputte Zeile auslassen */ }
  }
  return out;
}

export type Zeile = { rolle: string; modell: string; stufe: number; versuche: number; erfolge: number; quote: number; tokens: number; dauerS: number; rundenBisErfolg: number | null };
export type Summe = { zeilen: Zeile[]; versuche: number; erfolge: number; quote: number };

const runde = (x: number, n = 0) => (n > 0 ? Number(x.toFixed(n)) : Math.round(x));
const mittel = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const anzeige = (rolle: string) => (rolle || '?').replace(/^rolle-/, '');

// Auswertung je Rolle und Modell: Runden (Versuche), Erfolgsquote, Tokens je Runde und wie viele Anlaeufe ein
// Erfolg gebraucht hat. Eine Rolle kann ueber mehrere Modelle laufen (Abo statt LiteLLM), deshalb steht das Modell daneben.
export function summe(es: Eintrag[]): Summe {
  const gruppen = new Map<string, Eintrag[]>();
  for (const e of es) { const k = anzeige(String(e.rolle || '?')) + '|' + String(e.modell || '?'); const l = gruppen.get(k) || []; l.push(e); gruppen.set(k, l); }
  const zeilen: Zeile[] = [...gruppen.entries()].map(([k, l]) => {
    const [rolle, modell] = k.split('|');
    const erfolge = l.filter((e) => e.erfolg);
    return {
      rolle, modell, stufe: Math.min(...l.map((e) => Number(e.stufe) || 1)),
      versuche: l.length, erfolge: erfolge.length,
      quote: l.length ? runde(erfolge.length / l.length, 2) : 0,
      tokens: runde(mittel(l.map((e) => Number(e.tokens) || 0))),
      dauerS: runde(mittel(l.map((e) => Number(e.dauerS) || 0))),
      rundenBisErfolg: erfolge.length ? runde(mittel(erfolge.map((e) => Number(e.versuch) || 1)), 1) : null,
    };
  }).sort((a, b) => (a.stufe - b.stufe) || (b.versuche - a.versuche));
  const versuche = es.length; const erfolge = es.filter((e) => e.erfolg).length;
  return { zeilen, versuche, erfolge, quote: versuche ? runde(erfolge / versuche, 2) : 0 };
}
