// Routen des Registers. Lesend und schreibend.
//   GET  /api/projects/<id>/register           Zielzeile, Gruppen und Eintraege (mit Erstbefuellung beim ersten Aufruf)
//   GET  /api/projects/<id>/register/<eid>     ein Eintrag mit seinen Kapiteln
//   POST /api/projects/<id>/register/eintrag   neuen Eintrag anlegen
//   PATCH /api/projects/<id>/register/eintrag/<eid>  Eintrag ändern
//   DELETE /api/projects/<id>/register/eintrag/<eid> Eintrag löschen
//   POST /api/projects/<id>/register/ordnung   Reihenfolge in «Als Nächstes» setzen (body { ids: string[] })
//   POST /api/projects/<id>/register/reservieren  Ausführer reservieren (body { id, art, id })
//   GET  /api/projects/<id>/register/eingang   Eingang lesen
//   POST /api/projects/<id>/register/eingang   unsichere Eingabe ablegen (body { text, thema? })
//   POST /api/projects/<id>/register/eingang/<eid>/zuordnen  Eingang in Register übernehmen
//   POST /api/projects/<id>/register/eingang/<eid>/ignorieren  Eingang verwerfen
//   POST /api/projects/<id>/register/eingabe   Eingabe deuten und verarbeiten (body { text })
import fs from 'node:fs';
import path from 'node:path';
import { WEITER } from './weiter.ts';
import { routenKoordinator } from './koordinator.ts';
import type { Haupt } from '../main.ts';
import * as register from '../register.ts';
import * as stelle from '../registertext.ts';
import * as plan from '../plan.ts';
import * as tor from '../tor.ts';
import * as abl from '../registerablage.ts';
import * as ein from '../einordnung.ts';
import * as chronist from '../chronist.ts';
import * as zettel from '../zettel.ts';

const DATEI = (folder: string) => path.join(folder, 'plan', 'register.json');
const START = (folder: string) => path.join(folder, 'plan', 'register-start.json');

const liesJson = (f: string): any => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };

function laden(folder: string): { reg: register.Register; frisch: number } {
  const f = DATEI(folder);
  const da = liesJson(f);
  if (da) return { reg: register.clean(da), frisch: 0 };
  let items: any[] = [];
  try { if (fs.existsSync(path.join(folder, 'plan', 'vorhaben.json'))) items = plan.loadPlan(folder).items; } catch { items = []; }
  const reg = register.ausPlan(items, liesJson(START(folder)));
  try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(reg, null, 2), 'utf8'); } catch { /* ohne Schreibrecht bleibt es beim gerechneten Stand */ }
  return { reg, frisch: reg.eintraege.length };
}

function liesDatei(folder: string, datei: string): string {
  const ziel = path.resolve(folder, datei); const basis = path.resolve(folder);
  if (!ziel.startsWith(basis + path.sep)) return '';
  try { return fs.readFileSync(ziel, 'utf8'); } catch { return ''; }
}

function zielZeile(folder: string) {
  const text = liesDatei(folder, path.join('plan', 'ziel.md')).trim();
  return { vorhanden: !!text, text: text.slice(0, 6000) };
}

function kapitel(folder: string, e: register.Eintrag) {
  const mitQuelle = e.schritte.filter((s) => s.quelle);
  if (mitQuelle.length) {
    return mitQuelle.map((s, i) => {
      const q = s.quelle!; const doc = liesDatei(folder, q.datei);
      const teil = doc ? stelle.abschnitt(doc, q.ueberschrift) : '';
      const text = q.marke && teil ? stelle.absatz(teil, q.marke) : teil;
      return {
        id: 'k' + i, titel: s.titel, zustand: s.zustand,
        text, herkunft: { datei: q.datei, ueberschrift: q.ueberschrift, marke: q.marke || '' },
        gefunden: !!text && !!doc,
      };
    });
  }
  if (e.vorhaben) {
    const doc = plan.readDoc(folder, e.vorhaben);
    const ausDoc = stelle.kapitel(doc);
    if (ausDoc.length) return ausDoc.map((k) => ({ ...k, herkunft: { datei: path.join('plan', 'vorhaben', e.vorhaben + '.md'), ueberschrift: k.titel, marke: '' }, gefunden: true }));
  }
  const eigener = String(e.text || '').trim();
  return eigener ? [{ id: 'k0', titel: 'Beschreibung', text: eigener, herkunft: null, gefunden: true }] : [];
}

