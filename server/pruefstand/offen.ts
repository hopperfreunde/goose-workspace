// Gemerkter Entwurfssatz: Ein Lauf endet oft vorzeitig, weil ein Vorhaben oder ein Chat beginnt – dann ist der
// Leerlauf vorbei und der Prüfstand macht Platz. Damit ein guter Entwurf dabei nicht verloren geht und der Hüter
// nicht jedes Mal neue überlegt, legt der Abbruch seinen Satz hier ab. Der nächste Lauf misst genau diesen Satz
// noch einmal, von vorne und unter gleichen Bedingungen; erst ein vollständiger Lauf entscheidet über ihn.
import fs from 'node:fs';
import path from 'node:path';
import { daten } from './pfade.ts';

// Ein gemerkter Entwurf ist dasselbe wie ein Entwurf des Hüters, nur ohne Zeitpunkt: Name, Ursache und die
// vollständigen Rezeptdateien, damit er ohne neue Anfrage an den Hüter noch einmal messbar ist.
export type GemerkterEntwurf = { name: string; grund: string; dateien: Record<string, string> };
export type Gemerkt = { key: string; at: string; male: number; entwuerfe: GemerkterEntwurf[] };

const datei = () => path.join(daten(), 'offen.json');

export function lies(key: string): Gemerkt | null {
  try {
    const j = JSON.parse(fs.readFileSync(datei(), 'utf8').replace(/^\uFEFF/, ''));
    if (!j || j.key !== key || !Array.isArray(j.entwuerfe) || !j.entwuerfe.length) return null;
    // Unvollständig Gemerktes ist wertlos: ohne Dateien lässt sich nichts nachmessen.
    if (!j.entwuerfe.every((e: any) => e && e.dateien && Object.keys(e.dateien).length)) return null;
    return { key: String(j.key), at: String(j.at || ''), male: Number(j.male) || 0, entwuerfe: j.entwuerfe };
  } catch { return null; }
}

// Merkt den Satz für den nächsten Lauf. «male» zählt, wie oft dieser Satz schon angefangen und abgebrochen wurde;
// das steht im Stand, damit man sieht, ob ein Entwurf immer wieder an derselben Stelle hängen bleibt.
export function merke(key: string, entwuerfe: GemerkterEntwurf[], male = 0) {
  if (!entwuerfe.length) return vergiss();
  schreib({ key, at: new Date().toISOString(), male, entwuerfe } satisfies Gemerkt);
}

// Nach einem vollständig durchgemessenen Lauf ist der Satz entschieden, gleich wie das Urteil ausfällt. Danach darf
// der Hüter wieder selbst überlegen.
export function vergiss() {
  try { fs.rmSync(datei(), { force: true }); } catch { /* schon weg */ }
}

function schreib(o: Gemerkt) {
  try { fs.mkdirSync(path.dirname(datei()), { recursive: true }); fs.writeFileSync(datei(), JSON.stringify(o, null, 2) + '\n', 'utf8'); }
  catch { /* dann gibt es beim nächsten Lauf eben neue Entwürfe */ }
}
