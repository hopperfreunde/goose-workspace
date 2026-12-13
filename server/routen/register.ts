// Routen des Registers. Zwei Stueck, beide nur lesend:
//   GET /api/projects/<id>/register           Zielzeile, Gruppen und Eintraege (mit Erstbefuellung beim ersten Aufruf)
//   GET /api/projects/<id>/register/<eid>     ein Eintrag mit seinen Kapiteln; der Text kommt aus der genannten Datei
// Geschrieben wird in diesem Schritt nichts. Die Regeln stehen in server/register.ts, die Textauslese in registertext.ts.
import fs from 'node:fs';
import path from 'node:path';
import { WEITER } from './weiter.ts';
import type { Haupt } from '../main.ts';
import * as register from '../register.ts';
import * as stelle from '../registertext.ts';
import * as plan from '../plan.ts';
import * as tor from '../tor.ts';

const DATEI = (folder: string) => path.join(folder, 'plan', 'register.json');
const START = (folder: string) => path.join(folder, 'plan', 'register-start.json');

const liesJson = (f: string): any => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// Register laden. Fehlt die Datei, wird sie einmal aus der Vorhabenliste und den Starteintraegen angelegt.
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

// Datei im Projektordner lesen, aber nie ausserhalb. Liefert '' wenn sie fehlt.
function liesDatei(folder: string, datei: string): string {
  const ziel = path.resolve(folder, datei); const basis = path.resolve(folder);
  if (!ziel.startsWith(basis + path.sep)) return '';
  try { return fs.readFileSync(ziel, 'utf8'); } catch { return ''; }
}

function zielZeile(folder: string) {
  const text = liesDatei(folder, path.join('plan', 'ziel.md')).trim();
  return { vorhanden: !!text, text: text.slice(0, 6000) };
}

// Kapitel eines Eintrags. Steht eine Quelle am Schritt, wird der Absatz von dort gelesen; sonst die Beschreibung
// des verknuepften Vorhabens; sonst der eigene Text. Nichts davon wird im Register gespeichert.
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

// Das verknuepfte Vorhaben mit Tor, Parkplatz, Abnahme und Slices. Tor und Parkplatz haengen am Verbund
// (Sammelkopf mit Slices); steht der Eintrag auf einem Teil, wird dorthin aufgeloest, damit nichts verloren geht.
// Die Gruppen selbst stehen nicht in plan.view(), darum wird die geladene Liste mitgelesen.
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

export async function routenRegister(haupt: Haupt, req: any, res: any, url: URL, m: string, parts: string[]) {
  if (parts[1] !== 'projects' || !parts[2] || parts[3] !== 'register') return WEITER;
  const p = haupt.db.project(parts[2]); if (!p) throw haupt.httpError(404, 'Projekt nicht gefunden');
  if (!fs.existsSync(p.folder)) throw haupt.httpError(409, 'Der Projektordner existiert nicht mehr');
  if (m !== 'GET') throw haupt.httpError(405, 'Das Register ist in diesem Schritt nur lesbar');
  const { reg, frisch } = laden(p.folder);

  if (!parts[4]) {
    const g = register.gruppen(reg);
    return haupt.json(res, 200, {
      ziel: zielZeile(p.folder), frisch, vorhanden: fs.existsSync(DATEI(p.folder)),
      g: { wartet: register.sortiert(g.wartet), laeuft: register.sortiert(g.laeuft), naechstes: register.sortiert(g.naechstes), eingeklappt: register.sortiert(g.eingeklappt) },
      zaehl: { eintraege: reg.eintraege.length, wartet: g.wartet.length, laeuft: g.laeuft.length, naechstes: g.naechstes.length, eingeklappt: g.eingeklappt.length },
      fehler: register.pruefen(reg),
    });
  }

  const e = reg.eintraege.find((x) => x.id === parts[4]);
  if (!e) throw haupt.httpError(404, 'Diesen Eintrag gibt es im Register nicht');
  return haupt.json(res, 200, {
    eintrag: e, kapitel: kapitel(p.folder, e),
    vorhaben: e.vorhaben ? vorhabenDaten(p.folder, e.vorhaben) : null,
    ziel: zielZeile(p.folder),
  });
}
