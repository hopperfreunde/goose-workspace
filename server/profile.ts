// Profile der Vorhaben als Haupt und Teilrezepte. Das Hauptrezept (profile/hauptrezept.yaml) nennt die Teilrezepte und die Auswahlregel,
// die Teilrezepte quick_fix.yaml und standard.yaml sind Direktläufe (ein Agent im eigenen Worktree, Prüfung durch das Backend),
// deep_architecture verweist auf den Ablauf mit mehreren Agenten. Welche Rolle ein Teilrezept nutzt, steht als goose_model im Rezept.
// Freie Modellwahl ist kein Profil: sie gehört in den normalen Chat (Modellknopf).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as werkstatt from './werkstatt.ts';

export type ProfilId = 'quick' | 'standard' | 'deep';
export const IDS: ProfilId[] = ['quick', 'standard', 'deep'];
export type Profil = { id: ProfilId; name: string; desc: string; weg: 'direkt' | 'ablauf'; datei: string; pruefer: boolean };
export const PROFILE: Profil[] = [
  { id: 'quick', name: 'Quick Fix', desc: 'Ein Agent mit kostenlosem Modell, nie Abo. Für kleine Fehler und Kleinigkeiten.', weg: 'direkt', datei: 'quick_fix', pruefer: false },
  { id: 'standard', name: 'Standard', desc: 'Ein starkes Reasoning Modell plant selbst und setzt um. Abo mit Vorrang, sonst die Zugänge der Rolle.', weg: 'direkt', datei: 'standard', pruefer: true },
  { id: 'deep', name: 'Deep Architecture', desc: 'Mehrere Agenten: Entwurf und Zerlegung, Umsetzer je Paket, Prüfer, Zusammenführen. Für große Vorhaben.', weg: 'ablauf', datei: 'deep_architecture', pruefer: true },
];
export const istId = (x: unknown): x is ProfilId => typeof x === 'string' && (IDS as string[]).includes(x);
export const EINGEBAUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'vorlagen', 'profile');

// Auswahlregel des Hauptrezepts. Ohne Einschätzung Standard.
export function vorschlag(it: { schaetzung?: any }): ProfilId {
  const e = it.schaetzung; const k = e?.kosten?.roh || e?.kosten;
  if (!e || !k) return 'standard';
  const risiko = Number(e.problemrisiko) || 0; const schritte = Array.isArray(e.schritte) ? e.schritte.length : 99; const tok = Number(k.tokensMax) || 0;
  if (e.machbarkeit === 'machbar' && risiko <= 0.15 && schritte <= 2 && tok <= 80000) return 'quick';
  if (schritte <= 5 && tok <= 400000) return 'standard';
  return 'deep';
}
export function effektiv(it: { profil?: string | null; schaetzung?: any }): ProfilId { return istId(it.profil) ? it.profil : vorschlag(it); }
export const wegVon = (id: ProfilId) => PROFILE.find((p) => p.id === id)!.weg;
// Runden und Zeitgrenze je Teilrezept (Obergrenze für die Kopie, das Rezept selbst kann weniger festlegen)
export const grenzen = (id: ProfilId) => (id === 'quick' ? { maxTurns: 22, timeoutMin: 15 } : { maxTurns: 45, timeoutMin: 35 });

// Ordner mit Haupt und Teilrezepten: zuerst die Werkstatt (der lebende, aenderbare Stand für alle Projekte), dann im
// Projekt, dann in der Vorlage, sonst die in der App eingebauten Fassungen. Eine Werkstatt gibt es nur, wenn der
// Mensch sie einmal geoeffnet hat; vorher bleibt alles wie bisher.
export function ordner(repo: string, template: string): string {
  const w = werkstatt.rezeptordnerFuer(); if (w) return w;
  for (const d of [path.join(repo, '.goose-agents', 'profile'), path.join(template, 'profile')]) if (fs.existsSync(path.join(d, 'hauptrezept.yaml'))) return d;
  return EINGEBAUT;
}
// Legt die Vorlage aus den eingebauten Fassungen an, damit Änderungen der Rollen dort landen und für alle Projekte gelten.
export function vorlageSichern(template: string): string {
  const d = path.join(template, 'profile');
  if (!fs.existsSync(path.join(d, 'hauptrezept.yaml'))) { fs.mkdirSync(d, { recursive: true }); for (const f of fs.readdirSync(EINGEBAUT)) if (!fs.existsSync(path.join(d, f))) fs.copyFileSync(path.join(EINGEBAUT, f), path.join(d, f)); }
  return d;
}
const lesen = (f: string) => { try { return fs.readFileSync(f, 'utf8').replace(/^﻿/, ''); } catch { return ''; } };
export function rolleIn(dir: string, datei: string): string { return /^\s*goose_model:\s*["']?([\w.\-\/]+)/m.exec(lesen(path.join(dir, datei + '.yaml')))?.[1] || ''; }
export function rolleSetzen(dir: string, datei: string, rolle: string) {
  if (!/^rolle-[a-z0-9][a-z0-9\-]{0,40}$/.test(rolle)) throw new Error('Ungültiger Rollenname');
  const f = path.join(dir, datei + '.yaml'); const t = lesen(f); if (!t) throw new Error('Teilrezept ' + datei + ' fehlt');
  const bak = f + '.bak'; if (!fs.existsSync(bak)) fs.writeFileSync(bak, t, 'utf8');
  fs.writeFileSync(f, t.replace(/^(\s*goose_model:\s*).*$/m, '$1' + rolle), 'utf8');
}
// Teilrezepte laut Hauptrezept (Name, Pfad, Beschreibung) für die Anzeige im Reiter Rezepte
export function teilrezepte(dir: string): { name: string; pfad: string; beschreibung: string; rolle: string }[] {
  const t = lesen(path.join(dir, 'hauptrezept.yaml')); const block = t.split(/^sub_recipes:\s*$/m)[1]?.split(/^\S/m)[0] || '';
  return [...block.matchAll(/-\s*name:\s*(\S+)\s*\n\s*path:\s*(\S+)(?:\s*\n\s*description:\s*"?([^"\n]*)"?)?/g)].map((m) => {
    const pfad = path.resolve(dir, m[2]);
    return { name: m[1], pfad, beschreibung: m[3] || '', rolle: /^\s*goose_model:\s*["']?([\w.\-\/]+)/m.exec(lesen(pfad))?.[1] || '' };
  });
}
