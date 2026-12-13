// Der Koordinator eines Projekts: genau ein Chat, der andere Chats leitet.
// Abgelegt in den Einstellungen der App (keine Schemaänderung):
//   koordinator.<projektId>        die Kennung des Koordinator-Chats
//   koordinator.chats.<projektId>  die Chats, die er leitet, als JSON-Liste
// Die Einträge selbst bleiben im Register; hier steht nur, wer wen führt.
import fs from 'node:fs';
import path from 'node:path';
import type { Db } from './db.ts';

export type Stand = { chat: string | null; geleitet: string[] };

const schluessel = (projectId: string) => 'koordinator.' + projectId;
const listenSchluessel = (projectId: string) => 'koordinator.chats.' + projectId;

export function lies(db: Db, projectId: string): Stand {
  let geleitet: string[] = [];
  try {
    const roh = JSON.parse(db.getSetting(listenSchluessel(projectId)) || '[]');
    if (Array.isArray(roh)) geleitet = roh.filter((x: any) => typeof x === 'string');
  } catch { geleitet = []; }
  const chat = db.getSetting(schluessel(projectId)) || null;
  return { chat, geleitet: geleitet.filter((id) => id !== chat) };
}

export function setzeChat(db: Db, projectId: string, chatId: string): void {
  db.setSetting(schluessel(projectId), chatId);
}

// Einen Chat übergeben. Der Koordinator selbst und fremde Chats bleiben draußen.
export function uebergeben(db: Db, projectId: string, chatId: string): { stand: Stand; fehler: string | null } {
  const stand = lies(db, projectId);
  if (!stand.chat) return { stand, fehler: 'Dieses Projekt hat noch keinen Koordinator.' };
  if (chatId === stand.chat) return { stand, fehler: 'Der Koordinator kann sich nicht selbst leiten.' };
  const chat = db.chat(chatId);
  if (!chat) return { stand, fehler: 'Diesen Chat gibt es nicht.' };
  if (chat.project_id !== projectId) return { stand, fehler: 'Dieser Chat gehört zu einem anderen Projekt.' };
  if (stand.geleitet.includes(chatId)) return { stand, fehler: null };
  const neu = [...stand.geleitet, chatId];
  db.setSetting(listenSchluessel(projectId), JSON.stringify(neu));
  return { stand: { chat: stand.chat, geleitet: neu }, fehler: null };
}

// Einen Chat lösen. Danach ist er wieder ein eigener Chat.
export function loesen(db: Db, projectId: string, chatId: string): Stand {
  const stand = lies(db, projectId);
  const neu = stand.geleitet.filter((id) => id !== chatId);
  db.setSetting(listenSchluessel(projectId), JSON.stringify(neu));
  return { chat: stand.chat, geleitet: neu };
}

// Alles auf einmal für den ersten Aufbau der Oberfläche.
// Mit dabei, was die Seitenleiste sonst noch braucht: offene Meldungen und die geltende Freigabe.
export function alle(db: Db): Record<string, Stand & { name: string; offen: number; freigabe: string | null; modus: Modus }> {
  const raus: Record<string, Stand & { name: string; offen: number; freigabe: string | null; modus: Modus }> = {};
  for (const p of db.projects()) {
    const s = lies(db, p.id);
    if (!s.chat && !s.geleitet.length) continue;
    raus[p.id] = {
      ...s, name: p.name,
      offen: berichte(db, p.id).filter((b) => b.art === 'frage').length,
      freigabe: freigabe(db, p.id),
      modus: modus(db, p.id),
    };
  }
  return raus;
}

// Freigabe: Der Koordinator schlaegt vor, Chris gibt frei, dann darf gestartet werden.
// Abgelegt in den Einstellungen («koordinator.freigabe.<projektId>»), gilt 30 Minuten und nur einmal.
export const FREIGABE_MS = 30 * 60 * 1000;
const freigabeSchluessel = (projectId: string) => 'koordinator.freigabe.' + projectId;

