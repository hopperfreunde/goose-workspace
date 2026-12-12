// Rückblickende Fehleranalyse (Meta-Harness, Aufgabe 9). Das Skript sieht sich die schon vorhandenen Läufe an und
// zählt, wie viele Fehlschläge mechanisch waren – also von Infrastruktur, vom Stillewächter oder von einem der
// bekannten Textmuster (CRLF, BOM, ENOENT, JSON, Schleife, 429, Timeout) verursacht wurden. Es ruft kein Modell auf,
// schreibt keine Daten um und liest höchstens die jüngsten zwanzig Fehlschläge je Modellstand.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Fehlerklasse } from '../laeufer/gates/fehlerklasse.ts';

// Die Muster aus Abschnitt 3 des Auftrags, in dieser Reihenfolge; Groß- und Kleinschreibung gilt nicht.
export const MECHANISCHE_MUSTER = ['CRLF', 'BOM', 'ENOENT', 'JSON', 'Schleife', 'Stillewächter', '429', 'Timeout'];
const GRENZE_JE_STAND = 20;
const MIN_JE_STAND = 8;

export type ZeileRoh = {
  at: string;
  lauf: string;              // Kennung des Laufs; mehrere Ergebnisse desselben Laufs teilen sie
  stand?: string;            // Modellstand; fehlt er, gilt «unbekannt»
  ok: boolean;
  text?: string;             // Fehlertext und Beleg, an dem die Muster gesucht werden
  klasse?: Fehlerklasse;     // gespeicherte Einordnung, falls der Lauf sie schon kennt
};

export type Gruppe = {
  stand: string; laeufe: number; fehlschlaege: number;
  infra: number; unklar: number; modell: number; mechanisch: number;
  anteilMechanisch: number | null; zuWenig: boolean; hinweis?: string;
};

export type Mechanisch = { at: string; lauf: string; stand: string; klasse: Fehlerklasse; muster: string };

export type Auswertung = {
  laeufe: number; versuche: number; fehlschlaege: number; fehlschlaegeGesamt: number;
  infra: number; unklar: number; modell: number; mechanisch: number;
  anteilInfra: number | null; anteilUnklar: number | null; anteilModell: number | null; anteilMechanisch: number | null;
  gruppen: Gruppe[]; mechanische: Mechanisch[]; hinweis: string;
};

const prozent = (teil: number, ganz: number): number | null => (ganz > 0 ? Math.round((teil / ganz) * 1000) / 10 : null);

export function standVon(z: ZeileRoh): string {
  const s = (z.stand || '').trim();
  return s || 'unbekannt';
}

// Zuerst ein gespeichertes Urteil, sonst die Textmuster. Die Reihenfolge der Regeln folgt Aufgabe 1:
// Infrastruktur vor Stillewächter vor Modell.
export function klasseVon(z: ZeileRoh): Fehlerklasse {
  if (z.klasse) return z.klasse;
  const t = z.text || '';
  // «429» steht für sich; eine 5xx Zahl zählt nur mit HTTP Bezug, sonst würde jede Testzahl wie «500» als
  // Serverfehler gelesen (im Altbestand genau so passiert).
  if (/\b429\b/.test(t) || /\bHTTP\b[^\n]{0,24}\b5\d\d\b|\b5\d\d\s+(Internal|Bad Gateway|Service Unavailable|Gateway Timeout|Server Error)/i.test(t)) return 'INFRA';
  if (/Netzabbruch|ECONNRESET|Prozessende vor dem ersten/i.test(t)) return 'INFRA';
  if (/Stillewächter/i.test(t)) return 'UNKLAR';
  return 'MODELL';
}

export function musterIn(text: string): string | null {
  const t = text || '';
  for (const m of MECHANISCHE_MUSTER) if (t.toLowerCase().includes(m.toLowerCase())) return m;
  return null;
}

