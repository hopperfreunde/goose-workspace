// Gemeinsamer Leser der Abnahmekriterien (Fahrplan S5, Prüfbericht B2). Reine Funktionen ohne Dateizugriff, damit Server
// (Zähler, Haken, Prüfer) und Oberfläche (web/src/slicesModel.ts) dieselbe Datei nutzen und dieselben Kriterien meinen.
// Form in der Beschreibung: Abschnitt «## Abnahmekriterien», je Zeile ein Punkt, vorne die Kennung: «- K1 [Server] …».
// Die Kennung ist der Schlüssel: Ein Haken an K2 bleibt, wenn der Text von K2 umformuliert wird.
// Alte Beschreibungen ohne Kennung werden beim Lesen der Reihe nach durchnummeriert; ihr Schlüssel bleibt der Text wie bisher.

export type Kriterium = { id: string; text: string; key: string; mitKennung: boolean };
export const MAX_KRITERIEN = 20;

const KENNUNG = /^K(\d{1,3})(?![\w])\s*[:.)\-–]?\s*/i;
const AUFZ = /^\s*(?:[-*+]|\d+[.)])\s*/;
const stufe = (l: string) => (l.match(/^#+/) || [''])[0].length;

// Textschlüssel (alte Regel): Groß und Kleinschreibung, Aufzählungszeichen und Satzzeichen am Rand zählen nicht
export function kriteriumKey(t: unknown): string {
  return String(t ?? '').replace(/\s+/g, ' ').replace(/^(?:[-*+]|\d+[.)])\s*/, '').replace(/[\s.;:,]+$/, '').trim().toLowerCase().slice(0, 160);
}
export const istKennung = (k: unknown) => /^K\d{1,3}$/.test(String(k ?? ''));

// Zeilenbereich des Abschnitts: [erste Zeile nach der Überschrift, Ende exklusiv], oder null
function bereich(ls: string[]): [number, number] | null {
  const start = ls.findIndex((l) => stufe(l) > 0 && l.replace(/^#+\s*/, '').trim().toLowerCase() === 'abnahmekriterien');
  if (start < 0) return null;
  const oben = stufe(ls[start]); let ende = ls.length;
  for (let i = start + 1; i < ls.length; i++) { const k = stufe(ls[i]); if (k > 0 && k <= oben) { ende = i; break; } }
  return [start + 1, ende];
}
const zaehlt = (rest: string) => !!rest && !/^\(.*\)$/.test(rest);

export function lesen(doc: string): Kriterium[] {
  const ls = String(doc || '').replace(/\r\n/g, '\n').split('\n'); const b = bereich(ls);
  if (!b) return [];
  const roh = ls.slice(b[0], b[1]).map((l) => l.replace(AUFZ, '').trim()).filter(zaehlt);
  const vergeben = new Set<number>();
  const teile = roh.map((l) => { const m = l.match(KENNUNG); if (m && zaehlt(l.slice(m[0].length).trim())) { const n = Number(m[1]); if (!vergeben.has(n)) { vergeben.add(n); return { n, text: l.slice(m[0].length).trim() }; } } return { n: 0, text: l }; });
  let frei = 1; const naechste = () => { while (vergeben.has(frei)) frei++; vergeben.add(frei); return frei; };
  return teile.slice(0, MAX_KRITERIEN).map((t) => t.n
    ? { id: 'K' + t.n, text: t.text, key: 'K' + t.n, mitKennung: true }
    : { id: 'K' + naechste(), text: t.text, key: kriteriumKey(t.text), mitKennung: false });
}

// Schreibt fehlende Kennungen in den Abschnitt (neue Beschreibungen vom Einschätzer). Bestehende Kennungen bleiben.
// nurErgaenzen: nur, wenn schon mindestens eine Zeile eine Kennung hat (alte Beschreibungen bleiben unberührt).
export function kennungenSetzen(doc: string, nurErgaenzen = false): string {
  const crlf = /\r\n/.test(String(doc || '')); const ls = String(doc || '').replace(/\r\n/g, '\n').split('\n'); const b = bereich(ls);
  if (!b) return doc;
  const idx: number[] = []; const vergeben = new Set<number>();
  for (let i = b[0]; i < b[1]; i++) {
    const rest = ls[i].replace(AUFZ, '').trim(); if (!zaehlt(rest)) continue;
    const m = rest.match(KENNUNG); if (m && zaehlt(rest.slice(m[0].length).trim()) && !vergeben.has(Number(m[1]))) vergeben.add(Number(m[1])); else idx.push(i);
  }
  if (!idx.length || (nurErgaenzen && !vergeben.size)) return doc;
  let frei = 1;
  for (const i of idx) {
    while (vergeben.has(frei)) frei++; vergeben.add(frei);
    const auf = (ls[i].match(AUFZ) || [''])[0]; const rest = ls[i].slice(auf.length).trim();
    ls[i] = (auf.trim() ? auf : '- ') + 'K' + frei + ' ' + rest.replace(KENNUNG, '');
  }
  const out = ls.join('\n'); return crlf ? out.replace(/\n/g, '\r\n') : out;
}

// Neue Punkte in den Abschnitt «Abnahmekriterien» aufnehmen (Fassung aus einem Vorschlag, S13).
// Fehlt der Abschnitt, entsteht er am Ende. Fehlende Kennungen vergibt kennungenSetzen.
export function punkteAnhaengen(doc: string, punkte: string[]): string {
  const crlf = /\r\n/.test(String(doc || ''));
  const ls = String(doc || '').replace(/\r\n/g, '\n').split('\n');
  const neu = (Array.isArray(punkte) ? punkte : []).map((p) => String(p ?? '').replace(/^\s*(?:[-*+]|\d+[.)])\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean).map((p) => '- ' + p);
  if (!neu.length) return doc;
  const b = bereich(ls);
  if (b) ls.splice(b[1], 0, ...neu);
  else { const rumpf = ls.join('\n').replace(/\s+$/, ''); return kennungenSetzen((rumpf ? rumpf + '\n\n' : '') + '## Abnahmekriterien\n' + neu.join('\n') + '\n'); }
  const out = ls.join('\n');
  return kennungenSetzen(crlf ? out.replace(/\n/g, '\r\n') : out);
}

// Welche Kriterien sind abgehakt? Ein Haken zählt über die Kennung oder (alte Haken) über den Textschlüssel.
export function abgehakt(liste: Kriterium[], abnahme: unknown): { liste: (Kriterium & { drin: boolean })[]; ok: number } {
  const ks = new Set<string>(); const ts = new Set<string>();
  for (const a of Array.isArray(abnahme) ? abnahme : []) { const k = String((a as any)?.k || ''); if (k) ks.add(k); const t = kriteriumKey((a as any)?.text); if (t) ts.add(t); }
  const out = liste.map((k) => ({ ...k, drin: ks.has(k.key) || ks.has(kriteriumKey(k.text)) || (!k.mitKennung && ts.has(k.key)) }));
  return { liste: out, ok: out.filter((x) => x.drin).length };
}

// Für den Prüfer: je Kriterium eine Zeile «K1: Text»
export const alsPrueferListe = (liste: Kriterium[]) => liste.map((k) => k.id + ': ' + k.text).join('\n');
