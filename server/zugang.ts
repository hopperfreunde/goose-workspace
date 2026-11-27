// Direktzugang über Abo CLIs: pro Ablaufrolle kann statt eines LiteLLM Alias ein Goose Anbieter mit Abo gewählt werden.
// Goose bleibt der Ausführer, nur goose_provider und goose_model im Rezept werden überschrieben.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type Zugang = { provider: string; model: string };
export type Angebot = { id: string; name: string; provider: string; model: string; hinweis: string };

// Rollen des Ablaufs, die einen Direktzugang bekommen können
export const ROLLEN: { key: string; name: string; desc: string }[] = [
  { key: 'planer', name: 'Planer', desc: 'Zerlegt ein Vorhaben in Pakete' },
  { key: 'umsetzer', name: 'Umsetzer', desc: 'Schreibt den Code eines Pakets, auch im Direktlauf' },
  { key: 'pruefer', name: 'Prüfer', desc: 'Prüft die Abnahmekriterien pro Paket' },
  { key: 'standard', name: 'Standard', desc: 'Starkes Reasoning Modell im Profil Standard, plant selbst' },
];

// Modellnamen laut Goose Dokumentation für Claude Code; der genaue Name beim ACP Anbieter wird beim ersten Test bestätigt
export const ANGEBOTE: Angebot[] = [
  { id: 'claude-sonnet', name: 'Claude Abo, Sonnet', provider: 'claude-code', model: 'sonnet', hinweis: 'Zählt gegen das Programmier Guthaben deines Claude Abos.' },
  { id: 'claude-opus', name: 'Claude Abo, Opus', provider: 'claude-code', model: 'opus', hinweis: 'Stärkstes Modell, verbraucht das Guthaben am schnellsten.' },
  { id: 'claude-haiku', name: 'Claude Abo, Haiku', provider: 'claude-code', model: 'haiku', hinweis: 'Günstig und schnell, für einfache Rollen.' },
  { id: 'gemini-pro', name: 'Google Gemini Abo, Pro (ungetestet)', provider: 'gemini-cli', model: 'gemini-2.5-pro', hinweis: 'Ungetestet: Goose nennt diesen Anbieter veraltet, Modellname unbestätigt.' },
  { id: 'gemini-flash', name: 'Google Gemini Abo, Flash (ungetestet)', provider: 'gemini-cli', model: 'gemini-2.5-flash', hinweis: 'Ungetestet: Goose nennt diesen Anbieter veraltet, Modellname unbestätigt.' },
];

// Copilot Modelle kommen live von Goose (providers/supported-models/list), die Kennung ist copilot:<Modell>
export const COPILOT_RX = /^copilot:[A-Za-z0-9._\-\/ ]{1,80}$/;
export const KONTEN: { env: string; label: string; cli: string }[] = [
  { env: 'ABO:claude', label: 'Claude Abo', cli: 'claude' },
  { env: 'ABO:copilot', label: 'GitHub Copilot (Student)', cli: 'github_copilot' },
  { env: 'ABO:gemini', label: 'Google Gemini Abo', cli: 'gemini' },
];
// Jede Rolle kann ein Abo bekommen; der Schlüssel ist der Rollenname ohne das Präfix rolle-
export const ROLLENKEY = /^[a-z0-9][a-z0-9\-]{0,40}$/;
const gueltig = (id: unknown) => typeof id === 'string' && (ANGEBOTE.some((a) => a.id === id) || COPILOT_RX.test(id));

export function parse(raw: string | null): Record<string, string> {
  try { const o = JSON.parse(raw || '{}'); const r: Record<string, string> = {}; for (const k of Object.keys(o || {})) if (gueltig(o[k]) && ROLLENKEY.test(k)) r[k] = o[k]; return r; } catch { return {}; }
}

// Position des Abos in der Rangfolge einer Rolle: 0 heißt vor allen Zugängen, 1 nach dem ersten Zugang, und so fort.
// Die Position liegt in einer eigenen Einstellung neben der Auswahl, damit alte Einstellungen ohne Position weiter gelten (dann 0).
export function parsePos(raw: string | null): Record<string, number> {
  try {
    const o = JSON.parse(raw || '{}'); const r: Record<string, number> = {};
    for (const k of Object.keys(o || {})) { const n = Number(o[k]); if (ROLLENKEY.test(k) && Number.isInteger(n) && n >= 0 && n <= 99) r[k] = n; }
    return r;
  } catch { return {}; }
}
// Position auf die Anzahl der Zugänge begrenzen: Wird ein Zugang entfernt, rückt ein Abo dahinter nach vorn.
export function posOf(pos: Record<string, number>, rolle: string, zugangsAnzahl: number): number {
  return Math.max(0, Math.min(pos[rolle] ?? 0, zugangsAnzahl));
}

