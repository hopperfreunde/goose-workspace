// Schreibzugriffe auf das Register (plan/register.json) und den Eingang (plan/register-eingang.json).
// Reine Dateioperationen, keine HTTP-Logik. Importiert server/register.ts für Typen und Validierung.
import fs from 'node:fs';
import path from 'node:path';
import * as register from './register.ts';

const DATEI = (folder: string) => path.join(folder, 'plan', 'register.json');
const EINGANG = (folder: string) => path.join(folder, 'plan', 'register-eingang.json');
const START = (folder: string) => path.join(folder, 'plan', 'register-start.json');

const liesJson = <T,>(f: string, leer: T): T => {
  try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return leer; }
};
const schreibe = (f: string, obj: any) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, f);
};

function ladenIntern(folder: string): register.Register {
  return register.clean(liesJson(DATEI(folder), { version: 1, eintraege: [] }));
}

function sichern(folder: string, reg: register.Register) {
  const e = register.pruefen(reg); if (e) throw new Error(e);
  schreibe(DATEI(folder), reg);
}

// Rang: innerhalb eines Zustands entscheidet die Reihenfolge. Fehlt → 0.
function nextRang(liste: register.Eintrag[], zustand: register.Zustand): number {
  const max = liste.filter((x) => x.zustand === zustand).reduce((m, x) => Math.max(m, (x as any).rang || 0), 0);
  return max + 1;
}

// Ein ganzes Register sichern: braucht der Chronist, wenn er fehlende Verweise ergänzt hat.
export function sichereRegister(folder: string, reg: register.Register): void { sichern(folder, reg); }

// Einen neuen Eintrag anlegen. Er kommt in den Register-Zustand 'idee'.
export function anlegen(folder: string, b: {
  titel: string; text?: string; thema?: string; bereich?: string;
  gewicht?: register.Gewicht; gewichtGrund?: string; quelle?: register.Quelle;
}): register.Eintrag {
  const reg = ladenIntern(folder);
  const jetzt = new Date().toISOString();
  const e: register.Eintrag = {
    id: 'e-' + Math.random().toString(36).slice(2, 9),
    bereich: register.s(b.bereich || 'Allgemein', 80) || 'Allgemein',
    thema: register.s(b.thema || 'Allgemein', 80) || 'Allgemein',
    titel: register.s(b.titel, 200) || 'Ohne Titel',
    text: String(b.text || '').slice(0, 4000),
    zustand: 'idee',
    gewicht: b.gewicht || 'jetzt',
    gewichtGrund: register.s(b.gewichtGrund || 'neu festgehalten', 300),
    ausfuehrer: null,
    vorhaben: null,
    schritte: b.quelle ? [{ id: 'k0', titel: b.quelle.ueberschrift, quelle: b.quelle, zustand: 'offen' }] : [],
    erstellt: jetzt,
    geaendert: jetzt,
  };
  (e as any).rang = nextRang(reg.eintraege, 'idee');
  reg.eintraege.push(e);
  sichern(folder, reg);
  return e;
}

// Einen Eintrag ändern. Erlaubte Felder: titel, text, thema, bereich, zustand, gewicht, gewichtGrund, ausfuehrer, schritte, rang.
// Ausführer-Vergabe prüft Doppelbelegung.
export function aendern(folder: string, id: string, patch: Partial<register.Eintrag>): register.Eintrag | null {
  const reg = ladenIntern(folder);
  const i = reg.eintraege.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const alt = reg.eintraege[i];
  // Zustand und Gewicht nur aus der festen Liste. Sonst würde ein Tippfehler still zu «Idee».
  if (patch.zustand !== undefined && !register.ZUSTAENDE.includes(patch.zustand)) throw new Error('Diesen Zustand gibt es nicht: ' + String(patch.zustand));
  if (patch.gewicht !== undefined && !register.GEWICHTE.includes(patch.gewicht)) throw new Error('Dieses Gewicht gibt es nicht: ' + String(patch.gewicht));
  // Nur die erlaubten Felder übernehmen und durch dieselbe Prüfung wie beim Laden schicken.
  // Sonst könnte ein Aufruf beliebige Felder in die Registerdatei schreiben.
  const roh = { ...alt, ...patch, id: alt.id, erstellt: alt.erstellt, geaendert: new Date().toISOString() };
  const sauber = register.cleanEintrag({ ...roh, ausfuehrer: roh.ausfuehrer, schritte: roh.schritte }, roh.geaendert);
  if (!sauber) return null;
  const neu: register.Eintrag = { ...sauber, id: alt.id, erstellt: alt.erstellt };
  // Ausführer prüfen
  if (patch.ausfuehrer !== undefined) {
    const a = patch.ausfuehrer;
    if (a) {
      const doppelt = reg.eintraege.find((x) => x.id !== id && x.ausfuehrer && x.ausfuehrer.art === a.art && x.ausfuehrer.id === a.id);
      if (doppelt) throw new Error('Dieser Ausführer (' + a.art + ' ' + a.id + ') führt bereits den Eintrag ' + doppelt.titel + '. Nur einer darf daran arbeiten.');
    }
    neu.ausfuehrer = a;
  }
  // Rang darf nur gesetzt werden, wenn Zielzustand gleich oder explizit
  if (patch.rang !== undefined) (neu as any).rang = Math.max(0, Number(patch.rang));
  // Bei Zustandswechsel Rang neu setzen, falls nicht explizit gegeben
  if (patch.zustand && patch.zustand !== alt.zustand && patch.rang === undefined) {
    (neu as any).rang = nextRang(reg.eintraege, patch.zustand);
  }
  reg.eintraege[i] = neu;
  sichern(folder, reg);
  return neu;
}

