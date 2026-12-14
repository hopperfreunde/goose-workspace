// Zugriff auf die Artefakt-Bibliothek im Backend. Hier liegt das Hin und Her mit dem Server;
// die Rechnerei ohne Netz steht in artefaktBibKlein.ts, damit sie sich allein prüfen lässt.
import { api } from './api';
import type { Artefakt, Fassung } from './artefaktModell';
import { kurz, type BibZeile } from './artefaktBibKlein';

export * from './artefaktBibKlein';

// Was im Chat steht, in einem Rutsch an die Bibliothek geben. Der Server erkennt Bekanntes selbst wieder.
export async function sichere(chatId: string, projektId: string | null, artefakte: Artefakt[], schon: Set<string>): Promise<number> {
  if (!chatId) return 0;
  const neu: any[] = [];
  for (const a of artefakte) {
    for (const f of a.fassungen) {
      const marke = chatId + '|' + a.key + '|' + f.nr + '|' + kurz(f.code);
      if (schon.has(marke)) continue;
      schon.add(marke);
      neu.push({ chat_id: chatId, project_id: projektId, key: a.key, titel: a.titel, faellung: f.nr, art: a.art, code: f.code });
    }
  }
  if (!neu.length) return 0;
  try {
    const r = await api<{ neu: number }>('/api/artefakte', { body: { chatId, projektId, artefakte: neu } });
    return Number(r?.neu) || 0;
  } catch { return 0; } // Die Bibliothek ist eine Zugabe; scheitert sie, bleibt die Vorschau trotzdem nutzbar.
}

export async function liste(frage: string): Promise<BibZeile[]> {
  const r = await api<{ artefakte: BibZeile[] }>('/api/artefakte' + (frage.trim() ? '?q=' + encodeURIComponent(frage.trim()) : ''));
  return r.artefakte || [];
}

// Alle Fassungen eines Artefakts aus einem Chat holen und als Vorschau zusammensetzen.
export async function laden(chatId: string, key: string): Promise<Artefakt | null> {
  const r = await api<{ artefakte: BibZeile[] }>('/api/artefakte?voll=1&chat=' + encodeURIComponent(chatId) + '&key=' + encodeURIComponent(key));
  const zeilen = (r.artefakte || []).slice().sort((x, y) => x.faellung - y.faellung);
  if (!zeilen.length) return null;
  const fassungen: Fassung[] = zeilen.map((z) => ({ nr: z.faellung, code: String(z.code || ''), ts: z.ts, nachricht: 0, id: z.id }));
  return { key: zeilen[0].key, titel: zeilen[0].titel, art: zeilen[0].art || 'html', fassungen };
}

export async function stern(id: string, an: boolean): Promise<void> {
  await api('/api/artefakte/' + encodeURIComponent(id), { method: 'PUT', body: { stern: an } });
}

export async function entfernen(id: string): Promise<void> {
  await api('/api/artefakte/' + encodeURIComponent(id), { method: 'DELETE' });
}
