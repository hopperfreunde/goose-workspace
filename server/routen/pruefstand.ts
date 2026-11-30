// Routen des Prüfstands: dieselbe feste Aufgabe, mehrere Rezeptfassungen, ein gemessener Vergleich.
// Hier wird nur gelesen und gestartet; gerechnet wird in server/pruefstand/, gestartet im Leerlauf vom Takt in main.ts.
import http from 'node:http';
import * as pruefstand from '../pruefstand/index.ts';
import * as werkstatt from '../werkstatt.ts';
import type { Haupt } from '../main.ts';
import { WEITER } from './weiter.ts';

export async function routenPruefstand(haupt: Haupt, req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, parts: string[]) {
  if (!(parts[1] === 'projects' && parts[2] && parts[3] === 'pruefstand')) return WEITER;
  const p = haupt.db.project(parts[2]); if (!p) throw haupt.httpError(404, 'Projekt nicht gefunden');
  const was = parts[4] || '';

  if (!was && m === 'GET') {
    const s = pruefstand.stand(p.id);
    return haupt.json(res, 200, {
      stand: s,
      belege: pruefstand.belege(p.id, 12),
      leerlauf: pruefstand.leerlauf(haupt),
      ziel: pruefstand.zielRezept(p.id, p),
      dateien: werkstatt.dateien(p.id).map((d) => ({ key: d.key, name: d.name })),
      varianten: pruefstand.varianten(p.id),
      ablage: pruefstand.ablagePfad(p.id),
    });
  }

  if (m !== 'POST') throw haupt.httpError(405, 'Methode nicht erlaubt');
  const b: any = await haupt.readBody(req);

  // Von Hand starten, etwa um eine Änderung sofort zu messen. Der Takt tut dasselbe im Leerlauf.
  if (was === 'start' && !parts[5]) {
    const r = pruefstand.starten(haupt, p.id, { key: b.key ? String(b.key) : undefined, automatisch: false });
    if (!r.ok) throw haupt.httpError(409, r.text);
    return haupt.json(res, 200, { ok: true, text: r.text, stand: pruefstand.stand(p.id) });
  }

  // Ablage: ganze Rezeptsätze, die neben dem Werkstattstand antreten. Angelegt wird eine Kopie des jetzigen
  // Stands; geändert wird sie im Ordner, nicht über die Oberfläche.
  if (was === 'varianten' && !parts[5]) {
    const r = pruefstand.varianteAblegen(haupt, p.id, { name: b.name ? String(b.name) : undefined, slug: b.slug ? String(b.slug) : undefined });
    if (!r.ok) throw haupt.httpError(409, r.text);
    return haupt.json(res, 200, { ok: true, text: r.text, slug: r.slug, varianten: pruefstand.varianten(p.id) });
  }
  if (was === 'varianten' && parts[5] && parts[6] === 'entfernen') {
    const r = pruefstand.varianteEntfernen(p.id, parts[5]);
    if (!r.ok) throw haupt.httpError(409, r.text);
    return haupt.json(res, 200, { ok: true, text: r.text, varianten: pruefstand.varianten(p.id) });
  }

  // Schalter: darf der Prüfstand im Leerlauf von selbst laufen?
  if (was === 'an' && !parts[5]) {
    pruefstand.setAn(p.id, b.an !== false);
    return haupt.json(res, 200, { stand: pruefstand.stand(p.id) });
  }

  throw haupt.httpError(404, 'Unbekannter Prüfstand-Aufruf');
}
