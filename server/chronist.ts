// Der Chronist: er ordnet zu, verknüpft Textstellen und meldet Überholtes und Liegengebliebenes.
// Er verschiebt nichts, was Chris gesetzt hat: ergänzt werden ausschliesslich fehlende Verweise auf vorhandene
// Überschriften. Jede Änderung liegt im Register (plan/register.json), das versioniert ist, und ist damit rückgängig.
// Er läuft nur bei Ereignissen (Aufruf des Standes) und gedrosselt, damit er nicht im Hintergrund arbeitet.
import fs from 'node:fs';
import path from 'node:path';
import * as register from './register.ts';
import * as stelle from './registertext.ts';

// Wie oft der Chronist höchstens je Projekt nachsieht, und ab wann ein offener Punkt als liegengeblieben gilt.
export const DROSSEL_MS = 10 * 60 * 1000;
export const WIEDERVORLAGE_TAGE = 7;
// Wie viele Dateien und Überschriften er höchstens durchsieht: er soll nachrangig bleiben.
const MAX_DATEIEN = 120;

export type Art = 'verknuepfen' | 'ueberholt' | 'wiedervorlage';
export type Vorschlag = { eintrag: string; titel: string; art: Art; text: string; datei?: string; ueberschrift?: string };

const offen = (e: register.Eintrag) => ['idee', 'geplant', 'inArbeit', 'wartet'].includes(e.zustand);

// Alle Textdateien des Plans: die Überschriften darin sind die Stellen, auf die ein Eintrag zeigen kann.
function planDateien(folder: string): string[] {
  const raus: string[] = [];
  const sammle = (ordner: string, tiefe: number) => {
    let namen: string[] = [];
    try { namen = fs.readdirSync(ordner); } catch { return; }
    for (const n of namen.sort()) {
      if (raus.length >= MAX_DATEIEN) return;
      if (n.startsWith('.') || n === 'node_modules') continue;
      const voll = path.join(ordner, n);
      let istOrdner = false;
      try { istOrdner = fs.statSync(voll).isDirectory(); } catch { continue; }
      if (istOrdner) { if (tiefe > 0) sammle(voll, tiefe - 1); continue; }
      if (/\.md$/i.test(n)) raus.push(voll);
    }
  };
  sammle(path.join(folder, 'plan'), 1);
  return raus;
}

// Überschriften einer Datei mit ihrer Stufe, in der Reihenfolge des Dokuments.
function ueberschriften(doc: string): string[] {
  return String(doc || '').replace(/\r\n/g, '\n').split('\n')
    .filter((l) => /^#{1,6}\s+\S/.test(l))
    .map((l) => l.replace(/^#+\s*/, '').trim());
}

const alsText = (folder: string, datei: string) => path.relative(folder, datei).split(path.sep).join('/');

// Fehlende Verweise ergänzen: findet der Chronist eine Überschrift, die genauso heisst wie ein Schritt,
// trägt er sie als Quelle ein. Alles, was schon einen Verweis hat, bleibt unangetastet.
export function verknuepfen(folder: string, reg: register.Register): { reg: register.Register; geaendert: number } {
  const braucht = reg.eintraege.filter((e) => e.schritte.some((s) => !s.quelle));
  if (!braucht.length) return { reg, geaendert: 0 };
  const reg2 = register.clean(reg);
  let geaendert = 0;
  for (const datei of planDateien(folder)) {
    if (!braucht.some((e) => reg2.eintraege.find((x) => x.id === e.id)!.schritte.some((s) => !s.quelle))) break;
    let doc = '';
    try { doc = fs.readFileSync(datei, 'utf8').replace(/^\uFEFF/, ''); } catch { continue; }
    const kopf = ueberschriften(doc);
    if (!kopf.length) continue;
    for (const e of reg2.eintraege) {
      if (!braucht.some((x) => x.id === e.id)) continue;
      for (const sch of e.schritte) {
        if (sch.quelle) continue;
        const treffer = kopf.find((k) => stelle.gleicheUeberschrift(k, sch.titel));
        if (!treffer) continue;
        sch.quelle = { datei: alsText(folder, datei), ueberschrift: treffer };
        geaendert++;
      }
    }
  }
  return { reg: reg2, geaendert };
}

// Verweise, die ins Leere zeigen: die Überschrift gibt es nicht mehr. Chris entscheidet, was daraus wird.
export function ueberholt(folder: string, reg: register.Register): Vorschlag[] {
  const raus: Vorschlag[] = [];
  const zwischen = new Map<string, string[]>();
  for (const e of reg.eintraege) {
    if (!offen(e)) continue;
    for (const sch of e.schritte) {
      const q = sch.quelle; if (!q) continue;
      let kopf = zwischen.get(q.datei);
      if (!kopf) {
        let doc = '';
        try { doc = fs.readFileSync(path.join(folder, q.datei), 'utf8'); } catch { doc = ''; }
        kopf = ueberschriften(doc);
        zwischen.set(q.datei, kopf);
      }
      if (kopf.some((k) => stelle.gleicheUeberschrift(k, q.ueberschrift))) continue;
      raus.push({ eintrag: e.id, titel: e.titel, art: 'ueberholt', datei: q.datei, ueberschrift: q.ueberschrift, text: '«' + q.ueberschrift + '» steht nicht mehr in ' + q.datei });
      break;
    }
  }
  return raus;
}

// Offene Punkte, an denen sich lange nichts bewegt hat, kommen wieder auf den Tisch.
export function wiedervorlage(reg: register.Register, tage = WIEDERVORLAGE_TAGE, jetzt = Date.now()): Vorschlag[] {
  const grenze = jetzt - tage * 24 * 60 * 60 * 1000;
  return reg.eintraege
    .filter((e) => offen(e) && Date.parse(e.geaendert) < grenze)
    .sort((a, b) => Date.parse(a.geaendert) - Date.parse(b.geaendert))
    .map((e) => ({ eintrag: e.id, titel: e.titel, art: 'wiedervorlage' as Art, text: 'Liegt seit ' + Math.floor((jetzt - Date.parse(e.geaendert)) / 86400000) + ' Tagen' }));
}

// Ein Durchlauf: verknüpfen, prüfen, melden. Rein rechnend, damit ein Test ihn ohne Server fahren kann.
export function lauf(folder: string, reg: register.Register, jetzt = Date.now()): { reg: register.Register; geaendert: number; vorschlaege: Vorschlag[] } {
  const v = verknuepfen(folder, reg);
  return { reg: v.reg, geaendert: v.geaendert, vorschlaege: [...ueberholt(folder, v.reg), ...wiedervorlage(v.reg, WIEDERVORLAGE_TAGE, jetzt)] };
}
