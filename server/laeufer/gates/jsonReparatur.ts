// JSON-Reparatur (Meta-Harness, Aufgabe 5).
// Warum: Modelle liefern JSON oft mit Codezaun, mit einem Satz davor oder mit einem nachgestellten Komma. Bisher
// führte das zum Rückfall auf die Planer-Rolle, obwohl der Inhalt brauchbar war. Gerettet werden nur äußere
// Schönheitsfehler: BOM, Codezaun, Vor- und Nachtext, Schlusskommas. Inhaltlich wird nichts korrigiert, also keine
// Anführungszeichen-Umwandlung und keine ergänzten Felder; sonst würde die Reparatur raten.
//
// Klammern und Anführungszeichen INNERHALB von Zeichenketten werden beim Zählen übersprungen (Review Focus 3).

export type JsonErgebnis =
  | { ok: true; wert: unknown; repariert: boolean }
  | { ok: false; grund: string };

function parse(t: string): { ok: true; wert: unknown } | { ok: false } {
  try {
    return { ok: true, wert: JSON.parse(t) };
  } catch {
    return { ok: false };
  }
}

// BOM am Anfang entfernen. Steht davor noch Leerraum, wird auch dieser weggelassen.
function ohneBom(t: string): string {
  return t.replace(/^\s*\uFEFF/, '');
}

// Umgebenden Codezaun entfernen (drei Backticks, optional mit Sprachangabe wie json).
function ohneZaun(t: string): string {
  const treffer = /```[ \t]*(?:json[ \t]*)?\r?\n?([\s\S]*?)```/i.exec(t);
  return treffer && treffer[1] !== undefined ? treffer[1] : t;
}

function ersterStart(t: string): number {
  const a = t.indexOf('{');
  const b = t.indexOf('[');
  if (a < 0) return b;
  if (b < 0) return a;
  return Math.min(a, b);
}

// Ende der zusammengehörigen Struktur ab `start`, Klammerzählung mit Zeichenketten und Escapes.
// -1 heißt: die Struktur ist nicht geschlossen (abgeschnitten).
function endeDerStruktur(t: string, start: number): number {
  let tiefe = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') { inString = true; continue; }
    if (c === '{' || c === '[') tiefe++;
    else if (c === '}' || c === ']') {
      tiefe--;
      if (tiefe === 0) return i + 1;
    }
  }
  return -1;
}

// Text vor dem ersten { oder [ und nach der passenden schließenden Klammer abschneiden.
function nurStruktur(t: string): string {
  const start = ersterStart(t);
  if (start < 0) return t;
  const ende = endeDerStruktur(t, start);
  return ende < 0 ? t.slice(start) : t.slice(start, ende);
}

// Nachgestellte Kommas vor } oder ] entfernen, außerhalb von Zeichenketten.
function ohneSchlussKommas(t: string): string {
  let aus = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inString) {
      aus += c;
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') { inString = true; aus += c; continue; }
    if (c === ',') {
      let j = i + 1;
      while (j < t.length && /\s/.test(t[j] ?? '')) j++;
      const naechstes = t[j];
      if (naechstes === '}' || naechstes === ']') continue; // Komma weglassen
    }
    aus += c;
  }
  return aus;
}

export function leseJsonRobust(text: string): JsonErgebnis {
  if (typeof text !== 'string' || text.trim() === '') {
    return { ok: false, grund: 'leere Antwort, kein JSON vorhanden' };
  }

  // Zuerst unverändert versuchen. Nur wenn das scheitert, werden die Reparaturen angewandt,
  // und zwar in der festgelegten Reihenfolge; nach jeder Stufe wird erneut geparst.
  const roh = parse(text);
  if (roh.ok) return { ok: true, wert: roh.wert, repariert: false };

  let t = text;
  for (const stufe of [ohneBom, ohneZaun, nurStruktur, ohneSchlussKommas]) {
    const neu = stufe(t);
    if (neu === t) continue;
    t = neu;
    const p = parse(t);
    if (p.ok) return { ok: true, wert: p.wert, repariert: true };
  }

  // Grund benennen, damit der Aufrufer ihn protokollieren kann.
  if (ersterStart(t) < 0) {
    return { ok: false, grund: 'keine JSON-Struktur gefunden (weder { noch [)' };
  }
  return { ok: false, grund: 'JSON unvollständig oder ungültig, auch nach Reparatur nicht lesbar' };
}
