// Ideenablage je Projekt: plan/ideen.json. Bewusst ohne Planeraufruf, damit eine Idee in einer Sekunde und ohne Tokens
// festgehalten ist, auch während ein Vorhaben läuft. Aus einer Idee wird später auf Wunsch ein Vorhaben.
import fs from 'node:fs';
import path from 'node:path';

export type Idee = { id: string; text: string; chat: string | null; erstellt: string };
const MAX = 200; const CHAT = /^[\w-]{1,80}$/; const ID = /^i-\d{1,6}$/;
export class IdeaError extends Error { code: number; constructor(code: number, msg: string) { super(msg); this.code = code; } }

const file = (folder: string) => path.join(folder, 'plan', 'ideen.json');
type Store = { version: 1; next: number; items: Idee[] };

function load(folder: string): Store {
  const f = file(folder);
  if (!fs.existsSync(f)) return { version: 1, next: 1, items: [] };
  let raw: any;
  try { raw = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')); } catch { throw new IdeaError(409, 'plan/ideen.json ist nicht lesbar (kein gültiges JSON). Bitte die Datei prüfen oder umbenennen.'); }
  const items: Idee[] = (Array.isArray(raw?.items) ? raw.items : []).filter((i: any) => i && ID.test(String(i.id)) && typeof i.text === 'string')
    .map((i: any) => ({ id: String(i.id), text: String(i.text).slice(0, 4000), chat: i.chat && CHAT.test(String(i.chat)) ? String(i.chat) : null, erstellt: String(i.erstellt || '') }));
  return { version: 1, next: Math.max(Number(raw?.next) || 1, 1 + Math.max(0, ...items.map((i) => Number(i.id.slice(2))))), items };
}
function save(folder: string, s: Store) {
  fs.mkdirSync(path.join(folder, 'plan'), { recursive: true });
  const f = file(folder); const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2) + '\n', 'utf8'); fs.renameSync(tmp, f);
}

export const list = (folder: string): Idee[] => { try { return load(folder).items; } catch { return []; } };

export function add(folder: string, b: any): Idee {
  const text = String(b?.text ?? '').trim(); if (!text) throw new IdeaError(400, 'Bitte schreibe die Idee auf');
  if (text.length > 4000) throw new IdeaError(413, 'Die Idee ist zu lang (höchstens 4000 Zeichen)');
  const s = load(folder); if (s.items.length >= MAX) throw new IdeaError(409, 'Es sind schon ' + MAX + ' Ideen abgelegt. Wandle einige in Vorhaben um oder verwirf sie.');
  const it: Idee = { id: 'i-' + s.next++, text, chat: b?.chat && CHAT.test(String(b.chat)) ? String(b.chat) : null, erstellt: new Date().toISOString() };
  s.items.push(it); save(folder, s); return it;
}

export function remove(folder: string, id: string): boolean {
  if (!ID.test(id)) throw new IdeaError(400, 'Ungültige Kennung');
  const s = load(folder); const n = s.items.length; s.items = s.items.filter((i) => i.id !== id);
  if (s.items.length === n) return false; save(folder, s); return true;
}
