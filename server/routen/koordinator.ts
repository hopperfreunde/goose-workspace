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
import * as schluessel from '../chatwerkzeuge/schluessel.ts';
import { anhaengen, abhaengen, basisUrl } from '../chatwerkzeuge/anhaengen.ts';
import * as uebergabe from '../uebergabe.ts';

export async function routenKoordinator(haupt: Haupt, req: any, res: any, url: URL, m: string, parts: string[]) {
  if (parts[1] !== 'projects' || !parts[2] || parts[3] !== 'koordinator') return WEITER;
  const p = haupt.db.project(parts[2]); if (!p) throw haupt.httpError(404, 'Projekt nicht gefunden');
  const projectId = p.id;

  const antwort = () => {
    const stand = koord.lies(haupt.db, projectId);
    return {
      projekt: p.name,
      koordinator: stand.chat,
      geleitet: stand.geleitet,
      eintraege: koord.anzahl(p.folder, stand),
      berichte: koord.berichte(haupt.db, projectId).length,
      freigabe: koord.freigabe(haupt.db, projectId),
      modus: koord.modus(haupt.db, projectId),
    };
  };

  // Helfer: stellt sicher, dass der Koordinator seinen Schluessel hat und die Erweiterung an der Sitzung haengt.
  async function koordinatorBereit(chatId: string): Promise<void> {
    let b = schluessel.bereich(haupt.db, chatId);
    if (!b || b.rolle !== 'koordinator' || b.projekt !== projectId) {
      b = schluessel.anlegen(haupt.db, chatId, [], { rolle: 'koordinator', projekt: projectId });
    }
    if (haupt.goose.status === 'ready') {
      const sid = haupt.db.chat(chatId)?.session_id;
      if (sid) await anhaengen(haupt.goose, sid, b, basisUrl(), true);
      else {
        // Noch keine Sitzung -> warte kurz auf den Creator, dann haenge an.
        try { await Promise.resolve(haupt.createQueue); } catch { /* ignorieren */ }
        const sid2 = haupt.db.chat(chatId)?.session_id;
        if (sid2) await anhaengen(haupt.goose, sid2, b, basisUrl(), true);
      }
    }
  }

  if (m === 'GET' && !parts[4]) {
    const stand = koord.lies(haupt.db, projectId);
    if (stand.chat) await koordinatorBereit(stand.chat);
    return haupt.json(res, 200, antwort());
  }

  if (m === 'POST' && !parts[4]) {
    const stand = koord.lies(haupt.db, projectId);
    if (stand.chat && haupt.db.chat(stand.chat)) {
      await koordinatorBereit(stand.chat);
      const c = haupt.db.chat(stand.chat)!;
      return haupt.json(res, 200, { chat: haupt.chatView(c), neu: false, ...antwort() });
    }
    const c = haupt.createChat(projectId, false);
    haupt.db.setTitle(c.id, 'Koordinator: ' + p.name);
    koord.setzeChat(haupt.db, projectId, c.id);
    await koordinatorBereit(c.id);
    haupt.pushChat(c.id);
    haupt.broadcast({ type: 'reload' });
    const neu = haupt.db.chat(c.id)!;
    return haupt.json(res, 201, { chat: haupt.chatView(neu), neu: true, ...antwort() });
  }

  // Freigabe: Chris sagt Ja, dann darf der Koordinator Chats starten. Gilt 30 Minuten und nur einmal.
  if (parts[4] === 'modus' && m === 'POST') {
    const b = await haupt.readBody(req).catch(() => ({} as any));
    const r = koord.setzeModus(haupt.db, projectId, String(b.modus || ''));
    if (r.fehler) return haupt.json(res, 400, { error: r.fehler });
    haupt.broadcast({ type: 'reload' });
    return haupt.json(res, 200, { modus: r.modus, text: koord.modusText(r.modus) });
  }

  if (parts[4] === 'freigabe' && m === 'POST') {
    const at = koord.freigeben(haupt.db, projectId);
    haupt.broadcast({ type: 'reload' });
    return haupt.json(res, 200, { freigabe: at, giltBis: new Date(Date.parse(at) + koord.FREIGABE_MS).toISOString() });
  }
  if (parts[4] === 'freigabe' && m === 'DELETE') {
    koord.freigabeWeg(haupt.db, projectId);
    haupt.broadcast({ type: 'reload' });
    return haupt.json(res, 200, { freigabe: null });
  }

  // Schnitt: Der Koordinator wird ein neuer Chat mit Übergabeprotokoll. Der alte bleibt als Archiv lesbar,
  // verliert aber seinen Werkzeugschlüssel – der Agent kann ihn nicht weiterlesen, Chris schon.
  if (parts[4] === 'schnitt' && m === 'POST') {
    const stand = koord.lies(haupt.db, projectId);
    if (!stand.chat || !haupt.db.chat(stand.chat)) throw haupt.httpError(400, 'Dieses Projekt hat noch keinen Koordinator');
    const alter = stand.chat;
    const text = uebergabe.protokoll(haupt.db, p, alter);
    const datei = uebergabe.ablegen(p, text);
    schluessel.entfernen(haupt.db, alter); // der alte Chat ist kein Koordinator mehr
    const altSitzung = haupt.db.chat(alter)?.session_id;
    if (altSitzung && haupt.goose.status === 'ready') await abhaengen(haupt.goose, altSitzung).catch(() => false);
    const c = haupt.createChat(projectId, false);
    haupt.db.setTitle(c.id, 'Koordinator: ' + p.name);
    koord.setzeChat(haupt.db, projectId, c.id);
    await koordinatorBereit(c.id);
    // Der alte Chat behält seinen Namen mit Vermerk, damit Chris ihn wiederfindet.
    const altTitel = haupt.db.chat(alter)?.title || 'Koordinator';
    haupt.db.setTitle(alter, altTitel.replace(/ · Übergabe.*$/, '') + ' · Übergabe ' + new Date().toISOString().slice(0, 10));
    haupt.pushChat(c.id);
    haupt.pushChat(alter);
    haupt.broadcast({ type: 'reload' });
    const neu = haupt.db.chat(c.id)!;
    await haupt.ensureLoaded(neu).catch(() => undefined);
    haupt.runPrompt(neu, text + '\n\n—\nDas ist dein Übergabeprotokoll' + (datei ? ' (abgelegt unter ' + datei + ')' : '')
      + '. Lies es und antworte mit drei Sätzen: wo das Projekt steht, was als Nächstes ansteht und was du von Chris brauchst.');
    return haupt.json(res, 201, { chat: haupt.chatView(neu), alt: alter, datei, ...antwort() });
  }

  if (m === 'POST' && parts[4]) {
    const { stand, fehler } = koord.uebergeben(haupt.db, projectId, parts[4]);
    if (fehler) throw haupt.httpError(409, fehler);
    // Neu geleiteter Chat: falls er eine Schluesselliste hat, wird sie beim naechsten Aufruf
    // ueber die frische 'erreichbar'-Liste im Werkzeugserver ignoriert (Rolle Koordinator).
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