export function freigeben(db: Db, projectId: string): string {
  const at = new Date().toISOString();
  db.setSetting(freigabeSchluessel(projectId), at);
  return at;
}

// Die geltende Freigabe, oder null. Eine abgelaufene wird gleich weggeraeumt.
export function freigabe(db: Db, projectId: string): string | null {
  const roh = db.getSetting(freigabeSchluessel(projectId));
  if (!roh) return null;
  const t = Date.parse(roh);
  if (!t || Date.now() - t > FREIGABE_MS) { db.setSetting(freigabeSchluessel(projectId), ''); return null; }
  return roh;
}

export function freigabeWeg(db: Db, projectId: string): void {
  db.setSetting(freigabeSchluessel(projectId), '');
}

// Autonomie: wie weit der Koordinator von allein geht. EINE Einstellung je Projekt, im Projektmenue.
//   vorschlagen    Stufe 0: er schlaegt nur vor, startet nichts, wird nicht geweckt
//   freigabe       Stufe 1: er startet erst nach deinem Ja (Vorgabe)
//   durcharbeiten  Stufe 2: er startet ohne Ja, arbeitet bis zur Abnahme und wird geweckt, wenn ein Chat fertig ist
//   nachbessern    Stufe 3: wie 2, und er darf von sich aus Nachbesserung verlangen, wenn das Ergebnis nicht reicht
// Wecken und Nachbessern sind keine eigenen Schalter, sondern folgen aus der Stufe. So gibt es keine Dopplung.
export type Modus = 'vorschlagen' | 'freigabe' | 'durcharbeiten' | 'nachbessern';
const MODI: Modus[] = ['vorschlagen', 'freigabe', 'durcharbeiten', 'nachbessern'];
const modusSchluessel = (projectId: string) => 'koordinator.modus.' + projectId;

export function modus(db: Db, projectId: string): Modus {
  const roh = String(db.getSetting(modusSchluessel(projectId)) || '');
  return (MODI as string[]).includes(roh) ? roh as Modus : 'freigabe';
}

export function setzeModus(db: Db, projectId: string, m: string): { modus: Modus; fehler: string | null } {
  if (!(MODI as string[]).includes(String(m))) return { modus: modus(db, projectId), fehler: 'Unbekannter Modus: ' + String(m) };
  db.setSetting(modusSchluessel(projectId), String(m));
  return { modus: m as Modus, fehler: null };
}

export const modusText = (m: Modus): string =>
  m === 'vorschlagen' ? 'Nur vorschlagen'
    : m === 'durcharbeiten' ? 'Bis zur Abnahme durcharbeiten'
      : m === 'nachbessern' ? 'Selbst nachbessern'
        : 'Nach Freigabe starten';

/** Die Stufe als Zahl: 0 nur vorschlagen bis 3 selbst nachbessern. */
export const stufe = (m: Modus): number => MODI.indexOf(m);
/** Wird er geweckt, wenn ein geleiteter Chat fertig wird? Ab Stufe 2. */
export const wecktSich = (m: Modus): boolean => stufe(m) >= 2;
/** Darf er aus eigenem Antrieb Nachbesserung verlangen? Nur auf Stufe 3. */
export const darfNachbessern = (m: Modus): boolean => stufe(m) >= 3;

// Darf jetzt ein Chat starten? Reine Rechnung, damit es prüfbar bleibt.
export function startErlaubt(m: Modus, freigabeDa: string | null): { ok: boolean; grund: string } {
  if (m === 'vorschlagen') return { ok: false, grund: 'Der Koordinator schlägt nur vor. Stell den Modus im Projektmenü auf «Nach Freigabe starten» oder «Bis zur Abnahme durcharbeiten».' };
  if (m === 'durcharbeiten' || m === 'nachbessern') return { ok: true, grund: '' };
  if (freigabeDa) return { ok: true, grund: '' };
  return { ok: false, grund: 'Ohne Chris\' Freigabe entsteht kein Chat. Er gibt im Rahmen des Koordinators frei, danach gilt das Ja 30 Minuten.' };
}

