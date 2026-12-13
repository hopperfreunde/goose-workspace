// Routen der Chatwerkzeuge. Der Werkzeugserver eines Chats ruft sie mit seinem Sitzungsschluessel auf:
//   POST /api/werkzeuge/schluessel  legt je Chat einen Schluessel an und haengt den Werkzeugserver an die Sitzung (nur mit App-Token)
//   GET  /api/werkzeuge/chats       listet die Chats im Bereich des Schluessels (nur mit Schluessel)
//   POST /api/werkzeuge/nachricht   schickt einen Text in einen Chat im Bereich (nur mit Schluessel)
// Nur fuer den Koordinator eines Projekts:
//   GET  /api/werkzeuge/stand       Ziel, Register und geleitete Chats als Text
//   POST /api/werkzeuge/anhalten    haelt einen Chat im Bereich an
//   POST /api/werkzeuge/bericht     legt Chris eine Meldung oder Frage vor
//   POST /api/werkzeuge/chat-start  startet einen Chat mit eigenem Zweig, nur mit Chris' Freigabe
// Die Schluesselroute ist in main.ts vom App-Token ausgenommen, weil sie ihr eigenes Geheimnis traegt.
import { WEITER } from './weiter.ts';
import type { Haupt } from '../main.ts';
import * as schluessel from '../chatwerkzeuge/schluessel.ts';
import { anhaengen, basisUrl } from '../chatwerkzeuge/anhaengen.ts';
import * as koordw from '../chatwerkzeuge/koordinator.ts';
import * as koord from '../koordinator.ts';

const SCHLUESSELKOPF = 'x-werkzeug-schluessel';

