// Profile der Vorhaben als Haupt und Teilrezepte. Das Hauptrezept (profile/hauptrezept.yaml) nennt die Teilrezepte und die Auswahlregel,
// die Teilrezepte quick_fix.yaml und standard.yaml sind Direktläufe (ein Agent im eigenen Worktree, Prüfung durch das Backend),
// deep_architecture verweist auf den Ablauf mit mehreren Agenten. Welche Rolle ein Teilrezept nutzt, steht als goose_model im Rezept.
// Freie Modellwahl ist kein Profil: sie gehört in den normalen Chat (Modellknopf).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as werkstatt from './werkstatt.ts';
import * as vergleich from './vergleich.ts';
import * as aufbau from './aufbau.ts';
import * as hueter from './hueter.ts';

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
  // Die Messung hat Vorrang vor der Daumenregel: solange ein einzelner Agent bei gleicher Qualität billiger ist, gilt
  // der Standardweg. Die Aufteilung wird nur vorgeschlagen, wenn eine Messung ihr für genau diese Aufgabenklasse einen
  // Vorsprung belegt (server/vergleich.ts). Sonst trug die Regel «viele Schritte, viele Tokens» die Aufteilung in jedes
  // große Vorhaben, obwohl der Prüfstand sie dort nie bestätigt hat.
  const klasse = klasseVon(it);
  if (vergleich.urteil(klasse) !== 'aufteilung') return 'standard';
  if (klasse === 'gross') return 'deep';
  if (schritte <= 5 && tok <= 400000) return 'standard';
  return 'deep';
}
// Ein Vorhaben, für das die gewöhnliche Leiter nicht gilt: mehrere unabhängige Pakete, die gleichzeitig gebaut werden
// können. Ob die Aufteilung dafür etwas bringt, misst der Prüfstand an einer eigenen Aufgabe. Solange dafür nichts
// gemessen ist, darf der Weg versucht werden – aber nur, wenn der Einschätzer ihn ausdrücklich verlangt.
export function gross(it: { schaetzung?: any }): boolean {
  const e = it.schaetzung; const k = e?.kosten?.roh || e?.kosten;
  const schritte = Array.isArray(e?.schritte) ? e.schritte.length : 0; const tok = Number(k?.tokensMax) || 0;
  return schritte >= 6 || tok > 600000;
}
// Die Aufgabenklasse, für die der Prüfstand ein eigenes Urteil hat. Kleine und große Vorhaben werden getrennt beurteilt:
// die Aufteilung kann sich für die eine Klasse lohnen und für die andere widerlegt sein.
export const klasseVon = (it: { schaetzung?: any }): vergleich.Klasse => (gross(it) ? 'gross' : 'klein');

// Der günstigste Weg mit einem einzelnen Agenten. Die Messung spricht nur über «ein Agent oder mehrere»; welcher
// Einzelagent es wird, richtet sich nach der Größe: ein winziger, risikoarmer Eingriff geht an Quick Fix, alles
// andere an Standard. Wichtig ist, dass «ein Agent» nicht automatisch «Standard» heißt – sonst verlöre jede
// Kleinigkeit den billigeren Weg, nur weil der Einschätzer «direkt» gesagt hat.
function einzelner(it: { schaetzung?: any }): ProfilId {
  return vorschlag(it) === 'quick' ? 'quick' : 'standard';
}

