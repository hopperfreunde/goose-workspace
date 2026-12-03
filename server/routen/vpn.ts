// Reiter «TU VPN» in den Einstellungen: Stand abfragen, verbinden, trennen.
// Die TU Kennung darf gemerkt werden, Passwort und Einmalcode nie.
import type http from 'node:http';
import type { Haupt } from '../main.ts';
import * as vpn from '../vpn.ts';
import { WEITER } from './weiter.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

const KENNUNG = /^[A-Za-z0-9._@][A-Za-z0-9._@-]{0,63}$/;

export async function routenVpn(req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string): Promise<any> {
  if (url.pathname === '/api/vpn' && m === 'GET') {
    const kennung = haupt.db.getSetting('vpnKennung') || '';
    return haupt.json(res, 200, { ...vpn.stand(), kennung });
  }
  if (url.pathname === '/api/vpn' && m === 'POST') {
    const b = await haupt.readBody(req);
    const aktion = String(b.aktion || '');
    if (aktion === 'trennen') {
      const r = await vpn.trennen();
      return haupt.json(res, 200, { ...vpn.stand(), ergebnis: r });
    }
    if (aktion !== 'verbinden') throw haupt.httpError(400, 'Unbekannte Aktion');
    const kennung = String(b.kennung ?? '').trim();
    if (kennung && KENNUNG.test(kennung)) haupt.db.setSetting('vpnKennung', kennung);
    const r = await vpn.verbinden({ user: kennung || haupt.db.getSetting('vpnKennung'), passwort: b.passwort, code: b.code });
    return haupt.json(res, 200, { ...vpn.stand(), ergebnis: r, kennung: haupt.db.getSetting('vpnKennung') || '' });
  }
  return WEITER;
}