// Sperre nach Limit: Solange sie gilt, läuft die Rolle über die Zugänge der LiteLLM Kette statt über das Abo. Sie liegt nur im Speicher und endet mit dem Neustart der App.
const sperre = new Map<string, { bis: number; grund: string }>();
export function sperren(rolle: string, minuten: number, grund: string) { sperre.set(rolle, { bis: Date.now() + minuten * 60000, grund }); }
export function gesperrt(rolle: string): { bis: number; grund: string } | null { const s = sperre.get(rolle); if (s && s.bis > Date.now()) return s; sperre.delete(rolle); return null; }
// Sperre von Hand aufheben: Nach dem Zurücksetzen des Limits soll die Rolle wieder ihr Abo nutzen, ohne die App neu zu starten.
export function freigeben(rolle: string) { sperre.delete(rolle); }
// Erkennt in der Ausgabe eines gescheiterten Laufs, dass das Abo nicht mehr antwortet (Limit oder Anmeldung). Zeitüberschreitung und Stillstand zählen nicht.
export function aboFehler(text: string): string {
  if (/rate.?limit|usage.?limit|(?:reached|exceeded)[^.\n]{0,30}limit|limit[^.\n]{0,25}(?:reached|exceeded|will reset|resets?)|resets? (?:at|in)\b|\b(?:5|five).?hour limit|weekly limit|daily limit|session limit|quota|too many requests|\b429\b|credit balance|out of (?:credits|usage)|insufficient (?:credits?|quota|balance)|usage cap|overloaded|hit your limit/i.test(text)) return 'Limit erreicht';
  if (/not logged in|login required|please (?:log ?in|sign ?in)|authentication (?:failed|required)|unauthorized|\b401\b|invalid.*token/i.test(text)) return 'Anmeldung fehlt oder ist abgelaufen';
  return '';
}
// Erkennt, dass der Lauf über LiteLLM gescheitert ist, weil keine Stufe der Rolle mehr antwortet (alle Konten gesperrt, erschöpft oder nicht erreichbar).
// Fehler des Auftrags selbst (ungültige Anfrage, zu langer Kontext) zählen nicht, dort hilft ein anderes Modell nicht weiter.
export function llAusfall(text: string): string {
  if (/context (?:length|window)|too many tokens|invalid request|bad request|\b400\b|validation|max_tokens/i.test(text)) return '';
  const grund = aboFehler(text);
  if (grund) return grund === 'Limit erreicht' ? 'alle Zugänge am Limit' : grund;
  if (/all (?:\w+ )?(?:models|deployments)[^.\n]{0,40}(?:failed|exhausted)/i.test(text)) return 'alle Zugänge fehlgeschlagen';
  if (/no (?:healthy |available )?(?:deployments?|models?) (?:available|found)|no deployments? available/i.test(text)) return 'kein Zugang verfügbar';
  if (/litellm\.(?:api|service|internal|timeout|budget|proxy)[\w.]*error|(?:error code|status|http)[^\n]{0,12}\b50[0234]\b|bad gateway|service unavailable|connection (?:refused|error)/i.test(text)) return 'LiteLLM nicht erreichbar';
  return '';
}
export function fuer(rolle: string, auswahl: Record<string, string>): Zugang | null {
  if (gesperrt(rolle)) return null;
  const id = auswahl[rolle];
  if (id && COPILOT_RX.test(id)) return { provider: 'github_copilot', model: id.slice('copilot:'.length) };
  const a = ANGEBOTE.find((x) => x.id === id); return a ? { provider: a.provider, model: a.model } : null;
}

// Zustand der Claude CLI: installiert und angemeldet
export function claudeStatus(): Promise<{ installiert: boolean; angemeldet: boolean; version: string; text: string }> {
  const run = (args: string[]) => new Promise<{ ok: boolean; out: string }>((resolve) => {
    const win = process.platform === 'win32';
    execFile(win ? 'cmd' : 'claude', win ? ['/c', 'claude', ...args] : args, { timeout: 20000, windowsHide: true, maxBuffer: 1 << 20 }, (e, out, err) => resolve({ ok: !e, out: String(out || '') + String(err || '') }));
  });
  return (async () => {
    const v = await run(['--version']);
    if (!v.ok) return { installiert: false, angemeldet: false, version: '', text: 'Die Claude CLI ist nicht installiert (npm install -g @anthropic-ai/claude-code).' };
    const version = v.out.trim().split(/\r?\n/)[0] || '';
    const s = await run(['auth', 'status']); let angemeldet = false;
    try { angemeldet = !!JSON.parse(s.out.slice(s.out.indexOf('{'))).loggedIn; } catch { /* nicht lesbar */ }
    return { installiert: true, angemeldet, version, text: angemeldet ? 'Angemeldet.' : 'Noch nicht angemeldet. In einem Terminal claude eingeben und im Browser anmelden.' };
  })();
}

// Zustand der Gemini CLI: installiert, angemeldet erkennt man an den gespeicherten Google Zugangsdaten
export function geminiStatus(): Promise<{ installiert: boolean; angemeldet: boolean; version: string; text: string }> {
  return new Promise((resolve) => {
    execFile('cmd', ['/c', 'gemini', '--version'], { timeout: 20000, windowsHide: true }, (e, out) => {
      if (e) return resolve({ installiert: false, angemeldet: false, version: '', text: 'Die Gemini CLI ist nicht installiert (npm install -g @google/gemini-cli).' });
      const angemeldet = fs.existsSync(path.join(os.homedir(), '.gemini', 'oauth_creds.json'));
      resolve({ installiert: true, angemeldet, version: String(out || '').trim().split(/\r?\n/)[0] || '', text: angemeldet ? 'Angemeldet.' : 'Noch nicht angemeldet. Im Terminalfenster Anmeldung mit Google wählen und im Browser bestätigen.' });
    });
  });
}

// Öffnet ein sichtbares Terminalfenster mit dem Anmeldebefehl; die Anmeldung läuft im Browser, das Fenster danach schließen
export function loginFenster(cli: string): void {
  const cmd = cli === 'claude' ? 'claude auth login' : cli === 'gemini' ? 'gemini' : '';
  if (!cmd) throw new Error('Unbekannte Anmeldung');
  spawn('cmd', ['/c', 'start "" cmd /k ' + cmd], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
}
