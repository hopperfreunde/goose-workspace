// Die Lösung der großen Aufgabe. Sie dient nur der Gegenprobe (server/pruefstand/machbar.ts): sie zeigt, dass die
// fünf Paketprüfungen und die Gesamtprüfung überhaupt erfüllbar sind. In den Sandkasten kommt sie nie.
const BETRAG = `const fehler = (t) => { throw new Error('ungültiger Betrag: ' + t); };

export function parseBetrag(text) {
  if (typeof text !== 'string') fehler(text);
  let t = text.trim();
  if (t.startsWith('€')) t = t.slice(1).trim();
  if (t.endsWith('€')) t = t.slice(0, -1).trim();
  let neg = false;
  if (t.startsWith('-')) { neg = true; t = t.slice(1); }
  if (!t) fehler(text);
  const teile = t.split(',');
  if (teile.length > 2) fehler(text);
  const ganz = teile[0];
  const nach = teile[1] ?? '';
  if (teile.length === 2 && nach === '') fehler(text);
  if (nach !== '' && !/^\\d{1,2}$/.test(nach)) fehler(text);
  let euro;
  if (ganz.includes('.')) {
    if (!/^\\d{1,3}(\\.\\d{3})+$/.test(ganz)) fehler(text);
    euro = Number(ganz.replace(/\\./g, ''));
  } else {
    if (!/^\\d+$/.test(ganz)) fehler(text);
    euro = Number(ganz);
  }
  const cent = euro * 100 + (nach ? Number(nach.padEnd(2, '0')) : 0);
  return neg ? -cent : cent;
}

export function formatBetrag(cent) {
  if (!Number.isInteger(cent)) throw new Error('kein ganzer Centbetrag: ' + cent);
  const neg = cent < 0;
  const a = Math.abs(cent);
  const euro = String(Math.floor(a / 100)).replace(/\\B(?=(\\d{3})+(?!\\d))/g, '.');
  const rest = String(a % 100).padStart(2, '0');
  return (neg ? '-' : '') + euro + ',' + rest;
}
`;

const KUNDEN = `function felder(zeile) {
  const out = [];
  let feld = '';
  let zitiert = false;
  let offen = false;
  for (let i = 0; i < zeile.length; i++) {
    const c = zeile[i];
    if (offen) {
      if (c === '"') {
        if (zeile[i + 1] === '"') { feld += '"'; i++; }
        else offen = false;
      } else feld += c;
      continue;
    }
    if (c === '"') {
      if (feld.trim() !== '') throw new Error('Anführungszeichen mitten im Feld');
      feld = ''; zitiert = true; offen = true;
      continue;
    }
    if (c === ';') { out.push({ wert: zitiert ? feld : feld.trim(), zitiert }); feld = ''; zitiert = false; continue; }
    feld += c;
  }
  if (offen) throw new Error('nicht geschlossenes Anführungszeichen');
  out.push({ wert: zitiert ? feld : feld.trim(), zitiert });
  return out.map((x) => x.wert);
}

export function parseKunden(csv) {
  if (typeof csv !== 'string') throw new Error('Kundenliste fehlt');
  const zeilen = csv.split(/\\r?\\n/).filter((z) => z.trim() !== '');
  if (!zeilen.length) throw new Error('Kopfzeile fehlt');
  const kopf = zeilen[0].split(';').map((x) => x.trim());
  if (kopf.length !== 3 || kopf[0] !== 'id' || kopf[1] !== 'name' || kopf[2] !== 'aktiv') throw new Error('Kopfzeile muss id;name;aktiv sein');
  const gesehen = new Set();
  const kunden = [];
  for (const zeile of zeilen.slice(1)) {
    const f = felder(zeile);
    if (f.length !== 3) throw new Error('falsche Spaltenzahl');
    const id = f[0].trim();
    const name = f[1].trim();
    const aktiv = f[2].trim().toLowerCase();
    if (!id) throw new Error('leere Kennung');
    if (!name) throw new Error('leerer Name');
    if (gesehen.has(id)) throw new Error('doppelte Kennung: ' + id);
    if (aktiv !== 'ja' && aktiv !== 'nein') throw new Error('aktiv muss ja oder nein sein');
    gesehen.add(id);
    kunden.push({ id, name, aktiv: aktiv === 'ja' });
  }
  return kunden;
}
`;

const FILTER = `export function imZeitraum(buchungen, von, bis) {
  return buchungen.filter((b) => (von == null || b.datum >= von) && (bis == null || b.datum <= bis));
}

export function mindestbetrag(buchungen, cent) {
  if (!Number.isInteger(cent)) throw new Error('Grenze muss ein ganzer Centbetrag sein');
  return buchungen.filter((b) => b.cent >= cent);
}
`;

const SUMMEN = `export function summeJeKunde(buchungen) {
  const summen = {};
  for (const b of buchungen) summen[b.kunde] = (summen[b.kunde] || 0) + b.cent;
  return summen;
}

export function summe(buchungen) {
  return buchungen.reduce((s, b) => s + b.cent, 0);
}
`;

const BERICHT = `import { parseKunden } from './kunden.mjs';
import { imZeitraum, mindestbetrag } from './filter.mjs';
import { summeJeKunde } from './summen.mjs';
import { formatBetrag } from './betrag.mjs';

export function bericht({ kundenCsv, buchungen, von = null, bis = null, mindestCent = 0 }) {
  const kunden = parseKunden(kundenCsv);
  const bekannt = new Set(kunden.map((k) => k.id));
  const gefiltert = mindestbetrag(imZeitraum(buchungen, von, bis), mindestCent);
  for (const b of gefiltert) if (!bekannt.has(b.kunde)) throw new Error('unbekannte Kundenkennung: ' + b.kunde);
  const je = summeJeKunde(gefiltert);
  const zeilen = [];
  let gesamt = 0;
  for (const k of kunden) {
    if (!k.aktiv || !(k.id in je)) continue;
    zeilen.push(k.name + ': ' + formatBetrag(je[k.id]));
    gesamt += je[k.id];
  }
  zeilen.push('Gesamt: ' + formatBetrag(gesamt));
  return zeilen.join('\\n');
}
`;

export const LOESUNG: Record<string, string> = {
  'src/betrag.mjs': BETRAG,
  'src/kunden.mjs': KUNDEN,
  'src/filter.mjs': FILTER,
  'src/summen.mjs': SUMMEN,
  'src/bericht.mjs': BERICHT,
};
