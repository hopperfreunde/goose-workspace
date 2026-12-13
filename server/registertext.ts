// Textstellen aus einer Datei im Projektordner lesen: eine Überschrift finden, daraus einen Absatz mit Marke.
// Rein und ohne Dateizugriff, damit die Regeln prüfbar sind. Das Register speichert nur den Verweis, nie den Text.

const stufe = (l: string) => (l.match(/^#+/) || [''])[0].length;
const ohneHashtag = (l: string) => l.replace(/^#+\s*/, '').trim();

// Überschriften vergleichen: Gross- und Kleinschreibung, doppelte Leerzeichen und eine Nummerierung davor zählen nicht.
export function gleicheUeberschrift(a: string, b: string): boolean {
  const n = (x: string) => String(x || '').replace(/\r/g, '').trim().replace(/\s+/g, ' ').toLowerCase().replace(/^\d+[a-z]?[.)]?\s+/, '');
  return n(a) === n(b) && n(a) !== '';
}

// Der Text unter einer Überschrift, bis zur nächsten Überschrift gleicher oder höherer Stufe.
export function abschnitt(doc: string, ueberschrift: string): string {
  const ls = String(doc || '').replace(/\r\n/g, '\n').split('\n');
  const start = ls.findIndex((l) => stufe(l) > 0 && gleicheUeberschrift(ohneHashtag(l), ueberschrift));
  if (start < 0) return '';
  const s0 = stufe(ls[start]); const out: string[] = [];
  for (let i = start + 1; i < ls.length; i++) { const st = stufe(ls[i]); if (st > 0 && st <= s0) break; out.push(ls[i]); }
  return out.join('\n').replace(/^\n+/, '').replace(/\s+$/, '');
}

// Der Absatz, der mit der Marke beginnt (etwa H2). «H2» trifft nicht auf «H2b» zu.
export function absatz(koerper: string, marke: string): string {
  const m = String(marke || '').trim(); if (!m) return '';
  if (istStandmarke(m)) { const t = absatzMarke(koerper, m); if (t) return t; }
  const teile = String(koerper || '').split(/\n\s*\n/);
  const esc = m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Erst am Absatzanfang (saubere Marke), sonst irgendwo im Absatz an einer Wortgrenze.
  // Die zweite Form faengt H8 ab, das mitten im Satz «Neuer Schritt H8» steht.
  let i = teile.findIndex((t) => new RegExp('^' + esc + '(?![\\w])', 'i').test(t.trim()));
  if (i < 0) i = teile.findIndex((t) => new RegExp('\\b' + esc + '\\b', 'i').test(t.trim()));
  if (i < 0) return '';
  return teile[i].trim();
}

// Unsichtbare Marke im Dokument: <!-- stand:w8e2 -->. Sie bleibt im Text stehen, ist aber nicht zu sehen.
// Die Marke gilt für den Absatz, in dem sie steht, und für die Überschrift darüber.
const istStandmarke = (marke: string) => /^stand:/i.test(String(marke || '').trim());
const markenMuster = (marke: string) => '<!--\\s*' + String(marke).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*-->';

// Der Absatz mit der unsichtbaren Marke (oder der Absatz, der die Marke als Wort enthält).
export function absatzMarke(doc: string, marke: string): string {
  const rx = new RegExp(markenMuster(marke), 'i');
  const teile = String(doc || '').replace(/\r\n/g, '\n').split(/\n\s*\n/);
  const i = teile.findIndex((t) => rx.test(t));
  return i < 0 ? '' : teile[i].trim();
}

// Alle Kapitel einer Beschreibung: jede Überschrift zweiter Stufe mit ihrem Text. Für Vorhaben ohne Registerverweis.
export function kapitel(doc: string): { id: string; titel: string; text: string }[] {
  const ls = String(doc || '').replace(/\r\n/g, '\n').split('\n');
  const out: { id: string; titel: string; text: string }[] = [];
  for (let i = 0; i < ls.length; i++) {
    if (stufe(ls[i]) !== 2) continue;
    const titel = ohneHashtag(ls[i]); const koerper: string[] = [];
    for (let j = i + 1; j < ls.length; j++) { const st = stufe(ls[j]); if (st > 0 && st <= 2) break; koerper.push(ls[j]); }
    out.push({ id: 'k' + out.length, titel, text: koerper.join('\n').trim() });
  }
  return out;
}

// Die Überschrift, unter der eine Marke steht. Für die Registerdatei, damit niemand sie von Hand suchen muss.
export function ueberschriftVon(doc: string, marke: string): string {
  const m = String(marke || '').trim(); if (!m) return '';
  if (istStandmarke(m)) {
    const rx = new RegExp(markenMuster(m), 'i'); let letzte = '';
    for (const l of String(doc || '').replace(/\r\n/g, '\n').split('\n')) {
      if (stufe(l) > 0) { letzte = ohneHashtag(l); continue; }
      if (rx.test(l)) return letzte;
    }
    return '';
  }
  const rx = new RegExp('^' + m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w])', 'i');
  let letzteStufe = 0; let letzte = '';
  for (const l of String(doc || '').replace(/\r\n/g, '\n').split('\n')) {
    const st = stufe(l);
    if (st > 0) { letzteStufe = st; letzte = ohneHashtag(l); continue; }
    if (letzteStufe > 0 && rx.test(l.trim())) return letzte;
  }
  return '';
}
