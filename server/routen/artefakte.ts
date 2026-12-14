// Routen der Artefakt-Bibliothek:
//   GET    /api/artefakte            Sammlung (Suche q, Filter chat/projekt/key, voll=1 mit Quelltext)
//   GET    /api/artefakte/<id>       eine Fassung mit Quelltext
//   POST   /api/artefakte            Fassungen ablegen (einzeln oder als Liste)
//   PUT    /api/artefakte/<id>       Stern oder Titel ändern, Inhalt fortschreiben (Whiteboard)
//   DELETE /api/artefakte/<id>       eine Fassung entfernen
// Die Oberfläche schickt beim Anzeigen der Leinwand still vorbei, was im Chat entstanden ist.
import http from 'node:http';
import { WEITER } from './weiter.ts';
import type { Haupt } from '../main.ts';
import * as bib from '../artefakte.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

const speicher = () => ({ db: haupt.db.db as any, uid: () => haupt.db.uid() });

export async function routenArtefakte(req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string) {
  if (!url.pathname.startsWith('/api/artefakte')) return WEITER;
  const rest = url.pathname.slice('/api/artefakte'.length).replace(/^\/+|\/+$/g, '');
  const id = rest ? decodeURIComponent(rest.split('/')[0]) : '';

  if (!rest && m === 'GET') {
    const p = url.searchParams;
    const liste = bib.liste(speicher(), {
      q: p.get('q') || '', chat: p.get('chat') || '', project: p.get('projekt') || p.get('project') || '',
      key: p.get('key') || '', voll: p.get('voll') === '1', grenze: Number(p.get('grenze') || 0) || 300,
    });
    return haupt.json(res, 200, { artefakte: liste });
  }

  if (!rest && m === 'POST') {
    const b = await haupt.readBody(req);
    const roh = Array.isArray(b?.artefakte) ? b.artefakte : Array.isArray(b) ? b : [b];
    const chatId = String(b?.chatId || b?.chat_id || '');
    const projektId = b?.projektId || b?.project_id || null;
    let neu = 0;
    const ids: string[] = [];
    for (const e of roh.slice(0, 200)) {
      if (!e || typeof e !== 'object') continue;
      const r = bib.sichern(speicher(), {
        chat_id: String(e.chat_id || chatId || ''),
        project_id: e.project_id || projektId || null,
        key: String(e.key || ''),
        titel: String(e.titel || 'Artefakt'),
        faellung: Number(e.faellung || e.nr || 1) || 1,
        art: String(e.art || 'html'),
        code: String(e.code || ''),
      });
      if (r.id) ids.push(r.id);
      if (r.neu) neu++;
    }
    if (neu) haupt.broadcast({ type: 'artefakte' });
    return haupt.json(res, 200, { ok: true, neu, ids });
  }

  if (rest && !id) throw haupt.httpError(400, 'Kennung fehlt');

  if (m === 'GET') {
    const z = bib.holen(speicher(), id);
    if (!z) throw haupt.httpError(404, 'Diese Fassung gibt es nicht mehr');
    return haupt.json(res, 200, z);
  }
  if (m === 'PUT') {
    const b = await haupt.readBody(req);
    const z = bib.aendern(speicher(), id, {
      stern: typeof b?.stern === 'boolean' ? b.stern : undefined,
      titel: typeof b?.titel === 'string' ? b.titel : undefined,
      code: typeof b?.code === 'string' ? b.code : undefined,
      art: typeof b?.art === 'string' ? b.art : undefined,
    });
    if (!z) throw haupt.httpError(404, 'Diese Fassung gibt es nicht mehr');
    haupt.broadcast({ type: 'artefakte' });
    return haupt.json(res, 200, z);
  }
  if (m === 'DELETE') {
    if (!bib.loeschen(speicher(), id)) throw haupt.httpError(404, 'Diese Fassung gibt es nicht mehr');
    haupt.broadcast({ type: 'artefakte' });
    return haupt.json(res, 200, { ok: true });
  }
  throw haupt.httpError(405, 'Diese Anfrage ist hier nicht vorgesehen');
}