export function effektiv(it: { profil?: string | null; schaetzung?: any }): ProfilId {
  if (istId(it.profil)) return it.profil;
  // Der Aufbau fragt genauer als die grobe Klasse «klein oder groß»: er misst je Vorhabensgröße und lässt den
  // Einzelagenten gegen genau eine Aufteilung antreten (server/aufbau.ts, server/pruefstand/aufbauMessung.ts). Sagt
  // diese Messung für die Größe «ein Agent allein», startet gar kein Ablauf – sonst zahlte jedes solche Vorhaben
  // einen Planer für nichts. Steht die Stufe einer Größe fest (Hüter), gilt seine Entscheidung genauso.
  if (aufbauSolo(it)) return einzelner(it);
  // Der Einschätzer entscheidet den Weg mit (Feld «weg» in seiner Antwort). Sein Wort gilt, solange die Messung ihm
  // nicht widerspricht. Hat der Prüfstand die Klasse für den Einzelgänger entschieden, ist die Aufteilung dort
  // widerlegt – dann bleibt es beim Einzelagenten, auch bei einem großen Vorhaben (grund() sagt warum).
  const klasse = klasseVon(it); const stand = vergleich.urteil(klasse); const w = it.schaetzung?.weg;
  if (stand === 'solo' || w === 'direkt') return einzelner(it);
  if (w === 'ablauf') return stand === 'aufteilung' || klasse === 'gross' ? 'deep' : 'standard';
  return vorschlag(it);
}
// Die Größe eines Vorhabens und die Stufe, die der Hüter dafür gestellt hat (0 = automatisch). Vor dem Planen ist
// die Einschätzung die einzige Quelle für die Größe; im Ablauf zählt später die Zahl der Pakete.
function aufbauLage(it: { schaetzung?: any }): { klasse: aufbau.Klasse; fest: aufbau.AufbauId | null } {
  const klasse = aufbau.klasseAusSchaetzung(it.schaetzung);
  let fest: aufbau.AufbauId | null = null;
  try { fest = aufbau.ausZahl(hueter.wert('aufbau.' + klasse)); } catch { fest = null; }
  return { klasse, fest };
}
// Gilt für dieses Vorhaben nach der Aufbaumessung der Einzelagent? Beides muss stimmen: die Messung (oder der Hüter)
// sagt «ein Agent allein», und zwar für die Größe, in die dieses Vorhaben nach seiner Einschätzung fällt.
function aufbauSolo(it: { schaetzung?: any }): boolean {
  const { klasse, fest } = aufbauLage(it);
  return aufbau.soloFuer(it.schaetzung, fest);
}
// Warum dieses Teilrezept? Ein Satz für die Anzeige, wenn nicht der Mensch gewählt hat, sondern die Regel.
export function grund(it: { profil?: string | null; schaetzung?: any }): string {
  if (istId(it.profil)) return '';
  const w = it.schaetzung?.weg; const e = effektiv(it); const klasse = klasseVon(it); const stand = vergleich.urteil(klasse);
  // Sagt die Aufbaumessung für diese Größe «ein Agent allein», ist das der Grund – er ist genauer als die grobe Klasse.
  const al = aufbauLage(it);
  const aufbauGrund = aufbauSolo(it) ? 'Die Aufbaumessung belegt für diese Größe den Einzelagenten. ' + aufbau.wahl(al.klasse, undefined, al.fest).grund : '';
  if (w === 'ablauf' && e !== 'deep') return aufbauGrund || (stand === 'solo'
    ? 'Der Einschätzer wollte die Aufteilung, die Messung rät ab. ' + vergleich.kurz()
    : 'Der Einschätzer wollte die Aufteilung, das Vorhaben ist dafür aber zu klein. ' + vergleich.kurz());
  if (w === 'ablauf') return 'Der Einschätzer wählt die Aufteilung: ' + String(it.schaetzung?.wegGrund || 'großes Vorhaben mit unabhängigen Paketen');
  if (e === 'deep') return stand === 'aufteilung'
    ? 'Aufteilung, weil die Messung ihr für diese Klasse einen Vorsprung belegt. ' + vergleich.kurz()
    : 'Aufteilung, weil noch kein Vergleich für diese Größe vorliegt. ' + vergleich.kurz();
  if (e === 'quick') return 'Klein und risikoarm: ein Agent mit kostenlosem Modell. ' + vergleich.kurz();
  if (aufbauGrund) return aufbauGrund;
  if (stand === 'solo') return 'Ein Agent, weil die Messung für diese Klasse den Einzelgänger belegt. ' + vergleich.kurz();
  if (stand === 'offen' && klasse === 'gross') return 'Für diese Größe liegt noch kein Vergleich vor, deshalb der Einzelagent. Verlangt der Einschätzer die Aufteilung ausdrücklich, ist sie möglich.';
  return vergleich.kurz();
}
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
