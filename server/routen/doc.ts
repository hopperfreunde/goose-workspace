// Leser für Markdown im Projektordner (Schritt S6 der Umbau Fahrplans):
// GET /api/projects/<id>/doc?pfad=plan/vorhaben/v-12.md
// Nur .md, nur innerhalb des Projektordners, Größe begrenzt. Alles andere wird abgewiesen,
// damit ein Pfad wie ../../meine-notizen.md nie über die Route nach draußen führt.
import fs from 'node:fs';
import path from 'node:path';
import type { Haupt } from '../main.ts';
import http from 'node:http';
import { WEITER } from './weiter.ts';
import * as mdnetz from '../mdnetz.ts';

// Obergrenze für einen Leser im Panel. Größere Dateien gehören nicht in die rechte Leiste.
const MAX_BYTES = 400_000;

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

// Prüft den Pfad und liest die Datei. Die Prüfungen liegen hier, damit Route und Tests dieselben Regeln nutzen.
export function lesen(folder: string, roh: unknown) {
  const pfad = String(roh ?? '').replace(/\\/g, '/').trim().replace(/^\.\//, '');
  if (!pfad) throw haupt.httpError(400, 'Bitte gib einen Pfad an, zum Beispiel plan/konzepte/umbau-fahrplan.md');
  if (pfad.startsWith('/') || /^[a-zA-Z]:/.test(pfad)) throw haupt.httpError(400, 'Nur Pfade innerhalb des Projekts, keine absoluten Pfade');
  if (!/\.md$/i.test(pfad)) throw haupt.httpError(400, 'Der Leser zeigt nur Markdown Dateien');
  if (pfad.split('/').includes('..')) throw haupt.httpError(400, 'Der Pfad darf nicht aus dem Projektordner herausführen');
  const wurzel = pfadWurzel(folder);
  const ziel = path.resolve(wurzel, pfad);
  if (ziel !== wurzel && !ziel.startsWith(wurzel + path.sep)) throw haupt.httpError(400, 'Der Pfad liegt außerhalb des Projektordners');
  let echt: string;
  try { echt = fs.realpathSync(ziel); } catch { throw haupt.httpError(404, 'Diese Datei gibt es nicht: ' + pfad); }
  // Auch ein Verweis im Projekt darf nicht nach draußen zeigen.
  if (!echt.startsWith(wurzel + path.sep)) throw haupt.httpError(400, 'Der Pfad liegt außerhalb des Projektordners');
  const st = fs.statSync(echt);
  if (!st.isFile()) throw haupt.httpError(404, 'Das ist keine Datei: ' + pfad);
  if (st.size > MAX_BYTES) throw haupt.httpError(413, 'Die Datei ist zum Anzeigen zu groß (' + Math.round(st.size / 1024) + ' KB)');
  return { pfad: path.relative(wurzel, echt).split(path.sep).join('/'), text: fs.readFileSync(echt, 'utf8'), groesse: st.size, grenze: MAX_BYTES };
}

function pfadWurzel(folder: string): string {
  try { return fs.realpathSync(path.resolve(folder)); } catch { return path.resolve(folder); }
}

export async function routenDoc(req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, parts: string[]) {
  // Reiter Netz: GET /api/projects/<id>/netz liefert Knoten und Kanten, POST /api/projects/<id>/netz/tresor legt .obsidian an
  if (parts[1] === 'projects' && parts[2] && parts[3] === 'netz') {
    const p = haupt.db.project(parts[2]); if (!p) throw haupt.httpError(404, 'Projekt nicht gefunden');
    if (!fs.existsSync(p.folder)) throw haupt.httpError(409, 'Der Projektordner existiert nicht mehr');
    if (!parts[4] && m === 'GET') return haupt.json(res, 200, mdnetz.bauen(p.folder));
    if (parts[4] === 'tresor' && !parts[5] && m === 'POST') { mdnetz.alsTresor(p.folder); return haupt.json(res, 200, { ok: true }); }
    throw haupt.httpError(405, 'Diese Aktion gibt es für das Netz nicht');
  }
  if (parts[1] !== 'projects' || !parts[2] || parts[3] !== 'doc' || parts[4]) return WEITER;
  if (m !== 'GET') throw haupt.httpError(405, 'Diese Route liest nur');
  const p = haupt.db.project(parts[2]); if (!p) throw haupt.httpError(404, 'Projekt nicht gefunden');
  if (!fs.existsSync(p.folder)) throw haupt.httpError(409, 'Der Projektordner existiert nicht mehr');
  return haupt.json(res, 200, lesen(p.folder, url.searchParams.get('pfad')));
}
