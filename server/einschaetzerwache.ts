// Die Wache vor dem Einschätzen: Zwei Fehler aus dem Vorhaben Nr. 5 werden hier abgefangen, bevor sie in die Liste
// wandern. Reine Rechnung, kein Modellaufruf, damit derselbe Code auch in Tests läuft.
//
// 1. Das falsche Projekt. Die Beschreibung sagte «Im Projekt Tamagotchi …», das Vorhaben wurde aber im Projekt
//    «Goose Workspace» angelegt. Der Lauf arbeitete dann im fremden Programm, fand die Stelle nicht und erfand sie.
// 2. Die erfundene Sondierung. Lag im Projektordner kein Code, blieb dem Einschätzer nichts zu lesen – er nannte
//    trotzdem Schichten, Schnittstellen und Einstiegspunkte. Diese Angaben gehen nicht mehr als Befund an den Lauf.

export type Projekt = { id?: string; name: string };

// Für den Vergleich: Gross- und Kleinschreibung, Umlaute und doppelte Leerzeichen zählen nicht. Bindestriche
// bleiben stehen, denn sie binden enger als ein Leerzeichen: «Tamagotchi-artig» beschreibt eine Art, es nennt nicht
// das Projekt. Wer «Tamagotchi-Stopplinie» schreibt, wird hier nicht erkannt – ein übersehener Fall ist harmloser
// als ein zu Unrecht gesperrtes Vorhaben, und der Lauf prüft am Ordner noch einmal nach.
export function falten(t: unknown): string {
  return String(t ?? '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9-]+/g, ' ')
    .replace(/-+/g, '-').replace(/^-|-$/g, '').trim();
}

const kommtVor = (heu: string, nadel: string) => !!nadel && (' ' + heu + ' ').includes(' ' + nadel + ' ');

// Ein Projektname, der auch als einzelnes Wort vorkommen darf: «Tamagotchi» ja, «Jarvis selbst» nur ganz.
// Das erste Wort zählt nur, wenn es lang genug und bei keinem anderen Projekt der Anfang ist.
function suchformen(name: string, alle: string[]): string[] {
  const ganz = falten(name); if (!ganz) return [];
  const out = new Set<string>([ganz]);
  if (ganz.includes(' ')) out.add(ganz.replace(/ /g, '-')); // «Goose-Workspace» ist dasselbe Projekt wie «Goose Workspace»
  const erst = ganz.split(' ')[0];
  if (erst.length >= 5 && erst !== ganz && alle.filter((n) => falten(n).startsWith(erst + ' ')).length <= 1) out.add(erst);
  return [...out];
}

// Nennt der Text ein anderes Projekt, aber nicht das eigene? Dann gehört das Vorhaben dorthin.
// Gibt den Namen des fremden Projekts zurück (sonst leer).
export function anderesProjekt(text: string, eigenes: string, alle: Projekt[]): string {
  const heu = falten(text); if (!heu) return '';
  const namen = alle.map((p) => String(p?.name || '')).filter(Boolean);
  if (suchformen(eigenes, namen).some((f) => kommtVor(heu, f))) return ''; // das eigene Projekt steht im Text: alles gut
  for (const n of namen) {
    if (falten(n) === falten(eigenes)) continue;
    if (suchformen(n, namen).some((f) => kommtVor(heu, f))) return n;
  }
  return '';
}

const OHNE_CODE = 'Ohne Code-Blick: Im Projektordner liegt kein Programmcode, deshalb war keine Sondierung im Code möglich. '
  + 'Angaben zu Dateien, Routen, Schichten und Einstiegspunkten wären hier geraten; sie stehen darum bewusst nicht in dieser Einschätzung. '
  + 'Vor dem Lauf muss im Projekt der Ordner mit dem Programm eingetragen sein.';

const stufe = (l: string) => (l.match(/^#+/) || [''])[0].length;
const titelVon = (l: string) => l.replace(/^#+\s*/, '').trim().toLowerCase().replace(/[^a-zäöüß]+/g, '');

// Den Abschnitt «Sondierung» durch den ehrlichen Satz ersetzen; fehlt er, wird er angehängt.
export function sondierungOhneCode(doc: string): string {
  const ls = String(doc ?? '').replace(/\r\n/g, '\n').split('\n');
  const start = ls.findIndex((l) => stufe(l) === 2 && titelVon(l) === 'sondierung');
  if (start < 0) return ls.join('\n').replace(/\s+$/, '') + '\n\n## Sondierung\n' + OHNE_CODE + '\n';
  let ende = ls.length;
  for (let i = start + 1; i < ls.length; i++) { const k = stufe(ls[i]); if (k > 0 && k <= 2) { ende = i; break; } }
  return [...ls.slice(0, start + 1), OHNE_CODE, '', ...ls.slice(ende)].join('\n');
}

// Dieselbe Behandlung für einen ganzen Entwurf des Einschätzers (beschreibung kann fehlen).
export function entwurfOhneCode<T extends { beschreibung?: string }>(e: T): T {
  if (!e || typeof e !== 'object') return e;
  return { ...e, beschreibung: sondierungOhneCode(String(e.beschreibung || '')) };
}
