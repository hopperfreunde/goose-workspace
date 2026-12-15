// Routen der Chatwerkzeuge. Der Werkzeugserver eines Chats ruft sie mit seinem Sitzungsschluessel auf:
//   POST /api/werkzeuge/schluessel  legt je Chat einen Schluessel an und haengt den Werkzeugserver an die Sitzung (nur mit App-Token)
//   GET  /api/werkzeuge/chats       listet die Chats im Bereich des Schluessels (nur mit Schluessel)
//   POST /api/werkzeuge/nachricht   schickt einen Text in einen Chat im Bereich (nur mit Schluessel)
// Nur fuer den Koordinator eines Projekts:
//   GET  /api/werkzeuge/stand       Ziel, Register und geleitete Chats als Text
//   POST /api/werkzeuge/anhalten    haelt einen Chat im Bereich an
//   POST /api/werkzeuge/bericht     legt Chris eine Meldung oder Frage vor
//   POST /api/werkzeuge/chat-start  startet einen Chat mit eigenem Zweig, nur ab Autonomiestufe «Startet selbst»
// Die Schluesselroute ist in main.ts vom App-Token ausgenommen, weil sie ihr eigenes Geheimnis traegt.
import fs from 'node:fs';
import path from 'node:path';
import { WEITER } from './weiter.ts';
import type { Haupt } from '../main.ts';
import * as schluessel from '../chatwerkzeuge/schluessel.ts';
import { anhaengen, basisUrl } from '../chatwerkzeuge/anhaengen.ts';
import * as koordw from '../chatwerkzeuge/koordinator.ts';
import * as koord from '../koordinator.ts';
import * as abl from '../registerablage.ts';
import * as register from '../register.ts';
import { welle } from '../register.ts';
import * as planmitgabe from '../planmitgabe.ts';
import * as quellsicht from '../quellsicht.ts';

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
    // Nachbessern folgt aus der Stufe: Auf «Nur auf Zuruf» und «Startet selbst» schickt er nichts nach, ohne dass Chris es anstösst.
    if (istKoordinator && String(b.absicht || '') === 'nachbessern' && !koord.darfNachbessern(koord.modus(haupt.db, projektId))) {
      return haupt.json(res, 403, {
        error: 'Nachbessern verlangt die Stufe «Voll autonom». Stell die Autonomie im Chatkopf hoeher oder bitte Chris um Nachbesserung.',
      });
    }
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

  // Plan lesen: ohne «datei» die Liste der Plandokumente, mit «datei» deren Wortlaut.
  // So holt sich der Koordinator nur das, was zum naechsten Auftrag gehoert.
  if (parts[2] === 'plan' && m === 'POST') {
    const nein = nurKoordinator(); if (nein) return nein;
    const b = await haupt.readBody(req).catch(() => ({} as any));
    const p = haupt.db.project(projektId);
    if (!p) return haupt.json(res, 404, { error: 'Projekt nicht gefunden' });
    const datei = String(b.datei || '').trim();
    if (!datei) {
      const liste = planmitgabe.dateien(p.folder);
      const zeilen = liste.map((d) => '- ' + d.pfad + ' · ' + d.titel + ' · ' + d.zeichen + ' Zeichen');
      return haupt.json(res, 200, {
        text: liste.length ? 'Plandokumente (' + liste.length + '):\n' + zeilen.join('\n') : 'Unter plan/ liegt noch kein Markdown.',
        dateien: liste.map((d) => d.pfad),
      });
    }
    const g = planmitgabe.lies(p.folder, datei);
    if (g.fehler) return haupt.json(res, 404, { error: g.fehler });
    return haupt.json(res, 200, { pfad: g.pfad, text: g.text });
  }

  // Code ansehen: Ordner auflisten, eine Datei lesen oder im Projekt suchen. Nur lesen.
  // Der Koordinator soll einschaetzen koennen, was als Naechstes ansteht, ohne selbst zu schreiben.
  if (parts[2] === 'code' && m === 'POST') {
    const nein = nurKoordinator(); if (nein) return nein;
    const b = await haupt.readBody(req).catch(() => ({} as any));
    const p = haupt.db.project(projektId);
    if (!p) return haupt.json(res, 404, { error: 'Projekt nicht gefunden' });
    const was = String(b.was || '').trim();
    try {
      if (was === 'liste') {
        const l = quellsicht.liste(p.folder, String(b.ordner || ''));
        const zeilen = l.eintraege.map((e) => e.art === 'ordner' ? e.pfad : e.pfad + '  (' + Math.max(1, Math.round(e.groesse / 1024)) + ' KB)');
        return haupt.json(res, 200, {
          text: 'Im Ordner ' + l.ordner + ' liegen ' + l.eintraege.length + ' Einträge:\n' + zeilen.join('\n')
            + (l.mehr ? '\n... und ' + l.mehr + ' weitere, bitte einen Unterordner nennen.' : ''),
          eintraege: l.eintraege, mehr: l.mehr,
        });
      }
      if (was === 'datei') {
        const g = quellsicht.lies(p.folder, b.pfad, Number(b.ab) || 1);
        if (g.fehler) return haupt.json(res, 404, { error: g.fehler });
        return haupt.json(res, 200, {
          pfad: g.pfad, text: g.text, zeilen: g.zeilen, von: g.von, gekuerzt: g.gekuerzt,
          hinweis: g.gekuerzt ? 'Die Datei hat ' + g.zeilen + ' Zeilen. Der Rest kommt mit «ab» ab Zeile ' + (g.von + 500) + '.' : '',
        });
      }
      if (was === 'suche') {
        const t = quellsicht.suche(p.folder, b.muster, String(b.ordner || ''));
        if (t.fehler) return haupt.json(res, 400, { error: t.fehler });
        const zeilen = t.treffer.map((x) => x.pfad + ':' + x.zeile + '  ' + x.text);
        return haupt.json(res, 200, {
          text: t.treffer.length
            ? t.treffer.length + ' Treffer in ' + t.geprueft + ' Dateien:\n' + zeilen.join('\n') + (t.voll ? '\n(abgeschnitten, bitte genauer suchen)' : '')
            : 'Kein Treffer in ' + t.geprueft + ' Dateien.',
          treffer: t.treffer, geprueft: t.geprueft, voll: t.voll,
        });
      }
      return haupt.json(res, 400, { error: 'Unbekannter Blick: liste, datei oder suche erwartet.' });
    } catch (e: any) {
      return haupt.json(res, 404, { error: String(e && e.message ? e.message : e) });
    }
  }

  // Eigene Ideen festhalten: landet als Eintrag im Register (Zustand «Idee»), damit Chris sie sieht
  // und der Koordinator beim naechsten Stand wieder darauf stosst.
  if (parts[2] === 'idee' && m === 'POST') {
    const nein = nurKoordinator(); if (nein) return nein;
    const b = await haupt.readBody(req).catch(() => ({} as any));
    const titel = String(b.titel || '').trim();
    if (!titel) return haupt.json(res, 400, { error: 'Die Idee braucht einen Titel' });
    const p = haupt.db.project(projektId);
    if (!p) return haupt.json(res, 404, { error: 'Projekt nicht gefunden' });
    const e = abl.anlegen(p.folder, { titel, text: String(b.text || '').trim(), thema: String(b.thema || '').trim() || 'Ideen des Koordinators' });
    haupt.broadcast({ type: 'reload' });
    return haupt.json(res, 201, { kennung: e.id, titel: e.titel, thema: e.thema, zustand: e.zustand });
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

  // Chat starten: nach der Autonomiestufe, nur mit eigenem Arbeitszweig, hoechstens drei gleichzeitig
  // und hoechstens zwei ungepruefte Wellen. Der Chat wird sofort in den Rahmen uebergeben und bekommt den Auftrag.
  if (parts[2] === 'chat-start' && m === 'POST') {
    const nein = nurKoordinator(); if (nein) return nein;
    const b = await haupt.readBody(req);
    const p = haupt.db.project(projektId);
    if (!p) return haupt.json(res, 404, { error: 'Projekt nicht gefunden' });
    const auftrag = String(b.auftrag || '').trim();
    if (!auftrag) return haupt.json(res, 400, { error: 'Der Auftrag ist leer' });
    const titel = (String(b.titel || '').trim() || 'Auftrag des Koordinators').slice(0, 120);
    const eintragId = String(b.eintrag || '').trim();
    // Plandokumente, die der Koordinator diesem Chat mitgibt (Pfade unter plan/, siehe Werkzeug «plan_lesen»).
    const mit = planmitgabe.mitgeben(p.folder, b.dateien);

    const laufenderModus = koord.modus(haupt.db, projektId);
    const erlaubnis = koord.startErlaubt(laufenderModus);
    if (!erlaubnis.ok) return haupt.json(res, 409, { error: erlaubnis.grund });

    // Grenzen: drei Chats gleichzeitig, zwei ungepruefte Wellen.
    const stand = koord.lies(haupt.db, projektId);
    const laufend = stand.geleitet.filter((id) => haupt.L(id).prompting);
    if (laufend.length >= 3) return haupt.json(res, 409, { error: 'Es laufen schon drei Chats. Halte einen an, dann starte den naechsten.' });
    const neueWelle = welle({ titel: eintragId ? (liesEintrag(p.folder, eintragId)?.titel || titel) : titel });
    if (neueWelle) {
      const wellen = new Set<string>();
      for (const e of register.clean(liesRegister(p.folder)).eintraege) {
        if (e.ausfuehrer?.art === 'chat' && stand.geleitet.includes(e.ausfuehrer.id) && e.zustand === 'inArbeit') {
          const w = welle(e); if (w) wellen.add(w);
        }
      }
      if (wellen.size >= 2 && !wellen.has(neueWelle)) return haupt.json(res, 409, { error: 'Zwei ungepruefte Wellen laufen schon (' + [...wellen].join(', ') + '). Erst pruefen lassen.' });
    }

    // Eigenen Arbeitszweig anlegen: <projekt>.wt/chat-<id> auf Zweig chat/<id>, ausgehend vom aktuellen Stand.
    const cid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const wt = p.folder.replace(/[\\/]+$/, '') + '.wt' + path.sep + 'chat-' + cid;
    try {
      await haupt.raeumeArbeitsordner(p.folder, wt);
      await haupt.git(p.folder, ['-c', 'core.autocrlf=false', 'worktree', 'add', '-b', 'chat/' + cid, wt, 'HEAD'], 60000);
    } catch (e: any) {
      return haupt.json(res, 409, { error: 'Der eigene Arbeitszweig liess sich nicht anlegen (Git mit mindestens einem Commit noetig): ' + String(e?.message || e).slice(0, 200) });
    }

    const c = haupt.createChat(projektId, false, undefined, wt);
    haupt.db.setTitle(c.id, titel);
    koord.uebergeben(haupt.db, projektId, c.id);
    let reserviert = false;
    if (eintragId) {
      const r = abl.reserviere(p.folder, eintragId, { art: 'chat', id: c.id });
      reserviert = !r.fehler;
      if (r.fehler) haupt.broadcast({ type: 'reload' });
    }
    haupt.pushChat(c.id);
    haupt.broadcast({ type: 'reload' });

    // Warten, bis die Goose-Sitzung angelegt ist. createChat legt sie asynchron in der Anlage-Warteschlange
    // an; ohne dieses Warten ginge der erste Auftrag mit sessionId null an Goose und der Chat zeigte sofort
    // «Fehler im Lauf» (Invalid params: invalid type: null, expected a string).
    if (!haupt.db.chat(c.id)?.session_id) { try { await Promise.resolve(haupt.createQueue); } catch { /* Anlage gescheitert, wird unten gemeldet */ } }
    const frisch = haupt.db.chat(c.id)!;
    if (!frisch.session_id) {
      const grund = haupt.L(c.id).error || 'die Sitzung wurde nicht angelegt';
      haupt.db.setOutcome(c.id, 'error');
      return haupt.json(res, 502, { error: 'Chat angelegt, aber nicht gestartet: ' + grund });
    }
    await haupt.ensureLoaded(frisch).catch(() => undefined);
    const eintrag = eintragId ? liesEintrag(p.folder, eintragId) : null;
    haupt.runPrompt(frisch, auftragText(p.folder, auftrag, cid, wt, eintrag, mit.text));
    return haupt.json(res, 202, {
      kennung: c.id, titel, zweig: 'chat/' + cid, ordner: wt, reserviert,
      plan: mit.genommen, planAbgelehnt: mit.abgelehnt, planGekuerzt: mit.gekuerzt,
    });
  }

  return haupt.json(res, 404, { error: 'Unbekannter Endpunkt' });
}

