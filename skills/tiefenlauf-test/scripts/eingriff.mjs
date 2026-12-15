// Eingriffe: Lauf anstoßen, anhalten, aufräumen, Stopplinie lösen, Profil umstellen, Schlüssel prüfen.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { hole, sende } from './app-api.mjs';

export const schlafe = (ms) => new Promise((r) => setTimeout(r, ms));

export async function starten(basis, tk, pid) {
  return sende(basis, tk, '/api/projects/' + pid + '/plan/lauf', { action: 'start' });
}
export async function sofortAnhalten(basis, tk, pid) {
  return sende(basis, tk, '/api/projects/' + pid + '/plan/lauf', { action: 'stopnow' });
}
export async function stopplinieLoesen(basis, tk, pid) {
  return sende(basis, tk, '/api/projects/' + pid + '/plan/lauf', { action: 'option', stopLinie: { an: false } });
}
export async function steuerungAblauf(basis, tk, pid) {
  return sende(basis, tk, '/api/projects/' + pid + '/plan/lauf', { action: 'option', steuerung: 'ablauf' });
}

export function aufraeumen(ordner) {
  const skript = path.join(ordner, '.goose-agents', 'scripts', 'agentctl.py');
  if (!fs.existsSync(skript)) return 'kein agentctl.py gefunden';
  try {
    const aus = execFileSync('python', [skript, 'aufraeumen'], { cwd: ordner, encoding: 'utf8', timeout: 300000 });
    return String(aus).trim().split(/\r?\n/).slice(-3).join(' / ');
  } catch (e) {
    return 'aufraeumen fehlgeschlagen: ' + String(e.message || e).slice(0, 200);
  }
}

// Notlösung: ein Vorhaben, das im Ablauf hängen bleibt, auf den Direktlauf umstellen.
export function profilSetzen(ordner, id, profil) {
  const datei = path.join(ordner, 'plan', 'vorhaben.json');
  const plan = JSON.parse(fs.readFileSync(datei, 'utf8').replace(/^\uFEFF/, ''));
  const it = (plan.items || []).find((x) => x.id === id);
  if (!it) return 'Vorhaben ' + id + ' nicht gefunden';
  const alt = it.profil || '(leer)';
  it.profil = profil;
  fs.copyFileSync(datei, datei + '.bak-nacht');
  fs.writeFileSync(datei + '.tmp', JSON.stringify(plan, null, 2) + '\n', 'utf8');
  fs.renameSync(datei + '.tmp', datei);
  return 'Profil von ' + id + ': ' + alt + ' -> ' + profil;
}

// Rechner herunterfahren, mit Vorlauf, damit sich der Abbruch noch stoppen lässt (shutdown /a).
export function ausschalten(sekunden = 120, grund = 'Nachtlauf beendet') {
  try {
    execFileSync('shutdown', ['/s', '/t', String(sekunden), '/c', grund], { encoding: 'utf8', timeout: 30000 });
    return 'Herunterfahren in ' + sekunden + ' Sekunden angekündigt (abbrechbar mit: shutdown /a)';
  } catch (e) {
    return 'Herunterfahren nicht möglich: ' + String(e.message || e).slice(0, 200);
  }
}

