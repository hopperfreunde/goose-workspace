// Gemerkter Entwurfssatz: Ein Lauf endet oft vorzeitig, weil ein Vorhaben oder ein Chat beginnt – dann ist der
// Leerlauf vorbei und der Prüfstand macht Platz. Damit ein guter Entwurf dabei nicht verloren geht und der Hüter
// nicht jedes Mal neue überlegt, legt der Abbruch seinen Satz hier ab. Der nächste Lauf misst genau diesen Satz
// noch einmal, von vorne und unter gleichen Bedingungen; erst ein vollständiger Lauf entscheidet über ihn.
//
// Seit dem 2. Dezember bleibt ein Entwurf auch nach einem vollständigen Lauf hier liegen, solange er nicht entschieden
// ist. Der Grund steht im Protokoll: In 24 Läufen mit Kandidaten kam fast jedes Mal ein neuer Name («planer-json-
// pflicht», «planer-json-strict», «planer-json-ausschliesslich» …) für dieselbe Idee, und jeder begann bei null
// Messungen. Ein einzelner Lauf kann bei einer Aufgabe, die derselben Fassung in 40 Prozent der Fälle gelingt, keinen
// Unterschied belegen. Deshalb sammelt ein Entwurf seine Durchgänge über mehrere Leerläufe, und das Urteil fällt über
// diese Reihe (server/pruefstand/streuung.ts), nicht über einen Glückstreffer.
import fs from 'node:fs';
import path from 'node:path';
import { daten } from './pfade.ts';
import type { Ergebnis } from './lauf.ts';

// Ein gemerkter Entwurf ist dasselbe wie ein Entwurf des Hüters, nur ohne Zeitpunkt: Name, Ursache und die
// vollständigen Rezeptdateien, damit er ohne neue Anfrage an den Hüter noch einmal messbar ist.
export type GemerkterEntwurf = { name: string; grund: string; dateien: Record<string, string> };
// Die Messreihe eines Entwurfs: je Durchgang ein Ergebnis. «ist» steht für die jetzige Fassung, damit das Urteil
// eine gleich lange Reihe zum Vergleichen hat; die übrigen Schlüssel sind Entwurfsnamen.
export type Reihen = Record<string, Ergebnis[]>;
// «lauf» ist die Kennung des angefangenen Laufs. Sie wird fortgeschrieben, damit ein abgebrochener Lauf im nächsten
// Leerlauf weiterläuft und seine schon vollständigen Messungen weiter mit den neuen gepaart werden können
// (server/pruefstand/fortsetzung.ts).
export type Gemerkt = { key: string; at: string; male: number; entwuerfe: GemerkterEntwurf[]; basis?: string; messungen?: Reihen; lauf?: string };

const datei = () => path.join(daten(), 'offen.json');

// Kurzer Fingerabdruck eines Rezepttexts. Ändert sich die jetzige Fassung – durch eine Übernahme oder von Hand –,
// sind die alten Messreihen nichts mehr wert und werden verworfen. Ohne diese Probe würde ein Entwurf gegen eine
// Fassung antreten, die es nicht mehr gibt.
export function basis(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export function lies(key: string): Gemerkt | null {
  try {
    const j = JSON.parse(fs.readFileSync(datei(), 'utf8').replace(/^\uFEFF/, ''));
    if (!j || j.key !== key || !Array.isArray(j.entwuerfe) || !j.entwuerfe.length) return null;
    // Unvollständig Gemerktes ist wertlos: ohne Dateien lässt sich nichts nachmessen.
    if (!j.entwuerfe.every((e: any) => e && e.dateien && Object.keys(e.dateien).length)) return null;
    return {
      key: String(j.key), at: String(j.at || ''), male: Number(j.male) || 0,
      entwuerfe: j.entwuerfe, basis: j.basis == null ? undefined : String(j.basis),
      messungen: j.messungen && typeof j.messungen === 'object' ? j.messungen : undefined,
      lauf: j.lauf == null ? undefined : String(j.lauf),
    };
  } catch { return null; }
}

// Merkt den Satz für den nächsten Lauf. «male» zählt, wie oft dieser Satz schon angefangen und abgebrochen wurde;
// das steht im Stand, damit man sieht, ob ein Entwurf immer wieder an derselben Stelle hängen bleibt. Die bisherigen
// Messreihen bleiben erhalten: ein Abbruch ist kein Grund, das schon Gemessene wegzuwerfen.
export function merke(key: string, entwuerfe: GemerkterEntwurf[], male = 0, basisText?: string, gemessen?: Reihen, lauf?: string) {
  if (!entwuerfe.length) return vergiss();
  const alt = lies(key);
  const basisWert = basisText == null ? alt?.basis : basis(basisText);
  const passt = !alt || basisWert == null || alt.basis === basisWert;
  const messungen = gemessen ?? (passt ? alt?.messungen : undefined);
  // Die Kennung bleibt nur erhalten, solange die Messreihen zur selben Fassung gehören. Sonst würde ein neuer Lauf
  // unter der Kennung eines alten weiterlaufen und Messungen verschiedener Rezeptstände paaren.
  const kennung = passt ? lauf ?? alt?.lauf : lauf;
  schreib({ key, at: new Date().toISOString(), male, entwuerfe, basis: basisWert, messungen, lauf: kennung } satisfies Gemerkt);
}

// Ein vollständiger Lauf, der den Entwurf nicht entscheidet: Er bleibt samt seinen Messreihen liegen, und der nächste
// Leerlauf misst denselben Text weiter. Das ist der Unterschied zwischen «der Vorschlag hat verloren» und «der
// Vorschlag ist noch nicht gemessen» – bei einer schwankenden Aufgabe ist das fast immer der zweite Fall.
export function fortsetzen(key: string, entwuerfe: GemerkterEntwurf[], messungen: Reihen, basisText: string, lauf?: string) {
  if (!entwuerfe.length) return vergiss();
  schreib({ key, at: new Date().toISOString(), male: 0, entwuerfe, basis: basis(basisText), messungen, lauf } satisfies Gemerkt);
}

// Nach einem entschiedenen Lauf – übernommen oder endgültig verworfen – darf der Hüter wieder selbst überlegen.
export function vergiss() {
  try { fs.rmSync(datei(), { force: true }); } catch { /* schon weg */ }
}

function schreib(o: Gemerkt) {
  try { fs.mkdirSync(path.dirname(datei()), { recursive: true }); fs.writeFileSync(datei(), JSON.stringify(o, null, 2) + '\n', 'utf8'); }
  catch { /* dann gibt es beim nächsten Lauf eben neue Entwürfe */ }
}
