// Filterproxy für den Workspace Browser. Der gesamte Verkehr der Browser Instanz läuft hier durch.
// Der Proxy löst Namen selbst auf, lässt nur öffentliche Ziele zu und verbindet sich mit der geprüften Adresse.
// Damit erreicht eine fremde Seite weder das App Backend (Token), noch goose serve, noch Geräte im Heimnetz,
// auch nicht über Weiterleitungen, Unteranfragen oder DNS Rebinding (geprüft wird die Adresse, mit der verbunden wird).
import dns from 'node:dns';
import http from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';

// ---------- Adressprüfung ----------
function v4(ip: string): number[] | null { const p = ip.split('.'); if (p.length !== 4) return null; const n = p.map((x) => (/^\d{1,3}$/.test(x) ? Number(x) : NaN)); return n.some((x) => !(x >= 0 && x <= 255)) ? null : n; }
// IPv6 in acht 16 Bit Gruppen, auch mit :: und angehängter IPv4 Schreibweise
function v6(ip: string): number[] | null {
  let s = ip.toLowerCase().replace(/^\[|\]$/g, ''); const z = s.indexOf('%'); if (z >= 0) s = s.slice(0, z);
  const m = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (m) { const q = v4(m[1]); if (!q) return null; s = s.slice(0, m.index) + ((q[0] << 8) | q[1]).toString(16) + ':' + ((q[2] << 8) | q[3]).toString(16); }
  const parts = s.split('::'); if (parts.length > 2) return null;
  const head = parts[0] ? parts[0].split(':') : []; const tail = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  const fill = parts.length === 2 ? 8 - head.length - tail.length : 0; if (fill < 0 || (parts.length === 1 && head.length !== 8)) return null;
  const g = [...head, ...Array(fill).fill('0'), ...tail]; if (g.length !== 8 || g.some((x) => !/^[0-9a-f]{1,4}$/.test(x))) return null;
  return g.map((x) => parseInt(x, 16));
}
// Gibt true nur für Adressen im öffentlichen Internet. Alles Besondere (Loopback, privat, Link Local, geteilter Adressraum, Dokumentation, Multicast) ist gesperrt.
export function istOeffentlich(ip: string): boolean {
  const a = v4(ip);
  if (a) {
    const [x, y, z] = a;
    if (x === 0 || x === 10 || x === 127 || x >= 224) return false;
    if (x === 100 && y >= 64 && y <= 127) return false; // geteilter Adressraum, auch VPN Dienste wie Tailscale
    if (x === 169 && y === 254) return false; // Link Local, Cloud Metadaten
    if (x === 172 && y >= 16 && y <= 31) return false;
    if (x === 192 && y === 168) return false;
    if (x === 192 && y === 0 && (z === 0 || z === 2)) return false;
    if (x === 198 && (y === 18 || y === 19)) return false;
    if (x === 198 && y === 51 && z === 100) return false;
    if (x === 203 && y === 0 && z === 113) return false;
    return true;
  }
  const g = v6(ip); if (!g) return false;
  // IPv4 eingebettet (::ffff:a.b.c.d, ::a.b.c.d): wie die IPv4 Adresse behandeln
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) return istOeffentlich([g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join('.'));
  if ((g[0] & 0xe000) !== 0x2000) return false; // nur globale Adressen 2000::/3
  if (g[0] === 0x2001 && (g[1] === 0x0db8 || g[1] === 0)) return false; // Dokumentation, Teredo
  if (g[0] === 0x2002) return false; // 6to4 (bettet beliebige IPv4 Adressen ein)
  return true;
}

// Ports, die nichts im Browser verloren haben (Mail, Fernzugriff, Dateifreigaben, Datenbanken)
const GESPERRTE_PORTS = new Set([20, 21, 22, 23, 25, 53, 110, 111, 135, 137, 138, 139, 143, 389, 445, 465, 514, 587, 636, 993, 995, 1433, 1521, 2049, 3306, 3389, 5432, 5900, 6379, 9200, 11211, 27017]);

export type Aufloeser = (host: string) => Promise<string[]>;
const systemAufloeser: Aufloeser = async (host) => (await dns.promises.lookup(host, { all: true })).map((r) => r.address);