function vorhabenDaten(folder: string, id: string) {
  let pl: any; let stand: Record<string, { ok: number; von: number }> = {};
  try { pl = plan.loadPlan(folder); stand = tor.abnahmeStand(folder, pl); } catch { return null; }
  const item = pl.items.find((i: any) => i.id === id);
  if (!item) return null;
  const verbund = pl.items.find((g: any) => g.id === (item.eltern || (item.gruppe ? item.id : ''))) || item;
  const nach = verbund.tor ? pl.items.find((x: any) => x.id === verbund.tor.nach) : null;
  const teile = pl.items.filter((i: any) => i.eltern === verbund.id)
    .map((i: any) => ({ id: i.id, titel: i.titel, status: i.status, teil: i.teil ?? null, tor: !!verbund.tor && verbund.tor.nach === i.id }));
  const summe = teile.reduce((a: any, t: any) => { const x = stand[t.id]; return x ? { ok: a.ok + x.ok, von: a.von + x.von } : a; }, { ok: 0, von: 0 });
  return {
    item: {
      id: item.id, titel: item.titel, status: item.status, bereich: item.bereich || '', art: item.art || '',
      eltern: item.eltern || null,
      tor: verbund.tor ? { nach: verbund.tor.nach, nachTitel: nach?.titel || '' } : null,
      torLog: (verbund.torLog || []).slice(-8),
      parkplatz: verbund.parkplatz || [],
    },
    verbund: verbund.id !== item.id ? { id: verbund.id, titel: verbund.titel } : null,
    teile,
    abnahme: teile.length ? (summe.von ? summe : null) : (stand[item.id] || null),
  };
}

function themenListe(reg: register.Register): string[] {
  const set = new Set<string>();
  for (const e of reg.eintraege) if (e.thema) set.add(e.thema);
  return [...set].sort();
}
function offeneListe(reg: register.Register): { titel: string; thema: string }[] {
  return reg.eintraege.filter((e) => ['idee', 'geplant', 'inArbeit', 'wartet'].includes(e.zustand)).map((e) => ({ titel: e.titel, thema: e.thema }));
}

