// Probelauf: nur auflisten, nichts beenden.
import { execFileSync } from 'node:child_process';

const ordner = process.env.PROTOKOLL_ORDNER || ((process.env.HOME || process.env.USERPROFILE || '.') + '/goose-projekte/agenten-strukturverbesserung');
const o = ordner.replace(/'/g, "''");

function liste(name, befehl) {
  try {
    const aus = String(execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', befehl], { encoding: 'utf8', timeout: 60000 })).trim();
    console.log(name + ': ' + (aus || '(nichts)').split(/\r?\n/).join(' | '));
  } catch (e) {
    console.log(name + ': Fehler ' + String(e.message || e).slice(0, 200));
  }
}

liste('Ablaufprozesse', "$me=" + process.pid + "; $o='" + o + "'; Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $me -and $_.CommandLine -and ( ($_.Name -eq 'goose.exe' -and $_.CommandLine -match 'run' -and $_.CommandLine -like ('*' + $o + '*')) -or ($_.Name -in @('node.exe','python.exe','pythonw.exe') -and $_.CommandLine -match '\\.wt\\\\') ) } | ForEach-Object { $_.Name + ' (' + $_.ProcessId + ')' }");

liste('Weboberflaeche', "$me=" + process.pid + "; Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $me -and $_.Name -eq 'node.exe' -and $_.CommandLine -and ($_.CommandLine -match 'server[\\\\/]main\\.ts' -or $_.CommandLine -match 'start-app\\.mjs' -or $_.CommandLine -match 'vite') } | ForEach-Object { $_.Name + ' (' + $_.ProcessId + '): ' + $_.CommandLine.Substring(0,[Math]::Min(90,$_.CommandLine.Length)) }");

try {
  const r = String(execFileSync('docker', ['ps', '--filter', 'name=litellm', '--format', '{{.Names}} {{.Status}}'], { encoding: 'utf8', timeout: 60000 })).trim();
  console.log('LiteLLM: ' + (r || '(nicht gefunden)'));
} catch (e) {
  console.log('LiteLLM: Fehler ' + String(e.message || e).slice(0, 200));
}
