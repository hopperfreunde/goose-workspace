// Das Archiv der Gleichstände (Pareto-Front). Der Prüfstand nimmt immer nur eine Fassung an; alles andere fällt weg,
// auch wenn es genauso oft bestand und dabei ein Viertel weniger verbrauchte. Genau diese Fassungen sind aber die
// billigsten Zwischenschritte: sie zeigen, wie eine Anweisung kürzer oder sparsamer wird, ohne schlechter zu werden.
// Deshalb bleibt, was in keiner Richtung schlechter ist als eine andere Fassung, im Archiv liegen und dient dem Hüter
// als Vorlage für den nächsten Entwurf.
//
// Zwei Regeln halten das Archiv sauber:
//  1. Nur Fassungen mit mindestens so vielen Treffern wie die jetzige kommen hinein. Ein billigeres Rezept, das
//     weniger Aufgaben besteht, ist kein Zwischenschritt, sondern ein Rückschritt – Qualität geht vor Preis.
//  2. Verglichen wird nur innerhalb desselben Rezepts, denn zwei verschiedene Dateien messen nicht dasselbe. Und
//     günstiger heißt mindestens ein Zehntel günstiger; ein paar Sekunden sind Messtoleranz und keine Front.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { daten } from './pfade.ts';

export type Masse = { treffer: number; tokens: number; dauer: number };
export type Eintrag = { at: string; key: string; name: string; herkunft: string; masse: Masse; stempel: string; dateien: Record<string, string> };
// Eine Vorlage, die der Hüter lesen soll: was diese Fassung anders macht. Nur der Name, die Zahlen und die geänderten
// Stellen, nicht das ganze Rezept – sonst kostet jede Anfrage ein Mehrfaches an Tokens für Text, den er schon kennt.
export type Saat = { name: string; herkunft: string; masse: Masse; stellen: { key: string; weg: string[]; dazu: string[] }[] };

export const TOLERANZ = 0.9; // ein Zehntel günstiger zählt als günstiger
export const HOECHSTENS = 12; // je Rezept; ältere fallen nach und nach heraus
const datei = () => path.join(daten(), 'front.json');

function lies(): Eintrag[] {
  try {
    const j = JSON.parse(fs.readFileSync(datei(), 'utf8'));
    return Array.isArray(j?.je) ? j.je.filter((e: any) => e && e.key && e.masse) : [];
  } catch { return []; }
}

function schreib(je: Eintrag[]) {
  try {
    fs.mkdirSync(path.dirname(datei()), { recursive: true });
    fs.writeFileSync(datei(), JSON.stringify({ je }, null, 1) + '\n', 'utf8');
  } catch { /* Archiv ist Beiwerk, ein Schreibfehler hält keinen Lauf an */ }
}

export function stempelVon(dateien: Record<string, string>): string {
  const roh = Object.keys(dateien).sort().map((k) => k + '\u0000' + dateien[k]).join('\u0001');
  return crypto.createHash('sha256').update(roh).digest('hex').slice(0, 12);
}

const zahl = (x: number) => Math.max(0, Number(x) || 0);
const guenstiger = (a: number, b: number) => zahl(a) > 0 && zahl(b) > 0 && zahl(b) <= zahl(a) * TOLERANZ;

// Schlägt b die Fassung a? Nur wenn b nirgends deutlich teurer ist und irgendwo besser: entweder ein Treffer mehr
// oder wenigstens eine Aufwandsachse ein Zehntel günstiger. Punkte zählen nicht, sie schwanken mit jedem Versuch.
export function dominiert(a: Eintrag, b: Eintrag): boolean {
  if (b.masse.treffer < a.masse.treffer) return false;
  if (guenstiger(b.masse.dauer, a.masse.dauer)) return false;
  if (guenstiger(b.masse.tokens, a.masse.tokens)) return false;
  return b.masse.treffer > a.masse.treffer
    || guenstiger(a.masse.dauer, b.masse.dauer)
    || guenstiger(a.masse.tokens, b.masse.tokens);
}