export async function routenRegister(haupt: Haupt, req: any, res: any, url: URL, m: string, parts: string[]) {
  // Die Koordinator-Routen liegen unter demselben Projektdach; sie werden hier zuerst gefragt,
  // damit die Hauptdatei dafür keine Zeile mehr braucht.
  const kk = await routenKoordinator(haupt, req, res, url, m, parts);
  if (kk !== WEITER) return kk;
  if (parts[1] !== 'projects' || !parts[2] || parts[3] !== 'register') return WEITER;
  const p = haupt.db.project(parts[2]); if (!p) throw haupt.httpError(404, 'Projekt nicht gefunden');
  if (!fs.existsSync(p.folder)) throw haupt.httpError(409, 'Der Projektordner existiert nicht mehr');
  const { reg, frisch } = laden(p.folder);
  // Für die Ansicht: jeder Eintrag bekommt seine Welle mit, damit der Filter ohne eigene Rechnung auskommt.
  const mitWelle = (liste: register.Eintrag[]) => liste.map((e) => ({ ...e, welle: register.welle(e) }));

  // Lesende Routen
  if (m === 'GET') {
    if (!parts[4]) {
      // Der Chronist sieht bei Gelegenheit nach (gedrosselt): er ergänzt fehlende Verweise und meldet
      // Überholtes und Liegengebliebenes. Er verschiebt nichts; Chris entscheidet über die Vorschläge.
      let vorschlaege: chronist.Vorschlag[] = [];
      const schluessel = 'chronist.' + p.id;
      const zuletzt = Date.parse(haupt.db.getSetting(schluessel) || '');
      if (!zuletzt || Date.now() - zuletzt > chronist.DROSSEL_MS) {
        const c = chronist.lauf(p.folder, reg);
        if (c.geaendert) { try { abl.sichereRegister(p.folder, c.reg); } catch { /* ohne Schreibrecht bleibt der gerechnete Stand */ } }
        vorschlaege = c.vorschlaege;
        haupt.db.setSetting(schluessel, new Date().toISOString());
      }
      const g = register.gruppen(reg);
      return haupt.json(res, 200, {
        ziel: zielZeile(p.folder), frisch, vorhanden: fs.existsSync(DATEI(p.folder)),
        g: { wartet: mitWelle(register.sortiert(g.wartet)), laeuft: mitWelle(register.sortiert(g.laeuft)), naechstes: mitWelle(register.sortiert(g.naechstes)), eingeklappt: mitWelle(register.sortiert(g.eingeklappt)) },
        zaehl: { eintraege: reg.eintraege.length, wartet: g.wartet.length, laeuft: g.laeuft.length, naechstes: g.naechstes.length, eingeklappt: g.eingeklappt.length },
        themen: themenListe(reg), wellen: register.wellen(reg),
        fehler: register.pruefen(reg),
        vorschlaege,
      });
    }
    if (parts[4] === 'eingang') {
      return haupt.json(res, 200, { eintraege: abl.eingangLesen(p.folder) });
    }
    const e = reg.eintraege.find((x) => x.id === parts[4]);
    if (!e) throw haupt.httpError(404, 'Diesen Eintrag gibt es im Register nicht');
    return haupt.json(res, 200, {
      eintrag: { ...e, welle: register.welle(e) }, kapitel: kapitel(p.folder, e), zettel: zettel.zettel(e),
      vorhaben: e.vorhaben ? vorhabenDaten(p.folder, e.vorhaben) : null,
      ziel: zielZeile(p.folder),
    });
  }

  // Schreibende Routen
  const body = await haupt.readBody(req).catch(() => ({} as any));

  if (m === 'POST' && parts[4] === 'eintrag') {
    const e = abl.anlegen(p.folder, { titel: body.titel, text: body.text, thema: body.thema, bereich: body.bereich, gewicht: body.gewicht, gewichtGrund: body.gewichtGrund, quelle: body.quelle });
    return haupt.json(res, 201, { eintrag: e });
  }

  if (m === 'PATCH' && parts[4] === 'eintrag' && parts[5]) {
    let e: register.Eintrag | null = null;
    try { e = abl.aendern(p.folder, parts[5], body); }
    catch (fehler: any) { throw haupt.httpError(400, fehler?.message || 'Die Änderung ging nicht'); }
    if (!e) throw haupt.httpError(404, 'Diesen Eintrag gibt es nicht');
    return haupt.json(res, 200, { eintrag: { ...e, welle: register.welle(e) } });
  }

  if (m === 'DELETE' && parts[4] === 'eintrag' && parts[5]) {
    const ok = abl.loeschen(p.folder, parts[5]);
    return haupt.json(res, 200, { ok });
  }

  if (m === 'POST' && parts[4] === 'ordnung') {
    const ids = Array.isArray(body?.ids) ? body.ids.filter((x: any) => typeof x === 'string') : [];
    abl.reihenfolge(p.folder, ids);
    return haupt.json(res, 200, { ok: true });
  }

  if (m === 'POST' && parts[4] === 'reservieren') {
    const art = body?.art; const aid = body?.id; const eid = body?.eintrag;
    if (!eid || !art || !aid) throw haupt.httpError(400, 'Bitte eintrag, art und id angeben');
    const ausf: register.Ausfuehrer = { art: art as 'vorhaben' | 'chat' | 'koordinator', id: aid };
    const { eintrag, fehler } = abl.reserviere(p.folder, eid, ausf);
    if (fehler) throw haupt.httpError(409, fehler);
    return haupt.json(res, 200, { eintrag });
  }

  if (m === 'POST' && parts[4] === 'eingang' && !parts[5]) {
    const e = abl.eingangAdd(p.folder, String(body?.text || ''), body?.thema ? String(body.thema) : undefined);
    return haupt.json(res, 201, { eintrag: e });
  }

  if (m === 'POST' && parts[4] === 'eingang' && parts[5] && parts[6] === 'zuordnen') {
    const e = abl.eingangZuordnen(p.folder, parts[5], body?.thema ? String(body.thema) : 'Allgemein');
    if (!e) throw haupt.httpError(404, 'Diesen Eingangs-Eintrag gibt es nicht');
    return haupt.json(res, 200, { eintrag: e });
  }

  if (m === 'POST' && parts[4] === 'eingang' && parts[5] && parts[6] === 'ignorieren') {
    const ok = abl.eingangWeg(p.folder, parts[5]);
    return haupt.json(res, 200, { ok });
  }

  // Eingabe deuten und verarbeiten (zentrales Feld im Reiter Stand)
  if (m === 'POST' && parts[4] === 'eingabe') {
    const text = String(body?.text || '').trim();
    if (!text) throw haupt.httpError(400, 'Bitte schreibe etwas in das Feld.');
    const deutung = ein.deuten(text);
    if (!deutung.sicher) {
      const e = abl.eingangAdd(p.folder, text);
      return haupt.json(res, 200, { deutung, eingang: e, grund: deutung.warum });
    }

    if (deutung.art === 'frage') {
      // Suche im Register: Einträge deren Titel/Inhalt Wörter aus der Frage enthalten
      const worte = text.toLowerCase().split(/[^a-zäöüß0-9]+/).filter((w) => w.length > 3);
      const treffer = reg.eintraege.filter((e) =>
        worte.some((w) => e.titel.toLowerCase().includes(w) || e.text.toLowerCase().includes(w))
      ).slice(0, 8);
      return haupt.json(res, 200, { deutung, antwort: mitWelle(treffer), grund: treffer.length ? 'Dazu stehen Einträge im Register.' : 'Dazu finde ich im Register nichts.' });
    }

    if (deutung.art === 'auftrag') {
      // Bauschritt 3: Auftrag wird als Eintrag mit zustand 'idee' und Vermerk abgelegt.
      // Der Koordinator (Bauschritt 6) holt sich diese Aufträge.
      const e = abl.anlegen(p.folder, { titel: 'Auftrag: ' + text.slice(0, 80), text, thema: 'Allgemein', gewicht: 'jetzt', gewichtGrund: 'Auftrag aus dem Eingabefeld' });
      return haupt.json(res, 200, { deutung, eintrag: e, grund: 'Auftrag festgehalten. Der Koordinator wird ihn aufnehmen.' });
    }

    // Idee: Einordnung durch den Einschätzer versuchen (LLM)
    let thema = 'Allgemein'; let gewicht: 'jetzt' | 'spaeter' | 'ueberholt' = 'jetzt'; let grund = 'neu festgehalten'; let sicher = true;
    try {
      const ctx = await haupt.plannerContext();
      const rolle = haupt.einschaetzerRolle(ctx.roles);
      if (rolle) {
        const msgs = ein.buildMessages(text, themenListe(reg), offeneListe(reg));
        const raw = await haupt.plannerJson(ctx.key, rolle.name, msgs, new AbortController());
        const ord = ein.einordnung(raw, themenListe(reg));
        if (ord) { thema = ord.thema; gewicht = ord.gewicht; grund = ord.grund; sicher = ord.sicher; }
      }
    } catch { /* Einschätzer nicht verfügbar → Heuristik */ }
    if (!sicher || themenListe(reg).length === 0) {
      const th = ein.themewahl(text, themenListe(reg)) || 'Allgemein';
      const e = abl.eingangAdd(p.folder, text, th);
      return haupt.json(res, 200, { deutung, eingang: e, grund: 'Einordnung unsicher → Eingang. Thema: ' + th });
    }
    const e = abl.anlegen(p.folder, { titel: text.slice(0, 80) || 'Idee', text, thema, gewicht, gewichtGrund: grund });
    return haupt.json(res, 200, { deutung, eintrag: e });
  }

  throw haupt.httpError(405, 'Diese Methode gibt es für das Register nicht');
}