export async function routenWerkzeuge(haupt: Haupt, req: any, res: any, url: URL, m: string, parts: string[]) {
  if (parts[1] !== 'werkzeuge') return WEITER;

  // Anlegen und Anhaengen. Das Geheimnis kommt vom App-Token, nicht aus dem Schluessel.
  if (parts[2] === 'schluessel' && m === 'POST') {
    const b = await haupt.readBody(req);
    const c = haupt.needChat(String(b.chatId || ''));
    const erlaubt: string[] = (Array.isArray(b.erlaubt) ? b.erlaubt : []).map(String);
    for (const id of erlaubt) haupt.needChat(id); // nur vorhandene Chats
    // Ist dieser Chat der Koordinator seines Projekts, bekommt er die Rolle mit. Sie kommt vom Server,
    // nicht vom Aufrufer: ein gewoehnlicher Chat kann sich nicht als Koordinator ausgeben.
    const k = koordw.projektVonChat(haupt.db, c.id);
    const bereich = schluessel.anlegen(haupt.db, c.id, erlaubt, k ? { rolle: 'koordinator', projekt: k.projekt } : undefined);
    // Frisch angelegte Chats haben ihre Sitzung erst, wenn die Anlage durch ist. Kurz warten, dann erneut lesen.
    if (!c.session_id) { try { await Promise.resolve(haupt.createQueue); } catch { /* Anlage gescheitert, dann bleibt es ohne */ } }
    const frisch = haupt.db.chat(c.id) || c;
    let stand = 'nicht angehaengt';
    if (haupt.goose.status === 'ready' && frisch.session_id) stand = await anhaengen(haupt.goose, frisch.session_id, bereich, basisUrl(), true);
    return haupt.json(res, 200, { schluessel: bereich.schluessel, erlaubt: bereich.erlaubt, rolle: bereich.rolle, stand });
  }

  // Ab hier nur mit Sitzungsschluessel
  const kopf = String(req.headers[SCHLUESSELKOPF] || '');
  const alle = haupt.db.chats().filter((c: any) => !c.deleted_at && !c.archived).map((c: any) => c.id);
  const treffer = schluessel.zuSchluessel(haupt.db, alle, kopf);
  if (!treffer) return haupt.json(res, 401, { error: 'Schluessel fehlt oder gilt nicht' });

  // Die Grenze. Beim Koordinator wird sie bei jeder Anfrage frisch aus dem Projekt gelesen,
  // beim gewoehnlichen Chat ist es die eingetragene Liste.
  const istKoordinator = treffer.bereich.rolle === 'koordinator' && !!treffer.bereich.projekt;
  const projektId = treffer.bereich.projekt || '';
  const erlaubt = istKoordinator ? koordw.erreichbar(haupt.db, projektId, treffer.chatId) : treffer.bereich.erlaubt;
  const imBereich = (kennung: string) => erlaubt.includes(String(kennung || ''));

  if (parts[2] === 'chats' && m === 'GET') {
    const chats = erlaubt
      .map((id) => haupt.db.chat(id))
      .filter((c: any) => c && !c.deleted_at && !c.archived)
      .map((c: any) => ({
        kennung: c.id, titel: c.title || 'Ohne Titel',
        projekt: c.project_id ? haupt.db.project(c.project_id)?.name || '' : '',
        geleitet: c.id !== treffer.chatId,
      }));
    return haupt.json(res, 200, { chats });
  }

  if (parts[2] === 'nachricht' && m === 'POST') {
    const b = await haupt.readBody(req);
    const kennung = String(b.kennung || '');
    const text = String(b.text || '').trim();
    if (!text) return haupt.json(res, 400, { error: 'Der Text ist leer' });
    // Die Grenze: nur Chats im eigenen Bereich, und ein geloeschter Chat zaehlt nicht.
    if (!imBereich(kennung)) return haupt.json(res, 403, { error: 'Dieser Chat liegt nicht im Bereich dieses Schluessels' });
    const ziel = haupt.db.chat(kennung);
    if (!ziel || ziel.deleted_at) return haupt.json(res, 404, { error: 'Chat nicht gefunden' });
    if (haupt.L(ziel.id).prompting) return haupt.json(res, 409, { error: 'Der Chat arbeitet gerade' });
    await haupt.ensureLoaded(ziel);
    haupt.runPrompt(ziel, text);
    haupt.pushChat(ziel.id);
    return haupt.json(res, 202, { ok: true, titel: ziel.title || '' });
  }

  // Alles Weitere ist Sache des Koordinators.
  const nurKoordinator = () => {
    if (istKoordinator) return null;
    return haupt.json(res, 403, { error: 'Dieses Werkzeug steht nur dem Koordinator eines Projekts zur Verfügung' });
  };

  if (parts[2] === 'stand' && m === 'GET') {
    const nein = nurKoordinator(); if (nein) return nein;
    return haupt.json(res, 200, { text: koordw.standText(haupt.db, projektId, treffer.chatId) });
  }

  if (parts[2] === 'anhalten' && m === 'POST') {
    const nein = nurKoordinator(); if (nein) return nein;
    const b = await haupt.readBody(req);
    const kennung = String(b.kennung || '');
    if (!imBereich(kennung)) return haupt.json(res, 403, { error: 'Dieser Chat liegt nicht in deinem Bereich' });
    const ziel = haupt.db.chat(kennung);
    if (!ziel || ziel.deleted_at) return haupt.json(res, 404, { error: 'Chat nicht gefunden' });
    const lief = !!haupt.L(ziel.id).prompting;
    await haupt.stopChat(ziel);
    haupt.pushChat(ziel.id);
    return haupt.json(res, 200, { ok: true, titel: ziel.title || '', lief });
  }

  if (parts[2] === 'bericht' && m === 'POST') {
    const nein = nurKoordinator(); if (nein) return nein;
    const b = await haupt.readBody(req);
    const text = String(b.text || '').trim();
    if (!text) return haupt.json(res, 400, { error: 'Der Text ist leer' });
    const art = b.art === 'frage' ? 'frage' : 'bericht';
    koord.berichtMerken(haupt.db, projektId, art, text);
    haupt.broadcast({ type: 'reload' });
    return haupt.json(res, 201, { ok: true, art });
  }

  return haupt.json(res, 404, { error: 'Unbekannter Endpunkt' });
}