function liesRegister(folder: string): register.Register {
  try {
    const roh = fs.readFileSync(path.join(folder, 'plan', 'register.json'), 'utf8').replace(/^\uFEFF/, '');
    return register.clean(JSON.parse(roh));
  } catch { return register.leer(); }
}

function liesEintrag(folder: string, id: string): register.Eintrag | null {
  return liesRegister(folder).eintraege.find((e) => e.id === id) || null;
}

// Das Ziel wird nur angebrochen mitgegeben: der Chat liest den Wortlaut ohnehin selbst nach.
const ZIEL_MAX = 700;
const EINTRAG_MAX = 700;

function zielText(folder: string): string {
  try {
    const voll = fs.readFileSync(path.join(folder, 'plan', 'ziel.md'), 'utf8').trim();
    if (voll.length <= ZIEL_MAX) return voll;
    return voll.slice(0, ZIEL_MAX).replace(/\s+\S*$/, '') + ' … (ganzer Wortlaut in plan/ziel.md)';
  } catch { return ''; }
}

function kurz(text: string, max: number): string {
  const t = String(text || '').trim();
  return t.length <= max ? t : t.slice(0, max).replace(/\s+\S*$/, '') + ' … (gekürzt)';
}

// Der erste Auftrag eines gestarteten Chats: Ziel, Registereintrag, Auftrag, mitgegebene Plandokumente und die Bedingungen.
function auftragText(folder: string, auftrag: string, cid: string, wt: string, eintrag?: register.Eintrag | null, plan?: string): string {
  const ziel = zielText(folder);
  const teile: string[] = [];
  if (ziel) teile.push('Ziel des Projekts (plan/ziel.md):\n' + ziel, '');
  if (eintrag) {
    const kopf = eintrag.titel + (eintrag.thema ? ' (' + eintrag.thema + ')' : '');
    const text = eintrag.text ? '\n' + kurz(eintrag.text, EINTRAG_MAX) : '';
    teile.push('Eintrag im Register [' + eintrag.id + ']: ' + kopf + text, '');
  }
  teile.push('Auftrag:\n' + auftrag, '');
  if (plan) teile.push(plan, '');
  teile.push('Bedingungen: Du arbeitest in ' + wt + ' auf dem Zweig chat/' + cid + '. Ein Paket, ein Commit mit verstaendlichem Betreff. Nichts zusammenfuehren, nichts einspielen, keine Freigaben erteilen. Am Ende meldest du kurz, was fertig ist und was offen bleibt.');
  return teile.join('\n');
}
