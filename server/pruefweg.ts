// Prüfwege je Projekt: PRUEFEN.md im Projektordner (oder plan/PRUEFEN.md) lesen, vorhandene Testskripte sammeln
// und feste Befehle je Kriterium aus einer vorhabenbezogenen Datei lesen. Vom Prüfer genutzt, damit er nicht rät.
// Projektweit gilt PRUEFEN.md (Text und Skriptliste). Feste Befehle je Kriterium stehen nur in einer Datei, die zum
// Vorhaben gehört (plan/vorhaben/<id>-pruefen.md oder plan/lauf/<id>-pruefen.md), denn die Kriterien K1 … gelten je
// Vorhaben anders. Eine projektweite K1-Zeile würde sonst auf jedes Vorhaben angewendet.
import fs from 'node:fs';
import path from 'node:path';

export type Pruefweg = {
  text: string;                 // Text aus PRUEFEN.md (gekürzt), falls vorhanden
  datei: string | null;         // Pfad dieser Datei
  skripte: string[];            // bekannte Prüfskripte im Projekt (relativ, max 8)
  befehle: Map<string, string>; // feste Befehle je Kriterium, nur aus der vorhabenbezogenen Datei
};

const MAX_TEXT = 6000;

function lies(p: string): string {
  try { return fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''); } catch { return ''; }
}

function lesePruefMarkdown(dir: string): { text: string; datei: string } | null {
  for (const k of [path.join(dir, 'PRUEFEN.md'), path.join(dir, 'plan', 'PRUEFEN.md')]) {
    const t = lies(k);
    if (t.trim()) return { text: t.slice(0, MAX_TEXT), datei: k };
  }
  return null;
}

// Vorhabenbezogene Datei mit festen Befehlen: plan/vorhaben/<id>-pruefen.md oder plan/lauf/<id>-pruefen.md
function leseVorhabenDatei(dir: string, id: string): { text: string; datei: string } | null {
  if (!/^[A-Za-z0-9._-]+$/.test(id)) return null;
  for (const k of [path.join(dir, 'plan', 'vorhaben', id + '-pruefen.md'), path.join(dir, 'plan', 'lauf', id + '-pruefen.md')]) {
    const t = lies(k);
    if (t.trim()) return { text: t, datei: k };
  }
  return null;
}

// Sammelt bekannte Prüfskripte (flach und eine Ebene tief, max 8). Nur Namen, die nach einem fertigen Prüflauf klingen.
function sammleSkripte(dir: string): string[] {
  // Erlaubt ist der Projektordner selbst und eine Ebene darunter (etwa auftraege/pruefen.sh)
  const muster = [
    /^(?:[^/]+\/)?(pruefen|test)[^/]*\.(sh|py|mjs|js)$/i,
    /^tests?\/(run|test|pruefen)[^/]*\.(sh|py|mjs|js)$/i,
    /^(?:[^/]+\/)?[^/]*pruef[^/]*\.(sh|py|mjs|js)$/i,
  ];
  const gefunden = new Set<string>();
  const walk = (d: string, tiefe = 0) => {
    if (tiefe > 1) return;
    let eintraege: fs.Dirent[] = [];
    try { eintraege = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of eintraege) {
      const rel = path.relative(dir, path.join(d, e.name)).replace(/\\/g, '/');
      if (e.isDirectory()) {
        if (!/^\./.test(e.name) && !/node_modules|dist|build|\.git/.test(rel)) walk(path.join(d, e.name), tiefe + 1);
      } else if (e.isFile() && muster.some((m) => m.test(rel))) gefunden.add(rel);
    }
  };
  walk(dir);
  // Skripte aus package.json zusätzlich nennen, sie sind der übliche Weg in Node-Projekten
  try {
    const pk = JSON.parse(lies(path.join(dir, 'package.json')) || '{}');
    if (pk?.scripts?.test) gefunden.add('npm test');
    if (pk?.scripts?.build) gefunden.add('npm run build');
    if (pk?.scripts?.typecheck) gefunden.add('npm run typecheck');
  } catch { /* kein package.json */ }
  return Array.from(gefunden).slice(0, 8);
}

// Zeilen der Form «- K1: befehl» oder «K1: befehl» (Bindestrich und Leerzeichen optional).
function parseBefehle(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const z of text.split(/\r?\n/)) {
    const m = z.match(/^\s*-?\s*([Kk]\d{1,2})\s*:\s*(.+)$/);
    if (m) map.set(m[1].toUpperCase(), m[2].trim());
  }
  return map;
}

// planDir ist der Hauptordner des Projekts: plan/ ist nicht versioniert und fehlt deshalb in jedem Worktree.
export function sammeln(dir: string, id = '', planDir = dir): Pruefweg {
  const md = lesePruefMarkdown(dir);
  const vorhaben = id ? leseVorhabenDatei(planDir, id) : null;
  const skripte = sammleSkripte(dir);
  // Text aus beiden Quellen, PRUEFEN.md zuerst; der Vorhabenteil ist knapper und wird hinten angehängt
  const text = [md?.text || '', vorhaben ? '\n\nBefehle je Kriterium für dieses Vorhaben (aus ' + path.basename(vorhaben.datei) + '):\n' + vorhaben.text.slice(0, 2000) : ''].join('').trim();
  const befehle = vorhaben ? parseBefehle(vorhaben.text) : new Map<string, string>();
  return { text, datei: md?.datei || vorhaben?.datei || null, skripte, befehle };
}