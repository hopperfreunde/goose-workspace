// Adressen für den Vorschau-Rahmen: prüfen, raten, erreichbar? Aus server/main.ts ausgelagert.
// Nur lokale Adressen werden geprüft: die Erreichbarkeitsprüfung läuft vom Backend aus und darf deshalb keine
// beliebigen Ziele abfragen.
import path from 'node:path';
import fs from 'node:fs';
import { httpError } from './httpFehler.ts';

export function isLocalHost(h: string): boolean { h = h.toLowerCase(); return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h.endsWith('.localhost'); }

// Speichern darf jede http- oder https-Adresse (auch ohne Schema eingegeben). Der Rahmen zeigt nur lokale Adressen,
// externe öffnet die Oberfläche in einem eigenen Tab.
export function cleanPreviewUrl(raw: unknown): string {
  let t = String(raw ?? '').trim(); if (!t) throw httpError(400, 'Keine Adresse angegeben');
  // Adresse aus der App selbst, zum Beispiel /ansichten/galerie/. Sie gilt auf jedem Gerät, auch am Handy.
  if (t.startsWith('/') && !t.startsWith('//')) { if (t.includes('\\') || /\s/.test(t)) throw httpError(400, 'Ungueltige Adresse'); return t; }
  if (!/^[a-z][a-z0-9+.\-]*:\/\//i.test(t)) t = (isLocalHost(t.split(/[/:?#]/)[0]) ? 'http://' : 'https://') + t;
  let u: URL; try { u = new URL(t); } catch { throw httpError(400, 'Das ist keine gültige Adresse. Beispiel: http://localhost:5173'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw httpError(400, 'Nur http oder https ist erlaubt');
  if (u.username || u.password) throw httpError(400, 'Adressen mit Benutzername oder Kennwort sind nicht erlaubt');
  return u.href;
}

export function cleanLocalPreviewUrl(raw: unknown): string {
  const href = cleanPreviewUrl(raw); if (!isLocalHost(new URL(href).hostname)) throw httpError(400, 'Die Erreichbarkeitsprüfung gilt nur für lokale Adressen (localhost oder 127.0.0.1)');
  return href;
}

// Ohne gespeicherte Adresse: der Entwicklungsport des Projekts, wenn er sich aus package.json erkennen lässt.
export function guessPreviewUrl(folder: string): string {
  let pj: any = null; try { pj = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8')); } catch { /* kein Node-Projekt */ }
  const dev = String(pj?.scripts?.dev || pj?.scripts?.start || '');
  const port = /--port[ =](\d{2,5})/.exec(dev)?.[1] || (/next/.test(dev) ? '3000' : /react-scripts/.test(dev) ? '3000' : '5173');
  return 'http://localhost:' + port;
}

export async function probePreview(url: string) {
  const t0 = Date.now(); const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 2500);
  try { const r = await fetch(url, { signal: ctl.signal, redirect: 'manual' }); r.body?.cancel().catch(() => {}); return { ok: true, status: r.status, ms: Date.now() - t0 }; }
  catch (e: any) { return { ok: false, error: e?.name === 'AbortError' ? 'Keine Antwort innerhalb von 2,5 Sekunden' : 'Nicht erreichbar' }; }
  finally { clearTimeout(timer); }
}
