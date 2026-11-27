// Reiter Updates: nachsehen, was bei GitHub bereitliegt, das Paket uebernehmen und das Repository eintragen.
import http from 'node:http';
import { WEITER } from './weiter.ts';
import * as update from '../update.ts';
import type { Haupt } from '../main.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

export async function routenUpdate(req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string) {
  if (url.pathname === '/api/update' && m === 'GET') return haupt.json(res, 200, update.status());
  if (url.pathname === '/api/update/pruefen' && m === 'POST') return haupt.json(res, 200, await update.pruefen(true));
  if (url.pathname === '/api/update/installieren' && m === 'POST') return haupt.json(res, 200, await update.installieren());
  if (url.pathname === '/api/update/repo' && m === 'PUT') {
    const b = await haupt.readBody(req);
    const r = String(b?.repo ?? '').trim();
    if (r && !/^[\w.-]+\/[\w.-]+$/.test(r)) throw haupt.httpError(400, 'Bitte in der Form Besitzer/Name angeben, zum Beispiel maxmustermann/goose-webui.');
    haupt.db.setSetting('updateRepo', r);
    return haupt.json(res, 200, update.status());
  }
  return WEITER;
}