// Die Front eines Rezepts: alles, was von keinem anderen Eintrag geschlagen wird. Was übrig bleibt, ist ein
// Gleichstand oder ein echter Tausch (ein Treffer mehr gegen mehr Zeit).
export function front(alle: Eintrag[], key?: string): Eintrag[] {
  const teil = (key ? alle.filter((e) => e.key === key) : alle).filter((e) => e && e.masse);
  return teil.filter((e) => !teil.some((x) => x !== e && x.stempel !== e.stempel && dominiert(e, x)));
}

// Die Reihenfolge in der Anzeige: erst die meisten Treffer, dann das Günstigste. So steht oben, was als Vorlage am
// meisten taugt, und nicht das, was zufällig zuletzt gemessen wurde.
export function sortiert(es: Eintrag[]): Eintrag[] {
  return [...es].sort((a, b) => (b.masse.treffer - a.masse.treffer) || (a.masse.dauer - b.masse.dauer) || (a.masse.tokens - b.masse.tokens));
}

export type Aufnahme = { aufgenommen: boolean; grund: string };

// Eine gemessene Fassung anbieten. Aufgenommen wird sie nur, wenn sie so oft besteht wie die jetzige und danach noch
// auf der Front liegt. Derselbe Inhalt wird nicht doppelt geführt: eine erneute Messung aktualisiert die Zahlen.
export function merke(e: { key: string; name: string; herkunft: string; masse: Masse; dateien: Record<string, string>; at?: string }, o?: { mindestens?: number; hoechstens?: number }): Aufnahme {
  const key = String(e.key || '');
  if (!key) return { aufgenommen: false, grund: 'ohne Rezept kein Archivplatz' };
  const mindestens = Number(o?.mindestens ?? 0);
  if (zahl(e.masse.treffer) < mindestens) {
    return { aufgenommen: false, grund: 'besteht seltener als die jetzige Fassung (' + zahl(e.masse.treffer) + ' statt ' + mindestens + ' Aufgaben)' };
  }
  const stempel = stempelVon(e.dateien || {});
  const alle = lies();
  const eintrag: Eintrag = {
    at: String(e.at || new Date().toISOString()), key, name: String(e.name || e.key).slice(0, 60), herkunft: String(e.herkunft || ''),
    masse: { treffer: zahl(e.masse.treffer), tokens: zahl(e.masse.tokens), dauer: zahl(e.masse.dauer) },
    stempel, dateien: e.dateien || {},
  };
  const ohne = alle.filter((x) => !(x.key === key && x.stempel === stempel));
  const warDrin = alle.some((x) => x.key === key && x.stempel === stempel);
  // Nur die Einträge dieses Rezepts werden neu bestimmt und gekürzt, die anderen bleiben unangetastet.
  const andere = ohne.filter((x) => x.key !== key);
  const bisher = ohne.filter((x) => x.key === key);
  // Die beste Trefferlage im Archiv ist die Untergrenze: eine Fassung, die weniger Aufgaben besteht als eine, die
  // schon dort liegt, ist kein Zwischenschritt. Und sobald eine Fassung mehr Aufgaben besteht, fallen die schwächeren
  // aus dem Archiv – sonst stünde dort eine Vorlage, die weniger kann als die beste.
  const beste = Math.max(mindestens, eintrag.masse.treffer, ...bisher.map((x) => x.masse.treffer));
  if (eintrag.masse.treffer < beste) {
    return { aufgenommen: false, grund: 'besteht seltener als die beste Fassung im Archiv (' + eintrag.masse.treffer + ' statt ' + beste + ' Aufgaben)' };
  }
  // Ohne messbaren Vorteil kommt nichts hinein: zwei Prozent sind Messtoleranz. Sonst füllte sich das Archiv mit
  // Abschriften der Fassung, die schon dort liegt, und der Hüter bekäme lauter gleiche Vorlagen.
  const mehrTreffer = bisher.length > 0 && bisher.every((x) => x.masse.treffer < eintrag.masse.treffer);
  const sparsamer = bisher.some((x) => guenstiger(x.masse.dauer, eintrag.masse.dauer) || guenstiger(x.masse.tokens, eintrag.masse.tokens));
  if (bisher.length && !warDrin && !mehrTreffer && !sparsamer) {
    return { aufgenommen: false, grund: 'kein messbarer Vorteil gegenüber dem, was schon im Archiv liegt (weniger als ein Zehntel günstiger)' };
  }
  const dieses = sortiert(front([...bisher, eintrag].filter((x) => x.masse.treffer >= beste))).slice(0, o?.hoechstens || HOECHSTENS);
  schreib([...andere, ...dieses]);
  if (!dieses.some((x) => x.stempel === stempel)) {
    return { aufgenommen: false, grund: 'wird von einer anderen Fassung geschlagen: die besteht genauso oft und verbraucht weniger' };
  }
  return { aufgenommen: true, grund: warDrin ? 'war schon im Archiv, Zahlen nachgetragen' : 'neu auf der Front' };
}

