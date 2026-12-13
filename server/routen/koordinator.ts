// Routen des Koordinators.
//   GET    /api/projects/<id>/koordinator           Chat und geleitete Chats lesen
//   POST   /api/projects/<id>/koordinator           Koordinator anlegen (höchstens einer je Projekt)
//   POST   /api/projects/<id>/koordinator/<chat>    Chat übergeben
//   DELETE /api/projects/<id>/koordinator/<chat>    Chat lösen
// Der Koordinator ist ein gewöhnlicher Chat des Projekts; angelegt wird er hier, damit die
// Oberfläche nur eine Adresse kennen muss.
import type { Haupt } from '../main.ts';
import { WEITER } from './weiter.ts';
import * as koord from '../koordinator.ts';

export async function routenKoordinator(haupt: Haupt, req: any, res: any, url: URL, m: string, parts: string[]) {
  if (parts[1] !== 'projects' || !parts[2] || parts[3] !== 'koordinator') return WEITER;
  const p = haupt.db.project(parts[2]); if (!p) throw haupt.httpError(404, 'Projekt nicht gefunden');
  const projectId = p.id;

  const antwort = () => {
    const stand = koord.lies(haupt.db, projectId);
    return { projekt: p.name, koordinator: stand.chat, geleitet: stand.geleitet, eintraege: koord.anzahl(p.folder, stand) };
  };

  if (m === 'GET' && !parts[4]) return haupt.json(res, 200, antwort());

  if (m === 'POST' && !parts[4]) {
    const stand = koord.lies(haupt.db, projectId);
    if (stand.chat && haupt.db.chat(stand.chat)) {
      const c = haupt.db.chat(stand.chat)!;
      return haupt.json(res, 200, { chat: haupt.chatView(c), neu: false, ...antwort() });
    }
    const c = haupt.createChat(projectId, false);
    haupt.db.setTitle(c.id, 'Koordinator: ' + p.name);
    koord.setzeChat(haupt.db, projectId, c.id);
    haupt.pushChat(c.id);
    haupt.broadcast({ type: 'reload' });
    const neu = haupt.db.chat(c.id)!;
    return haupt.json(res, 201, { chat: haupt.chatView(neu), neu: true, ...antwort() });
  }

  if (m === 'POST' && parts[4]) {
    const { stand, fehler } = koord.uebergeben(haupt.db, projectId, parts[4]);
    if (fehler) throw haupt.httpError(409, fehler);
    haupt.broadcast({ type: 'reload' });
    return haupt.json(res, 200, { ok: true, koordinator: stand.chat, geleitet: stand.geleitet });
  }

  if (m === 'DELETE' && parts[4]) {
    const stand = koord.loesen(haupt.db, projectId, parts[4]);
    haupt.broadcast({ type: 'reload' });
    return haupt.json(res, 200, { ok: true, koordinator: stand.chat, geleitet: stand.geleitet });
  }

  throw haupt.httpError(405, 'Diese Methode gibt es für den Koordinator nicht');
}
