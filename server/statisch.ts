// Auslieferung der Oberfläche: das gebaute Bündel aus web/dist und die eigenen Seiten des Agenten aus data/ansichten.
// Aus server/main.ts ausgelagert, damit die Hauptdatei unter ihrer Größe bleibt und die Wege der Auslieferung an einer
// Stelle stehen: Pfadprüfung gegen Ausbruch, Typen, Sicherheitsköpfe und die Ausnahme für die eigenen Seiten.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

export type Orte = { dist: string; ansichten: string; token: string };

// Eigene Seiten des Agenten kommen von der App selbst und dürfen deshalb im Vorschau-Reiter erscheinen; fremde
// Seiten bleiben ausgesperrt (SAMEORIGIN statt DENY, aber nur für /ansichten/).
export const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

const SICHER = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'SAMEORIGIN', 'content-security-policy': "frame-ancestors 'self'" };

function fehler(res: http.ServerResponse, status: number, text: string) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify({ error: text }));
}

// Nur liefern, was im Ordner liegt: «..» und fremde Pfade werden abgewiesen, nicht aufgelöst.
function datei(ordner: string, rel: string): string | null {
  const voll = path.resolve(ordner, '.' + rel);
  return voll.startsWith(ordner + path.sep) ? voll : null;
}

function sende(res: http.ServerResponse, file: string, cache: string, body?: Buffer | string) {
  const inhalt = body ?? fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': cache, ...SICHER });
  res.end(inhalt);
}

export function serveAnsicht(res: http.ServerResponse, rel: string, orte: Orte) {
  let p = rel === '/ansichten' ? '/' : rel.slice('/ansichten'.length);
  if (p === '' || p.endsWith('/')) p += 'index.html';
  const file = datei(orte.ansichten, p);
  if (!file) return fehler(res, 403, 'verboten');
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return fehler(res, 404, 'nicht gefunden');
  sende(res, file, 'no-store');
}

export function serveStatic(res: http.ServerResponse, url: URL, orte: Orte) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/ansichten' || rel.startsWith('/ansichten/')) return serveAnsicht(res, rel, orte);
  if (rel === '/' || !path.extname(rel)) rel = '/index.html';
  const file = datei(orte.dist, rel);
  if (!file) return fehler(res, 403, 'verboten');
  if (!fs.existsSync(file)) return fehler(res, 404, 'nicht gefunden');
  const body = fs.readFileSync(file);
  // Das Platzhalter-Token steht nur in der Startseite; sie darf nie aus dem Zwischenspeicher kommen.
  const start = rel === '/index.html';
  sende(res, file, start ? 'no-store' : 'max-age=3600', start ? body.toString('utf8').replace('__APP_TOKEN__', orte.token) : body);
}