// Eine Freigabe einlösen: gilt sie, ist sie danach verbraucht (ein Ja, ein Start).
export function freigabeVerbrauchen(db: Db, projectId: string): boolean {
  if (!freigabe(db, projectId)) return false;
  freigabeWeg(db, projectId);
  return true;
}

// Berichte an Chris: Fragen und Meldungen des Koordinators, die nicht in einem Chat untergehen sollen.
// Abgelegt in den Einstellungen («koordinator.berichte.<projektId>»), die letzten 30 bleiben stehen.
export type Bericht = { text: string; art: 'frage' | 'bericht'; at: string };

const berichtSchluessel = (projectId: string) => 'koordinator.berichte.' + projectId;

export function berichte(db: Db, projectId: string): Bericht[] {
  try {
    const roh = JSON.parse(db.getSetting(berichtSchluessel(projectId)) || '[]');
    if (!Array.isArray(roh)) return [];
    return roh
      .filter((b: any) => b && typeof b.text === 'string')
      .map((b: any) => ({ text: b.text as string, art: (b.art === 'frage' ? 'frage' : 'bericht') as 'frage' | 'bericht', at: String(b.at || '') }))
      .slice(-30);
  } catch { return []; }
}

export function berichtMerken(db: Db, projectId: string, art: 'frage' | 'bericht', text: string): Bericht {
  const b: Bericht = { text: String(text || '').trim().slice(0, 2000), art, at: new Date().toISOString() };
  const liste = [...berichte(db, projectId), b].slice(-30);
  db.setSetting(berichtSchluessel(projectId), JSON.stringify(liste));
  return b;
}

export function berichteWeg(db: Db, projectId: string): void {
  db.setSetting(berichtSchluessel(projectId), '[]');
}

// Wie viele Registereinträge der Koordinator oder seine Chats gerade führen.
// Gelesen wird nur die Registerdatei; fehlt sie, ist die Zahl null (nichts zu zählen).
export function anzahl(folder: string, stand: Stand): number {
  try {
    const roh = JSON.parse(fs.readFileSync(path.join(folder, 'plan', 'register.json'), 'utf8').replace(/^\uFEFF/, ''));
    const liste = Array.isArray(roh?.eintraege) ? roh.eintraege : [];
    return liste.filter((e: any) => {
      const a = e?.ausfuehrer; if (!a) return false;
      if (a.art === 'koordinator') return true;
      return a.art === 'chat' && stand.geleitet.includes(a.id);
    }).length;
  } catch { return 0; }
}

// ---------- Wache: der Motor der Automatik ----------
// Kein eigener Schalter: Ab Stufe 2 erfaehrt der Koordinator davon, sobald ein von ihm geleiteter Chat
// fertig wird. Er entscheidet dann selbst, ob er nachbessert, nachlegt oder dir berichtet.
export const wacheAn = (db: Db, projectId: string): boolean => wecktSich(modus(db, projectId));

// Läuft der Koordinator gerade selbst, geht der Anstupser nicht verloren: er wird vorgemerkt und
// nach seinem Lauf nachgeholt.
const postSchluessel = (projectId: string) => 'koordinator.post.' + projectId;
export function postMerken(db: Db, projectId: string, chatId: string): void {
  const liste = postLesen(db, projectId);
  if (!liste.includes(chatId)) liste.push(chatId);
  db.setSetting(postSchluessel(projectId), JSON.stringify(liste.slice(-12)));
}
export function postLesen(db: Db, projectId: string): string[] {
  try {
    const roh = JSON.parse(db.getSetting(postSchluessel(projectId)) || '[]');
    return Array.isArray(roh) ? roh.filter((x: any) => typeof x === 'string') : [];
  } catch { return []; }
}
export const postLeeren = (db: Db, projectId: string): void => db.setSetting(postSchluessel(projectId), '[]');