export function auswerten(zeilen: ZeileRoh[]): Auswertung {
  const nachStand = new Map<string, { zeilen: ZeileRoh[]; laeufe: Set<string> }>();
  for (const z of zeilen || []) {
    const stand = standVon(z);
    const g = nachStand.get(stand) || { zeilen: [], laeufe: new Set<string>() };
    g.zeilen.push(z); g.laeufe.add(z.lauf);
    nachStand.set(stand, g);
  }

  const gruppen: Gruppe[] = [];
  const mechanische: Mechanisch[] = [];
  let laeufe = 0, versuche = 0, fehlschlaege = 0, gesamt = 0, infra = 0, unklar = 0, modell = 0, mechanisch = 0;

  for (const stand of [...nachStand.keys()].sort()) {
    const g = nachStand.get(stand)!;
    // Nur Fehlschläge zählen, und davon die jüngsten zwanzig. Der Rest des Standes bleibt für die Laufzahl erhalten.
    const fehler = g.zeilen.filter((z) => z.ok === false)
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, GRENZE_JE_STAND);

    const zg: Gruppe = { stand, laeufe: g.laeufe.size, fehlschlaege: fehler.length, infra: 0, unklar: 0, modell: 0, mechanisch: 0, anteilMechanisch: null, zuWenig: false };
    for (const z of fehler) {
      const k = klasseVon(z);
      if (k === 'INFRA') zg.infra++;
      else if (k === 'UNKLAR') zg.unklar++;
      else zg.modell++;
      const muster = musterIn(z.text || '');
      const istMechanisch = k !== 'MODELL' || muster !== null;
      if (istMechanisch) {
        zg.mechanisch++;
        mechanische.push({ at: z.at, lauf: z.lauf, stand, klasse: k, muster: muster || k });
      }
    }
    zg.anteilMechanisch = prozent(zg.mechanisch, zg.fehlschlaege);
    zg.zuWenig = zg.fehlschlaege < MIN_JE_STAND;
    if (zg.zuWenig) zg.hinweis = `zu wenig Daten (${zg.fehlschlaege})`;

    gruppen.push(zg);
    laeufe += zg.laeufe; versuche += g.zeilen.length; fehlschlaege += zg.fehlschlaege;
    gesamt += g.zeilen.filter((z) => z.ok === false).length;
    infra += zg.infra; unklar += zg.unklar; modell += zg.modell; mechanisch += zg.mechanisch;
  }

  mechanische.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return {
    laeufe, versuche, fehlschlaege, fehlschlaegeGesamt: gesamt, infra, unklar, modell, mechanisch,
    anteilInfra: prozent(infra, fehlschlaege), anteilUnklar: prozent(unklar, fehlschlaege),
    anteilModell: prozent(modell, fehlschlaege), anteilMechanisch: prozent(mechanisch, fehlschlaege),
    gruppen, mechanische, hinweis: fehlschlaege === 0 ? 'keine Fehlschläge' : '',
  };
}

// ---------------------------------------------------------------- Lesen der Ablagen (Befund 5)

function zeilenAus(datei: string): any[] {
  if (!fs.existsSync(datei)) return [];
  const out: any[] = [];
  for (const l of fs.readFileSync(datei, 'utf8').split(/\r?\n/)) {
    if (!l.trim()) continue;
    try { const o = JSON.parse(l); if (o && typeof o === 'object') out.push(o); } catch { /* kaputte Zeile auslassen */ }
  }
  return out;
}

// Je Prüfstandslauf eine Zeile mit mehreren Ergebnissen; jedes gescheiterte Ergebnis ist ein Fehlschlag.
export function liesLaeufe(datei: string): ZeileRoh[] {
  const out: ZeileRoh[] = [];
  for (const o of zeilenAus(datei)) {
    const lauf = `${o.at || '?'}|${o.key || '?'}`;
    for (const e of o.ergebnisse || []) {
      out.push({
        at: String(o.at || ''), lauf, stand: e.modellstand, ok: e.ok !== false,
        text: [e.fehler, e.beleg, e.status].filter(Boolean).join(' '), klasse: e.fehlerklasse,
      });
    }
  }
  return out;
}

// Umsetzerläufe eines Projekts: Erfolg oder Fehlschlag, aber ohne Belegtext. Ein Fehlschlag ohne Text lässt sich
// keinem Muster zuordnen und zählt deshalb als Modellfehler ohne mechanisches Kennzeichen.
export function liesLeiter(datei: string): ZeileRoh[] {
  return zeilenAus(datei).map((e) => ({
    at: String(e.at || ''), lauf: `leiter:${e.paket || '?'}#${e.versuch ?? '?'}`, stand: e.modellstand,
    ok: e.erfolg !== false, text: '', klasse: e.fehlerklasse,
  }));
}

