// Zugriffe des Reiters Stand auf das Register. Alle Aufrufe an einer Stelle, damit die Bausteine
// der Oberfläche nur zeichnen und nichts über Adressen wissen müssen.
import { api } from './api';
import type { StandEintrag } from './standModel';

// Ein Fund des Chronisten: liegengebliebener Punkt oder Verweis, der ins Leere zeigt.
export type Vorschlag = { eintrag: string; titel: string; art: 'wiedervorlage' | 'ueberholt' | 'verknuepfen'; text: string; datei?: string; ueberschrift?: string };

export type Ansicht = {
  ziel: { vorhanden: boolean; text: string };
  frisch: number; vorhanden: boolean;
  g: { wartet: StandEintrag[]; laeuft: StandEintrag[]; naechstes: StandEintrag[]; eingeklappt: StandEintrag[] };
  zaehl: { eintraege: number; wartet: number; laeuft: number; naechstes: number; eingeklappt: number };
  themen: string[]; wellen: string[]; fehler: string | null;
  vorschlaege?: Vorschlag[];
};

export type Eingang = { id: string; text: string; thema?: string; erstellt: string };

export type Antwort = {
  deutung: { art: 'frage' | 'auftrag' | 'idee'; sicher: boolean; warum: string };
  eintrag?: StandEintrag;
  eingang?: Eingang;
  antwort?: StandEintrag[];
  grund?: string;
};

const basis = (projectId: string) => '/api/projects/' + projectId + '/register';

export const ladeStand = (projectId: string) => api<Ansicht>(basis(projectId));

// Eine Eingabe aus dem Feld deuten und verarbeiten. Der Server entscheidet, ob daraus ein Eintrag,
// eine Antwort oder ein Platz im Eingang wird.
export const sendeEingabe = (projectId: string, text: string) =>
  api<Antwort>(basis(projectId) + '/eingabe', { body: { text } });

export const aendere = (projectId: string, id: string, patch: Partial<StandEintrag>) =>
  api<{ eintrag: StandEintrag }>(basis(projectId) + '/eintrag/' + encodeURIComponent(id), { method: 'PATCH', body: patch });

export const loesche = (projectId: string, id: string) =>
  api<{ ok: boolean }>(basis(projectId) + '/eintrag/' + encodeURIComponent(id), { method: 'DELETE' });

export const setzeOrdnung = (projectId: string, ids: string[]) =>
  api<{ ok: boolean }>(basis(projectId) + '/ordnung', { body: { ids } });

export const ladeEingang = (projectId: string) => api<{ eintraege: Eingang[] }>(basis(projectId) + '/eingang');

export const ordneEingangZu = (projectId: string, id: string, thema: string) =>
  api<{ eintrag: StandEintrag }>(basis(projectId) + '/eingang/' + encodeURIComponent(id) + '/zuordnen', { body: { thema } });

export const ignoriereEingang = (projectId: string, id: string) =>
  api<{ ok: boolean }>(basis(projectId) + '/eingang/' + encodeURIComponent(id) + '/ignorieren', { body: {} });

// Ein Vorhaben aus einem Eintrag machen: Eintrag anlegen lassen, dann den Eintrag darauf verweisen lassen.
// Erst danach gilt der Eintrag als vergeben; der Server lehnt eine zweite Vergabe ab.
export async function inVorhaben(projectId: string, e: StandEintrag): Promise<{ vorhaben: string }> {
  const r = await api<{ created: string }>('/api/projects/' + projectId + '/plan/items', {
    body: { art: 'feature', titel: e.titel.slice(0, 200), bereich: e.thema, beschreibung: e.text ? e.text : undefined, chat: e.ausfuehrer?.art === 'chat' ? e.ausfuehrer.id : undefined },
  });
  await aendere(projectId, e.id, { vorhaben: r.created, ausfuehrer: { art: 'vorhaben', id: r.created }, zustand: 'geplant' });
  return { vorhaben: r.created };
}

// Einen Chat für den Eintrag holen oder anlegen und ihm den Eintrag übergeben.
export async function inChat(projectId: string, e: StandEintrag, chatId?: string): Promise<{ chat: string }> {
  let id = chatId || '';
  if (!id && e.ausfuehrer?.art === 'chat') id = e.ausfuehrer.id;
  if (!id) {
    const r = await api<{ chat: { id: string } }>('/api/chats', { body: { projectId, title: e.titel.slice(0, 60), branch: true } });
    id = r.chat.id;
    // Die erste Nachricht im neuen Chat: worum es geht, damit er nicht leer beginnt.
    await api('/api/chats/' + id + '/prompt', { body: { text: 'Übernimm diesen Eintrag aus dem Register: ' + e.titel + (e.text ? '\n\n' + e.text : '') } }).catch(() => null);
  }
  await aendere(projectId, e.id, { ausfuehrer: { art: 'chat', id }, zustand: e.zustand === 'wartet' ? 'wartet' : 'inArbeit' });
  return { chat: id };
}