// Einen Eintrag löschen
export function loeschen(folder: string, id: string): boolean {
  const reg = ladenIntern(folder);
  const n = reg.eintraege.length;
  reg.eintraege = reg.eintraege.filter((x) => x.id !== id);
  if (reg.eintraege.length === n) return false;
  sichern(folder, reg);
  return true;
}

// Reihenfolge der Einträge im Zustand 'geplant' ('Als Nächstes') setzen.
// Die IDs müssen existieren und in diesem Zustand sein; andere werden ignoriert.
export function reihenfolge(folder: string, ids: string[]): void {
  const reg = ladenIntern(folder);
  const map = new Map(reg.eintraege.map((e, i) => [e.id, i]));
  let r = 0;
  for (const id of ids) {
    const i = map.get(id);
    if (i !== undefined && reg.eintraege[i].zustand === 'geplant') {
      (reg.eintraege[i] as any).rang = r++;
    }
  }
  sichern(folder, reg);
}

// Ausführer reservieren. Wenn der Eintrag schon einen anderen hat → Fehler.
// Wenn er keinen hat und der Ausführer frei ist → setzen. Wenn er denselben hat → ok.
export function reserviere(folder: string, id: string, ausf: register.Ausfuehrer): { eintrag: register.Eintrag; fehler: string | null } {
  const reg = ladenIntern(folder);
  const i = reg.eintraege.findIndex((x) => x.id === id);
  if (i < 0) return { eintrag: null as any, fehler: 'Eintrag nicht gefunden' };
  const e = reg.eintraege[i];
  if (e.ausfuehrer && ausf && (e.ausfuehrer.art !== ausf.art || e.ausfuehrer.id !== ausf.id)) {
    return { eintrag: null as any, fehler: 'Der Eintrag ' + e.titel + ' wird bereits von ' + e.ausfuehrer.art + ' ' + e.ausfuehrer.id + ' bearbeitet.' };
  }
  const doppelt = reg.eintraege.find((x) => x.id !== id && x.ausfuehrer && x.ausfuehrer.art === ausf?.art && x.ausfuehrer.id === ausf?.id);
  if (doppelt && ausf) {
    return { eintrag: null as any, fehler: 'Dieser Ausführer (' + ausf.art + ' ' + ausf.id + ') führt bereits den Eintrag ' + doppelt.titel + '. Nur einer darf daran arbeiten.' };
  }
  const neu = { ...e, ausfuehrer: ausf, geaendert: new Date().toISOString() };
  if (ausf && e.zustand === 'idee') neu.zustand = 'geplant';
  if (ausf && e.zustand === 'geplant') neu.zustand = 'inArbeit';
  reg.eintraege[i] = neu;
  sichern(folder, reg);
  return { eintrag: neu, fehler: null };
}

// Eingang: unsichere Eingaben sammeln
type EingangEintrag = { id: string; text: string; thema?: string; erstellt: string };
function ladenEingang(folder: string): EingangEintrag[] {
  return liesJson(EINGANG(folder), []).map((x: any) => ({
    id: String(x.id || ''), text: String(x.text || ''),
    thema: x.thema ? String(x.thema) : undefined,
    erstellt: String(x.erstellt || '')
  })).filter((x) => x.id && x.text);
}
function sichernEingang(folder: string, liste: EingangEintrag[]) {
  schreibe(EINGANG(folder), liste);
}
export function eingangLesen(folder: string): EingangEintrag[] { return ladenEingang(folder); }
export function eingangAdd(folder: string, text: string, thema?: string): EingangEintrag {
  const liste = ladenEingang(folder);
  const e: EingangEintrag = { id: 'ein-' + Date.now(), text: text.slice(0, 4000), thema: thema ? register.s(thema, 80) : undefined, erstellt: new Date().toISOString() };
  liste.unshift(e);
  if (liste.length > 50) liste.length = 50;
  sichernEingang(folder, liste);
  return e;
}
export function eingangWeg(folder: string, id: string): boolean {
  const liste = ladenEingang(folder);
  const n = liste.length;
  const neu = liste.filter((x) => x.id !== id);
  if (neu.length === n) return false;
  sichernEingang(folder, neu);
  return true;
}
export function eingangZuordnen(folder: string, id: string, thema: string): register.Eintrag | null {
  const liste = ladenEingang(folder);
  const i = liste.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const e = liste[i];
  const regEintrag = anlegen(folder, { titel: e.text.slice(0, 80) || 'Idee', text: e.text, thema });
  liste.splice(i, 1);
  sichernEingang(folder, liste);
  return regEintrag;
}
