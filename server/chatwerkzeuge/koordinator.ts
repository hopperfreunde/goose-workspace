// Die Grenze des Koordinators: sein eigener Chat und die Chats, die er leitet. Fremde Chats bleiben unerreichbar,
// auch die eigene Projektliste sieht er nicht. Gelesen wird bei jeder Anfrage frisch aus dem Projekt, damit
// Übergeben und Lösen sofort wirken.
// Ausserdem der Stand als Text: Ziel, Gruppen des Registers, belegte Einträge und offene Aufträge.
import fs from 'node:fs';
import path from 'node:path';
import type { Db } from '../db.ts';
import type { Chat } from '../db.ts';
import * as koord from '../koordinator.ts';
import * as register from '../register.ts';
import { welle } from '../register.ts';
import * as planmitgabe from '../planmitgabe.ts';

const lebt = (db: Db, id: string): Chat | null => {
  const c = db.chat(id);
  return c && !c.deleted_at && !c.archived ? c : null;
};

// Welche Chats dieser Koordinator erreichen darf, in fester Reihenfolge (er selbst zuerst).
export function erreichbar(db: Db, projectId: string, koordChatId: string): string[] {
  const stand = koord.lies(db, projectId);
  const anker = stand.chat || koordChatId;
  const alle = [anker, ...stand.geleitet];
  const gesehen = new Set<string>();
  return alle.filter((id) => {
    if (!id || gesehen.has(id)) return false;
    gesehen.add(id);
    return !!lebt(db, id);
  });
}

// Ist dieser Chat der Koordinator seines Projekts? Davon hängt die Rolle des Schlüssels ab.
export function projektVonChat(db: Db, chatId: string): { projekt: string; koordinator: string } | null {
  const c = db.chat(chatId);
  if (!c || !c.project_id) return null;
  const stand = koord.lies(db, c.project_id);
  if (!stand.chat || stand.chat !== chatId) return null;
  return { projekt: c.project_id, koordinator: chatId };
}

function liesRegister(folder: string): register.Register {
  try {
    const roh = fs.readFileSync(path.join(folder, 'plan', 'register.json'), 'utf8').replace(/^\uFEFF/, '');
    return register.clean(JSON.parse(roh));
  } catch { return register.leer(); }
}

function zielText(folder: string): string {
  try {
    const t = fs.readFileSync(path.join(folder, 'plan', 'ziel.md'), 'utf8').trim();
    return t ? t.slice(0, 2000) : '(noch kein Ziel in plan/ziel.md festgehalten)';
  } catch { return '(noch kein Ziel in plan/ziel.md festgehalten)'; }
}

function ausfuehrerText(db: Db, e: register.Eintrag): string {
  const a = e.ausfuehrer;
  if (!a) return 'frei';
  if (a.art === 'koordinator') return 'Koordinator';
  if (a.art === 'vorhaben') return 'Vorhaben ' + a.id;
  return 'Chat «' + (lebt(db, a.id)?.title || a.id) + '»';
}

const zeile = (db: Db, e: register.Eintrag) => {
  const teile = [e.thema || 'Allgemein'];
  const w = welle(e); if (w) teile.push('Welle ' + w);
  if (e.gewicht) teile.push('Gewicht ' + e.gewicht);
  return '- [' + e.id + '] ' + e.titel + ' — ' + teile.join(', ') + ' · Ausführer: ' + ausfuehrerText(db, e);
};

