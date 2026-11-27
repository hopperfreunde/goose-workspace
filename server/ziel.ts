// Werkstueck und Arbeitsplatz: Wo liegt der Code, an dem ein Vorhaben wirklich arbeiten muss?
// Reine Erkennung ohne Nebenwirkung. Der Aufrufer entscheidet, was er daraus macht (Vorschlag, Rueckfrage, Umzug).
import fs from 'node:fs';
import path from 'node:path';

export type Kandidat = { id: string; name: string; folder: string; kopie: boolean };

// Zaehlt Quelldateien in der Ausgabe von «git ls-files». mitPlan false blendet plan/ und .goose-agents/ aus,
// damit ein Arbeitsplatz, in dem nur die Vorhabenliste versioniert ist, nicht als Codeprojekt durchgeht.
export function zaehle(aus: string, mitPlan = true): number {
  return String(aus || '').split('\n').map((z) => z.trim())
    .filter((z) => /\.(?:tsx?|mjs|js|py|css|html|json|ya?ml)$/.test(z))
    .filter((z) => mitPlan || !/^(?:plan|\.goose-agents)\//.test(z)).length;
}

// Ein Entwicklungsstand der Weboberflaeche: server/main.ts plus package.json mit dem Namen goose-webui.
export function istWebuiKopie(folder: string): boolean {
  try {
    if (!fs.existsSync(path.join(folder, 'server', 'main.ts'))) return false;
    const pk = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8').replace(/^\uFEFF/, ''));
    return pk?.name === 'goose-webui';
  } catch { return false; }
}

const PROJEKTDATEIEN = ['package.json', 'pyproject.toml', 'go.mod', 'Cargo.toml'];

function hatProjektdatei(folder: string): boolean {
  try { return PROJEKTDATEIEN.some((n) => fs.existsSync(path.join(folder, n))); } catch { return false; }
}

// Kandidaten fuer einen Arbeitsplatz ohne eigenen Code. Weboberflaechen-Kopien zuerst, danach andere Projekte
// mit Projektdatei. Nicht vorhandene Ordner fallen weg, das eigene Projekt ebenfalls.
export function kandidaten(projects: { id: string; name: string; folder: string }[], ausserId: string): Kandidat[] {
  const kopien: Kandidat[] = []; const andere: Kandidat[] = [];
  for (const p of projects) {
    if (!p || p.id === ausserId || !p.folder) continue;
    if (!fs.existsSync(p.folder)) continue;
    if (istWebuiKopie(p.folder)) kopien.push({ id: p.id, name: p.name, folder: p.folder, kopie: true });
    else if (hatProjektdatei(p.folder)) andere.push({ id: p.id, name: p.name, folder: p.folder, kopie: false });
  }
  return [...kopien, ...andere];
}

// Passt das Vorhaben zu diesem Kandidaten? Eine Weboberflaechen-Kopie kommt nur in Frage, wenn der Text die
// Oberflaeche meint; jedes andere Projekt nur, wenn sein Name im Text vorkommt. Ohne Treffer wird nichts vorgeschlagen,
// dann bleibt es bei der klaren Absage statt eines falschen Ziels.
const WEBUI_WORTE = /Weboberfl|[Ww]eb-?UI|Vorhabenliste|Arbeitsverlauf|[Ee]inspiel|LiteLLM|Chatfenster|Rollen\b|Schaltfl|Reiter|server\/main|web\/src|Einstellungen/;

export function passt(text: string, k: Kandidat): boolean {
  const t = String(text || '');
  if (k.kopie) return WEBUI_WORTE.test(t);
  const n = String(k.name || '').toLowerCase().trim();
  return n.length > 2 && t.toLowerCase().includes(n);
}

// Ein Satz fuer die Oberflaeche: warum dieses Projekt als Ziel in Frage kommt.
export function warum(k: Kandidat): string {
  return k.kopie
    ? 'Dort liegt die Weboberflaeche als Entwicklungsstand, ihre Aenderungen lassen sich danach in die laufende App einspielen.'
    : 'Dort liegt ein Projekt mit Quellcode.';
}