export type Ziel = { ok: true; ip: string } | { ok: false; grund: string };
// Prüft ein Ziel und liefert die Adresse, mit der verbunden werden darf. Hat ein Name auch nur eine gesperrte Adresse, wird abgelehnt.
export async function pruefeZiel(host: string, port: number, aufloeser: Aufloeser = systemAufloeser, erlaubteZiele: string[] = []): Promise<Ziel> {
  // Ausdrücklich freigegebene lokale Ziele (Host:Port), zum Beispiel der Änderungsserver; alles andere Lokale bleibt gesperrt
  if (erlaubteZiele.includes(host.replace(/^\[|\]$/g, '').toLowerCase() + ':' + port)) return { ok: true, ip: '127.0.0.1' };
  if (!(port >= 1 && port <= 65535)) return { ok: false, grund: 'Ungültiger Port' };
  if (GESPERRTE_PORTS.has(port)) return { ok: false, grund: 'Dieser Port ist gesperrt' };
  const h = host.replace(/^\[|\]$/g, '');
  if (!h || /[\s/\\@]/.test(h)) return { ok: false, grund: 'Ungültiger Name' };
  if (net.isIP(h)) return istOeffentlich(h) ? { ok: true, ip: h } : { ok: false, grund: 'Lokale oder private Adresse' };
  let ips: string[]; try { ips = await aufloeser(h); } catch { return { ok: false, grund: 'Name nicht auflösbar' }; }
  if (!ips.length) return { ok: false, grund: 'Name nicht auflösbar' };
  if (!ips.every(istOeffentlich)) return { ok: false, grund: 'Der Name zeigt auf eine lokale oder private Adresse' };
  return { ok: true, ip: ips[0] };
}

// ---------- Proxy ----------
export type ProxyOptionen = { aufloeser?: Aufloeser; verbinden?: (ip: string, port: number) => net.Socket; beiBlock?: (ziel: string, grund: string) => void; erlaubteZiele?: string[] };
export type Proxy = { port: number; close: () => Promise<void>; zaehler: { erlaubt: number; blockiert: number } };

const HOP = new Set(['connection', 'proxy-connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade']);

export async function startProxy(opt: ProxyOptionen = {}): Promise<Proxy> {
  const zaehler = { erlaubt: 0, blockiert: 0 };
  const verbinden = opt.verbinden || ((ip: string, port: number) => net.connect({ host: ip, port }));
  const block = (ziel: string, grund: string) => { zaehler.blockiert++; opt.beiBlock?.(ziel, grund); };
  const sockets = new Set<net.Socket>();
  const merken = (s: net.Socket) => { sockets.add(s); s.on('close', () => sockets.delete(s)); s.on('error', () => {}); };

  const server = http.createServer(async (req, res) => {
    // Einfache HTTP Anfrage (ohne TLS), der Browser schickt die volle Adresse
    let u: URL; try { u = new URL(req.url || ''); } catch { res.writeHead(400).end('Bad request'); return; }
    if (u.protocol !== 'http:') { res.writeHead(400).end('Nur http'); return; }
    const port = Number(u.port || 80); const z = await pruefeZiel(u.hostname, port, opt.aufloeser, opt.erlaubteZiele);
    if (!z.ok) { block(u.host, z.grund); res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Gesperrt: ' + z.grund); return; }
    zaehler.erlaubt++;
    const headers: Record<string, any> = {}; for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k.toLowerCase())) headers[k] = v;
    const up = http.request({ host: z.ip, port, method: req.method, path: u.pathname + u.search, headers, createConnection: () => verbinden(z.ip, port) }, (r) => {
      const h: Record<string, any> = {}; for (const [k, v] of Object.entries(r.headers)) if (!HOP.has(k.toLowerCase())) h[k] = v;
      res.writeHead(r.statusCode || 502, h); r.pipe(res);
    });
    up.setTimeout(30000, () => up.destroy());
    up.on('error', () => { if (!res.headersSent) res.writeHead(502).end('Bad gateway'); else res.destroy(); });
    req.pipe(up);
  });
  server.on('connection', merken);

  // HTTPS und WebSocket laufen als Tunnel (CONNECT), der Inhalt bleibt verschlüsselt
  server.on('connect', async (req, client: Duplex, head: Buffer) => {
    const m = /^(\[[^\]]+\]|[^:]+):(\d+)$/.exec(req.url || '');
    const fail = (code: number, text: string) => { try { client.end('HTTP/1.1 ' + code + ' ' + text + '\r\nConnection: close\r\n\r\n'); } catch { /* */ } };
    if (!m) return fail(400, 'Bad Request');
    const port = Number(m[2]); const z = await pruefeZiel(m[1], port, opt.aufloeser, opt.erlaubteZiele);
    if (!z.ok) { block(req.url || '', z.grund); return fail(403, 'Forbidden'); }
    zaehler.erlaubt++;
    const up = verbinden(z.ip, port); merken(up);
    up.setTimeout(60000, () => up.destroy());
    up.once('connect', () => { up.setTimeout(0); client.write('HTTP/1.1 200 Connection Established\r\n\r\n'); if (head.length) up.write(head); up.pipe(client); client.pipe(up); });
    up.on('error', () => fail(502, 'Bad Gateway'));
    client.on('error', () => up.destroy()); client.on('close', () => up.destroy());
  });

  await new Promise<void>((ok, err) => { server.once('error', err); server.listen(0, '127.0.0.1', () => ok()); });
  const port = (server.address() as net.AddressInfo).port;
  return { port, zaehler, close: () => new Promise<void>((ok) => { for (const s of sockets) s.destroy(); server.close(() => ok()); }) };
}
