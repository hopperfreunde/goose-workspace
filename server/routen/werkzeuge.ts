// Routen der Chatwerkzeuge. Drei Stueck:
//   POST /api/werkzeuge/schluessel  legt je Chat einen Schluessel an und haengt den Werkzeugserver an die Sitzung (nur mit App-Token)
//   GET  /api/werkzeuge/chats       listet die Chats im Bereich des Schluessels (nur mit Schluessel)
//   POST /api/werkzeuge/nachricht   schickt einen Text in einen Chat im Bereich (nur mit Schluessel)
// Die zwei Schluesselrouten sind in main.ts vom App-Token ausgenommen, weil sie ihr eigenes Geheimnis tragen.
import { WEITER } from './weiter.ts';
import type { Haupt } from '../main.ts';
import * as schluessel from '../chatwerkzeuge/schluessel.ts';
import { anhaengen } from '../chatwerkzeuge/anhaengen.ts';

const SCHLUESSELKOPF = 'x-werkzeug-schluessel';
const basis = () => 'http://127.0.0.1:' + (process.env.PORT || 4777);

export async function routenWerkzeuge(haupt: Haupt, req: any, res: any, url: URL, m: string, parts: string[]) {
  if (parts[1] !== 'werkzeuge') return WEITER;

  // Anlegen und Anhaengen. Das Geheimnis kommt vom App-Token, nicht aus dem Schluessel.
  if (parts[2] === 'schluessel' && m === 'POST') {
    const b = await haupt.readBody(req);
    const c = haupt.needChat(String(b.chatId || ''));
    const erlaubt: string[] = (Array.isArray(b.erlaubt) ? b.erlaubt : []).map(String);
    for (const id of erlaubt) haupt.needChat(id); // nur vorhandene Chats
    const bereich = schluessel.anlegen(haupt.db, c.id, erlaubt);
    // Frisch angelegte Chats haben ihre Sitzung erst, wenn die Anlage durch ist. Kurz warten, dann erneut lesen.
    if (!c.session_id) { try { await Promise.resolve(haupt.createQueue); } catch { /* Anlage gescheitert, dann bleibt es ohne */ } }
    const frisch = haupt.db.chat(c.id) || c;
    let stand = 'nicht angehaengt';
    if (haupt.goose.status === 'ready' && frisch.session_id) stand = await anhaengen(haupt.goose, frisch.session_id, bereich, basis(), true);
    return haupt.json(res, 200, { schluessel: bereich.schluessel, erlaubt: bereich.erlaubt, stand });
  }

  // Ab hier nur mit Sitzungsschluessel
  const kopf = String(req.headers[SCHLUESSELKOPF] || '');
  const alle = haupt.db.chats().filter((c: any) => !c.deleted_at && !c.archived).map((c: any) => c.id);
  const treffer = schluessel.zuSchluessel(haupt.db, alle, kopf);
  if (!treffer) return haupt.json(res, 401, { error: 'Schluessel fehlt oder gilt nicht' });

  if (parts[2] === 'chats' && m === 'GET') {
    const chats = treffer.bereich.erlaubt
      .map((id) => haupt.db.chat(id))
      .filter((c: any) => c && !c.deleted_at && !c.archived)
      .map((c: any) => ({ kennung: c.id, titel: c.title || 'Ohne Titel', projekt: c.project_id ? haupt.db.project(c.project_id)?.name || '' : '' }));
    return haupt.json(res, 200, { chats });
  }

  if (parts[2] === 'nachricht' && m === 'POST') {
    const b = await haupt.readBody(req);
    const kennung = String(b.kennung || '');
    const text = String(b.text || '').trim();
    if (!text) return haupt.json(res, 400, { error: 'Der Text ist leer' });
    // Die Grenze: nur Chats im eigenen Bereich, und ein geloeschter Chat zaehlt nicht.
    if (!schluessel.darf(treffer.bereich, kennung)) return haupt.json(res, 403, { error: 'Dieser Chat liegt nicht im Bereich dieses Schluessels' });
    const ziel = haupt.db.chat(kennung);
    if (!ziel || ziel.deleted_at) return haupt.json(res, 404, { error: 'Chat nicht gefunden' });
    if (haupt.L(ziel.id).prompting) return haupt.json(res, 409, { error: 'Der Chat arbeitet gerade' });
    await haupt.ensureLoaded(ziel);
    haupt.runPrompt(ziel, text);
    haupt.pushChat(ziel.id);
    return haupt.json(res, 202, { ok: true, titel: ziel.title || '' });
  }

  return haupt.json(res, 404, { error: 'Unbekannter Endpunkt' });
}