// Uebrig gebliebene Ablaufprozesse des Projekts beenden: goose run --recipe <projekt>\plan\rezepte\*
// und alles, was noch in einem Arbeitsordner (<ordner>.wt\...) laeuft.
export function resteBeenden(ordner) {
  const o = String(ordner).replace(/'/g, "''");
  const befehl =
    "$me=" + process.pid + "; $o='" + o + "'; " +
    "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $me -and $_.CommandLine -and ( " +
    "($_.Name -eq 'goose.exe' -and $_.CommandLine -match 'run' -and ($_.CommandLine -like ('*' + $o + '*') -or $_.CommandLine -match '\\.wt\\\\')) -or " +
    "($_.Name -in @('node.exe','python.exe','pythonw.exe') -and $_.CommandLine -match '\\.wt\\\\') " +
    ") } | ForEach-Object { $k=$_.Name + ' (' + $_.ProcessId + ')'; Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $k }";
  try {
    const aus = String(execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', befehl], { encoding: 'utf8', timeout: 120000 })).trim();
    return aus ? 'beendet: ' + aus.split(/\r?\n/).join(', ') : 'keine Reste gefunden';
  } catch (e) {
    return 'Reste nicht beendet: ' + String(e.message || e).slice(0, 200);
  }
}

// Den Modellserver (Docker-Container litellm) anhalten, damit keine offenen Aufrufe zurueckbleiben.
export function litellmStoppen() {
  try {
    const aus = String(execFileSync('docker', ['stop', 'litellm'], { encoding: 'utf8', timeout: 180000 })).trim();
    return 'LiteLLM gestoppt (' + aus + ')';
  } catch (e) {
    return 'LiteLLM nicht gestoppt: ' + String(e.message || e).slice(0, 200);
  }
}

// Die beiden Node-Server der Weboberflaeche beenden (laufende App 4777, Aenderungsserver 4791).
export function appBeenden() {
  const befehl =
    "$me=" + process.pid + "; " +
    "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $me -and $_.Name -eq 'node.exe' -and $_.CommandLine -and (" +
    "$_.CommandLine -match 'server[\\\\/]main\\.ts' -or $_.CommandLine -match 'start-app\\.mjs' -or $_.CommandLine -match 'vite') " +
    "} | ForEach-Object { $k='node (' + $_.ProcessId + ')'; Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $k }";
  try {
    const aus = String(execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', befehl], { encoding: 'utf8', timeout: 120000 })).trim();
    return aus ? 'beendet: ' + aus.split(/\r?\n/).join(', ') : 'keine Server gefunden';
  } catch (e) {
    return 'Server nicht beendet: ' + String(e.message || e).slice(0, 200);
  }
}

// Alles in der richtigen Reihenfolge: Lauf anhalten, aufraeumen, Reste, LiteLLM, Weboberflaeche.
export async function allesBeenden({ basis, tk, pid, ordner }) {
  const schritte = [];
  try {
    await sofortAnhalten(basis, tk, pid);
    schritte.push('Lauf angehalten (stopnow)');
  } catch (e) {
    schritte.push('Lauf nicht angehalten: ' + String(e.message || e).slice(0, 160));
  }
  await schlafe(8000);
  schritte.push('Arbeitsordner: ' + aufraeumen(ordner));
  schritte.push('Ablaufprozesse: ' + resteBeenden(ordner));
  await schlafe(2000);
  schritte.push(litellmStoppen());
  schritte.push('Weboberflaeche: ' + appBeenden());
  await schlafe(2000);
  return schritte;
}

// Der Lauf wartet auf eine Antwort. Im Nachtbetrieb antwortet der Waechter selbst:
// offene Rueckfragekarte mit der empfohlenen Option beantworten, sonst eine Anweisung in den Lauf schreiben.
export async function rueckfrageLoesen(basis, tk, pid) {
  const v = await sende(basis, tk, '/api/projects/' + pid + '/verlauf', {});
  const chatId = v && v.chatId;
  if (!chatId) throw new Error('kein Arbeitsverlauf gefunden');
  const s = await hole(basis, tk, '/api/chats/' + chatId);
  const rf = (s && s.live && s.live.rueckfrage) || null;
  if (rf && Array.isArray(rf.fragen) && rf.fragen.length) {
    const antworten = rf.fragen.map((f) => {
      const opts = f.optionen || [];
      const opt = opts.find((o) => o.empfohlen) || opts[0];
      return { id: f.id, text: opt ? String(opt.text) : 'Entscheide selbst im Sinne des Vorhabens.' };
    });
    await sende(basis, tk, '/api/chats/' + chatId, { action: 'rueckfrage', id: rf.id, antworten });
    return 'Rueckfrage beantwortet (empfohlene Option): ' + antworten.map((a) => a.text).join(' / ').slice(0, 200);
  }
  const text = 'Ich schlafe und kann nicht antworten. Entscheide selbst: triff die einfachere und sicherere Annahme, halte sie kurz im Plan fest und arbeite weiter. Stelle keine weiteren Rueckfragen. Wenn etwas bemaengelt wurde, plane die Nachbesserung und fuehre sie aus.';
  await sende(basis, tk, '/api/chats/' + chatId + '/prompt', { text });
  return 'Anweisung in den Lauf geschrieben: selbst entscheiden, Annahme im Plan festhalten, weiterarbeiten';
}

// Schlüssel prüfen: antwortet LiteLLM, und kommen die drei Ablaufrollen durch?
export async function schluesselPruefen(basis, envDatei) {
  let key = process.env.LITELLM_MASTER_KEY || '';
  if (!key && envDatei && fs.existsSync(envDatei)) {
    const m = fs.readFileSync(envDatei, 'utf8').match(/^\s*LITELLM_MASTER_KEY\s*=\s*(\S+)/m);
    if (m) key = m[1].trim();
  }
  if (!key) return { geprueft: false, grund: 'kein Master-Key gefunden' };
  const rollen = ['rolle-planer', 'rolle-umsetzer', 'rolle-pruefer'];
  let modelsOk = false;
  let modelsFehler = '';
  try {
    const a = await fetch(basis + '/v1/models', { headers: { Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(30000) });
    modelsOk = a.ok;
    if (!a.ok) modelsFehler = a.status + ' ' + (await a.text()).slice(0, 120);
  } catch (e) {
    modelsFehler = 'nicht erreichbar: ' + String(e.message || e).slice(0, 120);
  }
  const einzeln = [];
  for (const rolle of rollen) {
    try {
      const a = await fetch(basis + '/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify({ model: rolle, messages: [{ role: 'user', content: 'Antworte mit OK.' }], max_tokens: 40 }),
        signal: AbortSignal.timeout(120000),
      });
      einzeln.push({ rolle, code: a.status });
    } catch (e) {
      einzeln.push({ rolle, code: 0, fehler: String(e.message || e).slice(0, 80) });
    }
  }
  const zugang = einzeln.filter((x) => x.code === 200).length;
  const gesperrt = einzeln.filter((x) => x.code === 401 || x.code === 403 || x.code === 402).length;
  return {
    geprueft: true,
    modelsOk,
    modelsFehler,
    einzeln,
    zugang,
    tot: !modelsOk && gesperrt === rollen.length,
  };
}