// Der Stand als Text für das Modell. Bewusst knapp: was es zum Vorschlagen braucht, nichts zum Nachschlagen.
export function standText(db: Db, projectId: string, koordChatId: string): string {
  const p = db.project(projectId);
  if (!p) return 'Dieses Projekt gibt es nicht mehr.';
  const reg = liesRegister(p.folder);
  const g = register.gruppen(reg);
  const zeilen: string[] = [];
  zeilen.push('Projekt: ' + p.name);
  zeilen.push('Ziel: ' + zielText(p.folder));
  // Der Modus sagt, wie weit der Koordinator von allein gehen darf. Er wird im Projektmenü eingestellt.
  const md = koord.modus(db, projectId);
  zeilen.push('Autonomie: Stufe ' + koord.stufe(md) + ' von 3 — ' + koord.modusText(md)
    + (md === 'vorschlagen'
      ? '. Du schlägst vor, Chris entscheidet; Chats starten ist gesperrt.'
      : md === 'freigabe'
        ? '. Starten erst nach Chris\' Freigabe im Rahmen; du wirst nicht geweckt.'
        : md === 'durcharbeiten'
          ? '. Du darfst ohne Freigabe starten, bis zur Abnahme durcharbeiten und wirst geweckt, wenn ein Chat fertig ist. Nachbesserung verlangen darfst du nicht.'
          : '. Du darfst ohne Freigabe starten, wirst geweckt, wenn ein Chat fertig ist, und darfst aus eigenem Antrieb Nachbesserung verlangen (absicht «nachbessern»), wenn das Ergebnis nicht reicht.'));
  zeilen.push('');
  zeilen.push('Register: ' + reg.eintraege.length + ' Einträge · wartet ' + g.wartet.length + ' · läuft ' + g.laeuft.length + ' · als Nächstes ' + g.naechstes.length + ' · alles andere ' + g.eingeklappt.length);

  const block = (titel: string, liste: register.Eintrag[]) => {
    if (!liste.length) return;
    zeilen.push('', titel + ' (' + liste.length + '):');
    for (const e of register.sortiert(liste)) zeilen.push(zeile(db, e));
  };
  block('Wartet auf Chris (nur er nimmt ab)', g.wartet);
  block('Läuft', g.laeuft);
  block('Als Nächstes (in dieser Reihenfolge)', g.naechstes);
  block('Ideen (noch nicht geplant)', g.eingeklappt.filter((e) => e.zustand === 'idee'));

  const auftraege = reg.eintraege.filter((e) => /^Auftrag:/i.test(e.titel) && (e.zustand === 'idee' || e.zustand === 'geplant'));
  if (auftraege.length) {
    zeilen.push('', 'Offene Aufträge aus dem Eingabefeld (nimm sie auf, wenn sie zum Ziel passen):');
    for (const e of auftraege) zeilen.push(zeile(db, e) + (e.text ? ' — ' + e.text.slice(0, 300) : ''));
  }

  const leer = reg.eintraege.filter((e) => !e.ausfuehrer && e.zustand !== 'abgenommen' && e.zustand !== 'verworfen');
  if (leer.length) zeilen.push('', 'Ohne Ausführer: ' + leer.length + ' Einträge');

  // Die Plandokumente als Liste: der Koordinator holt sich mit «Plan lesen» nur, was er braucht.
  const plan = planmitgabe.dateien(p.folder);
  zeilen.push('', 'Plandokumente unter plan/ (' + plan.length + '), mit «Plan lesen» im Wortlaut zu holen:');
  if (!plan.length) zeilen.push('- (noch keins)');
  for (const d of plan.slice(0, 40)) zeilen.push('- ' + d.pfad + ' · ' + d.titel + ' · ' + d.zeichen + ' Zeichen');
  if (plan.length > 40) zeilen.push('- … und ' + (plan.length - 40) + ' weitere');

  const chats = erreichbar(db, projectId, koordChatId).filter((id) => id !== koordChatId);
  zeilen.push('', 'Chats, die du leitest (' + chats.length + '):');
  if (!chats.length) zeilen.push('- (noch keiner)');
  for (const id of chats) zeilen.push('- [' + id + '] ' + (lebt(db, id)?.title || 'Ohne Titel'));

  const eigene = reg.eintraege.filter((e) => e.ausfuehrer?.art === 'chat' && chats.includes(e.ausfuehrer.id));
  if (eigene.length) {
    zeilen.push('', 'Einträge bei deinen Chats:');
    for (const e of eigene) zeilen.push(zeile(db, e));
  }

  const berichte = koord.berichte(db, projectId);
  if (berichte.length) {
    zeilen.push('', 'Was du Chris zuletzt berichtet hast (' + berichte.length + '):');
    for (const b of berichte.slice(-5)) zeilen.push('- ' + b.text.slice(0, 200));
  }
  return zeilen.join('\n');
}
