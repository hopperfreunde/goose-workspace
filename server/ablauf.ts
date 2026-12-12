// Hilfen für den Ablauf als Code: agentctl aufrufen und Teilrezepte mit «goose run» als Kindprozesse ausführen.
// Die Schrittfolge selbst steht in main.ts (runner), hier nur Prozesse, Rezeptkopien und das Auslesen der Antworten.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, type ChildProcess } from 'node:child_process';
import { extractJson } from './planner.ts';
import * as werkstatt from './werkstatt.ts';

export type Res = { code: number; out: string; err: string; timedOut: boolean; stalled?: boolean; abbruch?: string };
// Stillewächter: last() liefert den Zeitpunkt der letzten erkennbaren Aktivität (ms), onTick bekommt alle 10 s die Stille in Sekunden, bei quietKillMs ohne Aktivität wird der Prozess beendet
// abbruch (Meta-Harness, Aufgabe 8): Liefert der Wächter einen Grund, wird der Schritt wie bei der Stille beendet; der Grund steht danach in Res.abbruch.
export type Watch = { quietKillMs: number; last: () => Promise<number> | number; onTick?: (quietSec: number) => void; abbruch?: () => string | null };

// Zeilenenden: Die Arbeitsordner der Läufe bekommen LF statt CRLF (core.autocrlf=false nur für diese Kindprozesse). Das Edit Werkzeug von Goose vergleicht Text genau; mehrzeilige Ersetzungen mit LF fanden in CRLF Dateien nie eine Stelle (am 21.11. Auslöser der Fehlerkette vor der Endlosschleife).
// Läuft ein Kindprozess und liefert Ausgabe und Exit Code, ohne bei Code ungleich 0 abzubrechen (agentctl meldet FAIL so)
export function exec(cmd: string, args: string[], cwd: string, timeoutMs: number, env: Record<string, string> = {}, track?: Set<ChildProcess>, watch?: Watch): Promise<Res> {
  return new Promise((resolve) => {
    // detached: der Kindprozess bekommt eine eigene Prozessgruppe. Nur so lässt sich später der ganze Baum beenden;
    // ohne das überlebte ein hängender Gradle- oder Kotlin-Bau das Ende der Zeitgrenze und blockierte den nächsten Lauf.
    const p = spawn(cmd, args, { cwd, windowsHide: true, detached: process.platform !== 'win32', env: { ...process.env, GIT_TERMINAL_PROMPT: '0', PYTHONIOENCODING: 'utf-8', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.autocrlf', GIT_CONFIG_VALUE_0: 'false', ...env } });
    track?.add(p);
    let out = ''; let err = ''; let timedOut = false; let stalled = false; let busy = false; let abbruch: string | undefined;
    p.stdout.on('data', (d) => { out += d.toString(); if (out.length > 2_000_000) out = out.slice(-1_000_000); });
    p.stderr.on('data', (d) => { err += d.toString(); if (err.length > 200_000) err = err.slice(-100_000); });
    const t = setTimeout(() => { timedOut = true; kill(p); }, timeoutMs);
    p.on('error', (e) => { err += String(e.message); });
    const w = watch ? setInterval(async () => {
      if (busy || stalled) return; busy = true;
      try {
        const last = Math.max(0, Number(await watch.last()) || 0); const q = Math.max(0, Math.round((Date.now() - last) / 1000)); watch.onTick?.(q);
        // Die Schleifenbremse meldet sich hier: ein wiederholter Aufruf beendet den Schritt, aber erst nach dem Stillewächter-Takt.
        const grund = watch.abbruch ? watch.abbruch() : null;
        if (grund) { abbruch = grund; stalled = true; kill(p); }
        else if (q * 1000 >= watch.quietKillMs) { stalled = true; kill(p); }
      } catch { /* Wächter darf den Lauf nie stören */ } finally { busy = false; }
    }, 10000) : null;
    p.on('close', (code) => { clearTimeout(t); if (w) clearInterval(w); track?.delete(p); resolve({ code: code ?? -1, out, err, timedOut, stalled, abbruch }); });
  });
}
// Ganzen Prozessbaum beenden (goose startet eigene Unterprozesse, gradlew einen Daemon und einen Übersetzer).
// Ein SIGTERM an das direkte Kind genügt nicht: Die Hülle stirbt, die Java-Kinder laufen weiter, halten die Ausgabe
// offen und den Arbeitsordner gesperrt. Deshalb zuerst die ganze Gruppe freundlich, nach fünf Sekunden hart.
export function kill(p: ChildProcess) {
  const pid = p.pid;
  if (process.platform === 'win32') {
    try { if (pid) spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }); } catch { /* schon beendet */ }
    return;
  }
  if (!pid) { try { p.kill('SIGKILL'); } catch { /* schon beendet */ } return; }
  const signal = (sig: NodeJS.Signals) => {
    try { process.kill(-pid, sig); } catch { try { p.kill(sig); } catch { /* schon beendet */ } }
  };
  signal('SIGTERM');
  const hart = setTimeout(() => signal('SIGKILL'), 5000);
  if (typeof hart.unref === 'function') hart.unref();
}

// Wo die Agentenbausteine liegen: die Werkstatt (weiterentwickelte Rezepte für alle Projekte), sonst im Projekt,
// sonst die installierte Fassung in Goose, sonst die Vorlage der App.
// Das Werkzeug agentctl kommt dagegen aus dem Projekt, sobald es dort liegt: agentctl rechnet sein Repository aus dem
// eigenen Pfad. Aus der Werkstatt heraus zeigte es deshalb auf data/werkstatt — Arbeitsordner und state.json landeten
// im App-Repository statt im Projekt, und kein Paket fand seine Dateien. Die Rezepte bleiben die der Werkstatt, die
// Läufe arbeiten damit im richtigen Projektordner. Fehlt dort ein eigenes .goose-agents, legt werkzeugImProjekt
// das Werkzeug samt config.json vor dem ersten Aufruf im Projekt ab.
export function agentsDir(repo: string, template: string): { dir: string; agentctl: string } | null {
  const imProjekt = path.join(repo, '.goose-agents');
  const projektAgentctl = path.join(imProjekt, 'scripts', 'agentctl.py');
  const w = werkstatt.agentenordnerFuer();
  if (w) return { dir: w, agentctl: fs.existsSync(projektAgentctl) ? projektAgentctl : path.join(w, 'scripts', 'agentctl.py') };
  const cands = [
    imProjekt,
    path.join((process.platform === 'win32' ? path.join(os.homedir(), 'AppData', 'Roaming', 'Block', 'goose', 'config', 'recipes') : path.join(os.homedir(), '.config', 'goose', 'recipes')), 'agentensystem_v2'),
    template,
  ];
  for (const d of cands) {
    const a = path.join(d, 'scripts', 'agentctl.py');
    if (fs.existsSync(a)) return { dir: d, agentctl: a };
  }
  return null;
}
// Werkzeug ins Projekt legen, damit agentctl im richtigen Repository rechnet: es nimmt sein Repository aus dem
// eigenen Pfad, nie aus dem Arbeitsverzeichnis. Ein Aufruf direkt aus der Werkstatt schriebe state.json,
// Arbeitsordner und Zweige in die App statt ins Projekt (Fehler vom 1.12.). Die Werkstatt haelt ihr Werkzeug bei
// jedem Oeffnen auf dem Stand der Quelle; diese Kopie hier wird ebenso nachgezogen, damit Rezept und Werkzeug nicht
// auseinanderlaufen. Die Rezepte bleiben die der Werkstatt, die projekteigene config.json bleibt unangetastet.
export function werkzeugImProjekt(repo: string, ag: { dir: string; agentctl: string }): string {
  const ziel = path.join(repo, '.goose-agents', 'scripts', 'agentctl.py');
  const gleich = () => { try { return fs.readFileSync(ziel, 'utf8') === fs.readFileSync(ag.agentctl, 'utf8'); } catch { return false; } };
  try {
    if (fs.existsSync(ziel) && (gleich() || path.resolve(ziel) === path.resolve(ag.agentctl))) return ziel;
    fs.mkdirSync(path.dirname(ziel), { recursive: true });
    fs.copyFileSync(ag.agentctl, ziel);
    const quelle = path.join(path.dirname(path.dirname(ag.agentctl)), 'config.json');
    const config = path.join(repo, '.goose-agents', 'config.json');
    if (fs.existsSync(quelle) && !fs.existsSync(config)) fs.copyFileSync(quelle, config);
    return ziel;
  } catch { return fs.existsSync(ziel) ? ziel : ag.agentctl; } // nicht beschreibbar: der Aufrufer prueft den Ort
}
// Gegenprobe vor dem ersten Aufruf: agentctl muss im Projektordner liegen. Sonst schriebe es state.json, Arbeitsordner
// und Zweige dorthin, wo es selbst liegt – am 1.12. in die App statt ins Projekt, und der Läufer suchte die state.json
// vergebens. Lieber den Lauf anhalten als den fremden Ordner beschmutzen.
export function werkzeugPasst(repo: string, agentctl: string): boolean {
  const r = path.resolve(repo);
  return path.resolve(agentctl).startsWith(r + path.sep);
}
function recipeFile(dir: string, name: string): string | null {
  for (const f of [path.join(dir, name + '.yaml'), path.join(dir, 'subrecipes', name + '.yaml')]) if (fs.existsSync(f)) return f;
  return null;
}

// Kopie des Teilrezepts für die Kommandozeile: Anbieter custom_litellm (litellm scheitert dort ohne Schlüssel), ohne BOM.
// Liefert Pfad und die im Rezept deklarierten Parameter, damit nur diese übergeben werden.
export function prepareRecipe(dir: string, name: string, outDir: string, extra = '', maxTurns = 0, zugang?: { provider: string; model: string }, modell?: string): { file: string; keys: string[]; must: string[] } {
  const src = recipeFile(dir, name); if (!src) throw new Error('Teilrezept ' + name + ' nicht gefunden in ' + dir);
  let t = fs.readFileSync(src, 'utf8').replace(/^﻿/, '');
  t = t.replace(/goose_provider:\s*litellm\s*$/m, 'goose_provider: custom_litellm');
  // Abo über die Claude CLI (Anbieter claude-code) kennt Goose' Werkzeug für strukturierte Antworten nicht und lehnt Rezepte mit response Block ab.
  // Dann entfällt der Block, und das Ergebnis wird als JSON Zeile am Ende der Ausgabe verlangt (wird unten wie sonst ausgelesen).
  const antwortBlock = /^response:[ \t]*\r?\n(?:[ \t]+.*(?:\r?\n|$))+/m.exec(t);
  const cliAbo = !!zugang && /^(claude-code|gemini-cli)$/.test(zugang.provider);
  if (cliAbo && antwortBlock) {
    t = t.replace(antwortBlock[0], '');
    extra = (extra ? extra + '\n\n' : '') + 'ABSCHLUSS: Gib als allerletzte Ausgabe genau ein JSON Objekt in einer einzigen Zeile aus, ohne Codeblock und ohne Text davor oder danach. Die Felder sind (JSON Schema):\n' + antwortBlock[0].replace(/^response:\s*\r?\n/, '').replace(/\r?\n/g, '\n');
  }
  const ursprung = antwortBlock ? antwortBlock[0] : '';
  // Zusatzanweisung vorne in den Block instructions einfügen (goose run erlaubt --system nicht zusammen mit --recipe)
  if (extra) { const m = /^instructions:\s*[|>][-+]?\s*\r?\n([ \t]+)/m.exec(t); if (m) t = t.slice(0, m.index + m[0].length - m[1].length) + m[1] + extra.split(/\r?\n/).join('\n' + m[1]) + '\n' + m[1] + '\n' + t.slice(m.index + m[0].length - m[1].length); }
  if (zugang) { t = t.replace(/^(\s*goose_provider:).*$/m, '$1 ' + zugang.provider).replace(/^(\s*goose_model:).*$/m, '$1 ' + zugang.model); } // Abo statt LiteLLM Alias
  // Eskalationsleiter: eine spaetere Stufe laeuft mit ihrer eigenen Rolle. Ein Abo der Rolle geht weiter vor.
  else if (modell) t = t.replace(/^(\s*goose_model:).*$/m, '$1 ' + modell);
  if (maxTurns > 0) t = t.replace(/^(\s*max_turns:\s*)(\d+)/m, (_a, pre, n) => pre + Math.min(Number(n), maxTurns)); // Obergrenze für Modellrunden, damit kein Lauf ausufert
  const keys = [...t.matchAll(/^\s*-\s*key:\s*([\w-]+)/gm)].map((m) => m[1]);
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, name + '.yaml'); fs.writeFileSync(file, t, 'utf8');
  // Pflichtfelder der strukturierten Antwort, damit das richtige JSON aus der Ausgabe gewählt wird (Werkzeugausgaben enthalten auch JSON)
  const req = /^response:[\s\S]*?required:\s*\[([^\]]*)\]/m.exec(t) || /required:\s*\[([^\]]*)\]/.exec(ursprung);
  const must = req ? req[1].split(',').map((x) => x.trim().replace(/['"]/g, '')).filter(Boolean) : [];
  return { file, keys, must };
}

// Teilrezept ausführen und die strukturierte Antwort (letztes JSON Objekt auf stdout) zurückgeben
export async function runRecipe(goose: string, dir: string, name: string, params: Record<string, string>, cwd: string, outDir: string, timeoutMs: number, track: Set<ChildProcess>, watch?: Watch, opts?: { vorspann?: string; maxTurns?: number; zugang?: { provider: string; model: string } | null; modell?: string }): Promise<{ json: any; res: Res }> {
  const sys = 'Du arbeitest allein, niemand liest Zwischentexte und niemand antwortet. Kündige keine Schritte an, führe sie mit deinen Werkzeugen aus. Gib das strukturierte Ergebnis erst zurück, wenn die Aufgabe vollständig erledigt ist. Rückfragen nur, wenn ohne Antwort keine sinnvolle Arbeit möglich ist, und dann als echte Frage mit Fragezeichen.';
  const { file, keys, must } = prepareRecipe(dir, name, outDir, sys + (opts?.vorspann ? '\n\n' + opts.vorspann : ''), opts?.maxTurns || 0, opts?.zugang || undefined, opts?.modell || undefined);
  // Ohne Nutzer neigen Modelle dazu, einen Schritt anzukündigen und dann zu enden; deshalb die Zusatzanweisung im Rezept (siehe prepareRecipe)
  // --no-profile lädt keine Erweiterungen, auch nicht die im Rezept genannten; die Entwicklererweiterung deshalb ausdrücklich dazu
  const args = ['run', '--recipe', file, '--no-session', '--no-profile', '--with-builtin', 'developer', '-q'];
  for (const k of keys) { const v = params[k] ?? ''; args.push('--params', k + '=' + (v === '' ? 'keiner' : v.replace(/\r?\n/g, ' '))); }
  const res = await exec(goose, args, cwd, timeoutMs, { GOOSE_MODE: 'auto' }, track, watch);
  // Das Ergebnis ist das letzte JSON Objekt mit den Pflichtfeldern der Antwort; Werkzeugausgaben in stdout können ebenfalls JSON enthalten
  const fits = (j: any) => j && typeof j === 'object' && !Array.isArray(j) && (!must.length || must.every((k) => k in j));
  let json: any = null; const ls = (res.out + '\n' + res.err).split(/\r\n|\r|\n/); // das Ergebnis kann je nach Version auf stdout oder stderr stehen
  for (let k = ls.length - 1; k >= 0 && !json; k--) {
    const l = ls[k].trim(); if (!l.startsWith('{')) continue;
    try { const j = JSON.parse(l); if (fits(j)) json = j; } catch { try { const j = extractJson(ls.slice(k).join('\n')); if (fits(j)) json = j; } catch { /* weiter */ } }
  }
  // Zweiter Durchgang: goose haengt seine strukturierte Antwort ohne Zeilenumbruch an die letzte Werkzeugausgabe.
  // Endet diese ohne Umbruch, beginnt die Zeile nicht mit «{» und der Durchgang oben findet nichts (28.11. der Grund,
  // warum der Planer trotz fertigem Plan «kein auswertbares Ergebnis» meldete). Deshalb im hinteren Teil der Ausgabe
  // jedes «{» von hinten probieren, bis ein Objekt mit den Pflichtfeldern passt.
  if (!json) {
    const rest = (res.out + '\n' + res.err).slice(-20000); let stellen = 0;
    for (let i = rest.length - 1; i >= 0 && !json && stellen < 300; i--) {
      if (rest[i] !== '{') continue;
      stellen++;
      try { const j = extractJson(rest.slice(i)); if (fits(j)) json = j; } catch { /* weiter */ }
    }
  }
  return { json, res };
}

// agentctl next und start geben eine JSON Zeile aus
export function lastJsonLine(s: string): any { const ls = s.trim().split(/\r\n|\r|\n/).reverse(); for (const l of ls) { try { const j = JSON.parse(l); if (j && typeof j === 'object') return j; } catch { /* weiter */ } } return null; }

// Rezept für den Direktlauf: eine einzelne Umsetzung ohne Planer, Ergebnis als kleines JSON. Der Auftrag steht in einer Datei,
// der Parameter verweist nur darauf (mehrzeilige Parameter zerbrechen das YAML).
export function directRecipe(outDir: string, model: string, anweisung?: string): string {
  const ins = (anweisung || 'Du setzt genau ein kleines Vorhaben um. Der Auftrag mit Beschreibung und Abnahmekriterien steht in der Datei, die im Prompt genannt ist; lies sie zuerst.\nArbeite nur im aktuellen Arbeitsordner. Lies nur die Dateien, die du brauchst. Halte dich genau an die Abnahmekriterien und ändere nichts darüber hinaus, auch keine Zeichen am Dateianfang.\nCommit, Merge und Push übernimmt die Anwendung, führe sie nicht aus.').split('\n').map((l) => '  ' + l).join('\n');
  const y = `version: 1.0.0
title: Direktlauf
description: Setzt ein Vorhaben direkt um
instructions: |
${ins}
prompt: |
  Setze den Auftrag aus der Datei {{ auftrag }} um und gib danach das Ergebnis zurück.
parameters:
  - key: auftrag
    input_type: string
    requirement: required
    description: Pfad der Auftragsdatei
settings:
  goose_provider: custom_litellm
  goose_model: ${model}
  temperature: 0.2
  max_turns: 40
response:
  json_schema:
    type: object
    properties:
      status:
        type: string
        enum: [ERFOLG, BLOCKIERT]
      zusammenfassung:
        type: string
    required: [status, zusammenfassung]
`;
  fs.mkdirSync(path.join(outDir, 'direkt'), { recursive: true });
  fs.writeFileSync(path.join(outDir, 'direkt', 'direkt.yaml'), y, 'utf8');
  return path.join(outDir, 'direkt');
}