export function sammle(datenOrdner: string, projektOrdner: string): ZeileRoh[] {
  return [
    ...liesLaeufe(path.join(datenOrdner, 'laeufe.jsonl')),
    ...liesLeiter(path.join(datenOrdner, 'versuche.jsonl')),
    ...liesLeiter(path.join(projektOrdner, 'plan', 'leiter.jsonl')),
  ];
}

// ---------------------------------------------------------------- Bericht

const zahl = (x: number | null): string => (x === null ? '–' : `${x.toFixed(1).replace('.', ',')} %`);

export function bericht(a: Auswertung, quelle: string, jetzt = new Date()): string {
  const z: string[] = [];
  z.push('# Fehleranalyse (Aufgabe 9)', '');
  z.push(`Quelle: ${quelle}. Erstellt am ${jetzt.toISOString().slice(0, 16).replace('T', ' ')}. Kein Modellaufruf, keine Daten verändert.`, '');
  z.push(`Gelesen: ${a.versuche} Versuchsergebnisse aus ${a.laeufe} Läufen. Fehlschläge in den Ablagen: ${a.fehlschlaegeGesamt};`,
    `ausgewertet werden je Modellstand die jüngsten ${GRENZE_JE_STAND}, also ${a.fehlschlaege} Fehlschläge.`, '');

  z.push('## Zahl der Läufe und Fehlschläge je Modellstand', '');
  z.push('| Modellstand | Läufe | Fehlschläge | mechanisch | Anteil |', '| --- | ---: | ---: | ---: | ---: |');
  for (const g of a.gruppen) {
    z.push(`| ${g.stand} | ${g.laeufe} | ${g.fehlschlaege} | ${g.mechanisch} | ${zahl(g.anteilMechanisch)}${g.hinweis ? ` – ${g.hinweis}` : ''} |`);
  }
  z.push('');

  z.push('## Anteile an allen gewerteten Fehlschlägen', '');
  if (a.fehlschlaege === 0) z.push(a.hinweis + '.');
  else {
    z.push(`INFRA ${a.infra} (${zahl(a.anteilInfra)}), UNKLAR ${a.unklar} (${zahl(a.anteilUnklar)}), MODELL ${a.modell} (${zahl(a.anteilModell)}).`, '');
    z.push(`Mechanisch im Sinne von Abschnitt 3: **${a.mechanisch} von ${a.fehlschlaege}** = ${zahl(a.anteilMechanisch)}.`);
    const klein = a.gruppen.filter((g) => g.zuWenig);
    if (klein.length) z.push('', `Hinweis: ${klein.map((g) => `${g.stand} hat ${g.hinweis!.replace('zu wenig Daten ', '')} Fehlschläge`).join(', ')}; für diese Stände ist die Quote nicht belastbar.`);
  }
  z.push('');

  z.push('## Mechanische Fehler im Einzelnen', '');
  if (!a.mechanische.length) z.push('Keine.');
  else {
    z.push('| Datum | Lauf | Modellstand | Klasse | Ausdruck |', '| --- | --- | --- | --- | --- |');
    for (const m of a.mechanische) z.push(`| ${m.at.slice(0, 16).replace('T', ' ')} | ${m.lauf} | ${m.stand} | ${m.klasse} | ${m.muster} |`);
  }
  z.push('');
  return z.join('\n');
}

// ---------------------------------------------------------------- Aufruf von der Kommandozeile

function istHaupt(): boolean {
  const argv = process.argv[1];
  return Boolean(argv) && path.resolve(argv) === path.resolve(fileURLToPath(import.meta.url));
}

if (istHaupt()) {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const datenOrdner = process.env.GOOSE_PRUEFSTAND_DATEN?.trim() || path.join(ROOT, 'data', 'pruefstand');
  const projekt = process.argv[2] || ROOT;
  const a = auswerten(sammle(datenOrdner, projekt));
  const ziel = path.join(ROOT, 'docs', 'meta-harness', 'messung.md');
  fs.mkdirSync(path.dirname(ziel), { recursive: true });
  fs.writeFileSync(ziel, bericht(a, `${datenOrdner} und ${path.join(projekt, 'plan', 'leiter.jsonl')}`), 'utf8');
  console.log(`messung.md geschrieben: ${a.fehlschlaege} Fehlschläge, ${a.mechanisch} mechanisch (${zahl(a.anteilMechanisch)}).`);
}
