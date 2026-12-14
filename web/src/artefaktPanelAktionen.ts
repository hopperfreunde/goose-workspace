// Was von der Leinwand aus nach draußen geht: Quelltext kopieren, in einem neuen Tab öffnen, als Vorhaben
// eintragen und den gesammelten Auftrag an den Chat geben. Reine Rechenwege plus eine API-Anfrage;
// der Zustand der Leinwand bleibt im Panel.
import { api } from './api';
import { baueSeite, vorhabenText, type Artefakt, type Fassung } from './artefaktModell';
import { baueAuftrag, type Baustein, type Marker, type TextAenderung } from './artefaktLeinwand';
import { folienHtml } from './artefaktFolienHtml';
import { leseFolien } from './artefaktFolienDaten';
import type { GestaltAenderung } from './artefaktGestaltWerte';

export type LeinwandLage = {
  a: Artefakt | null;
  f: Fassung | null;
  folien: boolean;
  chatId: string | null;
  projektId: string | null;
  notify: (m: string) => void;
  setDraft?: (t: string) => void;
  setUebernehmen: (s: 'ruhe' | 'laeuft' | 'fertig') => void;
  marker: Marker[];
  texte: TextAenderung[];
  bausteine: Baustein[];
  gestalt: GestaltAenderung[];
};

const OHNE_CHAT = 'Bitte im Chat darum bitten, dann erscheint die Vorschau hier.';

export function leinwandAktionen(l: LeinwandLage) {
  const { a, f } = l;

  const auftrag = (): string =>
    a && f ? baueAuftrag({ titel: a.titel, nr: f.nr, react: a.art === 'react', marker: l.marker, texte: l.texte, bausteine: l.bausteine, gestalt: l.gestalt }) : '';

  // Eine Zeile Text landet in der Eingabe des Chats; abgeschickt wird sie vom Nutzer, nicht von hier.
  const inDenChat = () => {
    const t = auftrag();
    if (!t) return;
    if (!l.setDraft) { l.notify(OHNE_CHAT); return; }
    l.setDraft(t); l.notify('Der Auftrag liegt in der Eingabe, du kannst ihn losschicken');
  };
  const vorschlag = (t: string) => {
    if (!l.setDraft) { l.notify(OHNE_CHAT); return; }
    l.setDraft(t); l.notify('Der Auftrag liegt in der Eingabe, du kannst ihn losschicken');
  };

  const kopieren = async () => {
    if (!f) return;
    try { await navigator.clipboard.writeText(f.code); l.notify('Quelltext kopiert'); }
    catch { l.notify('Kopieren nicht möglich'); }
  };

  const neuerTab = () => {
    if (!f || !a) return;
    const seite = l.folien ? folienHtml(leseFolien(f.code), a.titel) : baueSeite(f.code, a.art);
    if (!seite) return;
    try {
      const u = URL.createObjectURL(new Blob([seite], { type: 'text/html' }));
      window.open(u, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    } catch { l.notify('Öffnen im neuen Tab nicht möglich'); }
  };

  const alsVorhaben = async () => {
    if (!a || !f) return;
    if (!l.projektId) {
      l.notify('Ein Vorhaben braucht einen Chat in einem Projekt. Vorschauen aus der Bibliothek lassen sich erst dort übernehmen.');
      return;
    }
    l.setUebernehmen('laeuft');
    try {
      const r = await api<{ created: string }>('/api/projects/' + l.projektId + '/plan/items', {
        body: { art: 'feature', titel: 'Artefakt «' + a.titel + '» übernehmen', beschreibung: vorhabenText(a, f), chat: l.chatId },
      });
      l.setUebernehmen('fertig');
      l.notify('Als Vorhaben Nr. ' + String(r.created || '').replace(/^v-/, '') + ' in die Liste aufgenommen');
      window.dispatchEvent(new CustomEvent('webui-plan', { detail: l.projektId }));
    } catch (e: any) { l.setUebernehmen('ruhe'); l.notify(e.message); }
  };

  return { auftrag, inDenChat, vorschlag, kopieren, neuerTab, alsVorhaben };
}