export function stand(key: string): { key: string; eintraege: { name: string; herkunft: string; at: string; masse: Masse }[]; pfad: string } {
  return {
    key,
    eintraege: sortiert(front(lies(), key)).map((e) => ({ name: e.name, herkunft: e.herkunft, at: e.at, masse: e.masse })),
    pfad: datei(),
  };
}

// Die geänderten Zeilen zweier Anweisungen, als «weg» und «dazu». Zeilenweise und ohne Reihenfolge, weil hier nur
// interessiert, welche Regel hinzukam oder wegfiel – genau das, was der Hüter als Bausteinwechsel zitieren kann.
export function unterschiede(alt: string, neu: string, hoechstens = 4): { weg: string[]; dazu: string[] } {
  const a = new Set(String(alt || '').split('\n').map((l) => l.trim()).filter((l) => l.length > 2));
  const b = new Set(String(neu || '').split('\n').map((l) => l.trim()).filter((l) => l.length > 2));
  const kurz = (l: string) => (l.length > 200 ? l.slice(0, 197) + ' …' : l);
  return { weg: [...a].filter((l) => !b.has(l)).slice(0, hoechstens).map(kurz), dazu: [...b].filter((l) => !a.has(l)).slice(0, hoechstens).map(kurz) };
}

// Die Vorlagen für den Hüter: höchstens drei Fassungen, je Datei nur die geänderten Zeilen. «jetzt» liefert die
// Anweisung, die das Rezept gerade hat; fehlt sie, wird nur genannt, welche Datei anders ist.
export function saat(key: string, jetzt: (k: string) => string | undefined, o?: { hoechstens?: number; je?: number }): Saat[] {
  const es = sortiert(front(lies(), key)).slice(0, o?.hoechstens ?? 3);
  const out: Saat[] = [];
  for (const e of es) {
    const stellen: Saat['stellen'] = [];
    for (const [rel, text] of Object.entries(e.dateien || {})) {
      const k = rel.replace(/\.ya?ml$/i, '');
      const alt = jetzt(k);
      if (alt == null) { stellen.push({ key: k, weg: [], dazu: ['(neue Datei, im Archiv nicht übernehmbar)'] }); continue; }
      // Rezepte tragen mehr als den Anweisungsblock (Temperatur, Werkzeuge). Verglichen wird der Text, wie er ist.
      const d = unterschiede(alt, text, o?.je ?? 4);
      if (d.weg.length || d.dazu.length) stellen.push({ key: k, weg: d.weg, dazu: d.dazu });
    }
    if (stellen.length) out.push({ name: e.name, herkunft: e.herkunft, masse: e.masse, stellen });
  }
  return out;
}

// Der Text für die Anfrage an den Hüter. Kurz, weil er in jeden Entwurf mitgeht: Name, Zahlen, geänderte Stellen.
export function alsText(saaten: Saat[]): string {
  if (!saaten.length) return '';
  const zahl = (x: number) => String(Math.round(x));
  return saaten.map((s) => '### ' + s.name + ' (' + (s.herkunft === 'hueter' ? 'Hüter' : s.herkunft === 'ablage' ? 'Ablage' : s.herkunft) + '): '
    + s.masse.treffer + ' Aufgaben, ' + zahl(s.masse.dauer / 1000) + ' s'
    + (s.masse.tokens > 0 ? ', ' + Math.round(s.masse.tokens / 1000) + 'k Tokens' : '')
    + '\n' + s.stellen.map((st) => st.key + ':\n'
      + st.weg.map((l) => '  - ' + l).join('\n') + (st.weg.length && st.dazu.length ? '\n' : '')
      + st.dazu.map((l) => '  + ' + l).join('\n')).join('\n')).join('\n\n');
}
