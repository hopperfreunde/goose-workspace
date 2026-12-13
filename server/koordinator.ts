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
export function alle(db: Db): Record<string, Stand & { name: string }> {
  const raus: Record<string, Stand & { name: string }> = {};
  for (const p of db.projects()) {
    const s = lies(db, p.id);
    if (s.chat || s.geleitet.length) raus[p.id] = { ...s, name: p.name };
  }
  return raus;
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
