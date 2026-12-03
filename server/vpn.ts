// TU Darmstadt VPN: Die App reicht Passwort und Einmalcode an den vorhandenen Helfer weiter.
// Der Helfer liegt unter /usr/local/sbin/vpn-seite-helfer und darf ohne Passwort nur fuer
// «verbinden» und «trennen» aufgerufen werden (sudoers). Zugangsdaten gehen ausschliesslich
// ueber die Standardeingabe und werden weder gespeichert noch protokolliert.
import fs from 'node:fs';
import { spawn } from 'node:child_process';

const HELFER = process.env.VPN_HELFER || '/usr/local/sbin/vpn-seite-helfer';
const SCHNITTSTELLE = '/sys/class/net/tun0';
const NAME = /^[A-Za-z0-9._@][A-Za-z0-9._@-]{0,63}$/;
const CODE = /^[0-9]{6,8}$/;

// Drei Fehlversuche in zehn Minuten sperren den Knopf, damit das TU Konto offen bleibt.
const fehler: number[] = [];
let gesperrtBis = 0;
let laeuft = false;

export type Stand = { verbunden: boolean; helfer: boolean; beschriftung: string; hinweis: string };

export function stand(): Stand {
  const verbunden = fs.existsSync(SCHNITTSTELLE);
  const helfer = fs.existsSync(HELFER);
  return {
    verbunden,
    helfer,
    beschriftung: verbunden ? 'Verbunden' : 'Getrennt',
    hinweis: helfer
      ? verbunden ? 'Der Datenverkehr zu den Diensten der TU laeuft ueber den Tunnel.' : 'Noch nicht verbunden. Passwort und Einmalcode aus der Authenticator App eingeben.'
      : 'Der VPN Helfer ist auf diesem Rechner nicht installiert. Ohne ihn kann die App den Tunnel nicht aufbauen.',
  };
}

function aufruf(aktion: 'verbinden' | 'trennen', eingabe = ''): Promise<{ ok: boolean; meldung: string }> {
  return new Promise((fertig) => {
    let p: ReturnType<typeof spawn>;
    try {
      p = spawn('sudo', ['-n', HELFER, aktion], { stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e: any) {
      fertig({ ok: false, meldung: 'Der Helfer liess sich nicht starten: ' + e.message });
      return;
    }
    let aus = '';
    let zeit: ReturnType<typeof setTimeout>;
    const ende = (ok: boolean, meldung: string) => {
      clearTimeout(zeit);
      try { p.kill('SIGKILL'); } catch { /* schon beendet */ }
      fertig({ ok, meldung });
    };
    zeit = setTimeout(() => ende(false, 'Zeitueberschreitung: Der Anmeldeserver hat nicht geantwortet.'), 90_000);
    p.stdout?.on('data', (d) => { aus += String(d); });
    p.stderr?.on('data', (d) => { aus += String(d); });
    p.on('error', (e: any) => ende(false, 'Der Helfer liess sich nicht starten: ' + e.message));
    p.on('close', (code) => {
      const text = aus.trim();
      if (code === 0) return ende(true, aktion === 'trennen' ? 'Getrennt.' : 'Verbunden.');
      // Der Helfer gibt bei Fehlschlag nur wenige Zeilen der Anmeldung aus, nie das Passwort.
      const zeilen = text.split(/\r?\n/).filter(Boolean).slice(-4).join(' ').slice(0, 300);
      if (/Ein Passwort ist notwendig|sudo:/i.test(text)) return ende(false, 'Die App darf den VPN Helfer auf diesem Rechner nicht aufrufen. Bitte den Helfer in der sudoers Datei freigeben.');
      ende(false, zeilen || 'Die Anmeldung ist fehlgeschlagen.');
    });
    try { p.stdin?.end(eingabe); } catch { /* Helfer hoert schon nicht mehr zu */ }
  });
}

export async function verbinden(roh: { user?: unknown; passwort?: unknown; code?: unknown }): Promise<{ ok: boolean; meldung: string }> {
  const jetzt = Date.now();
  if (jetzt < gesperrtBis) {
    const min = Math.max(1, Math.ceil((gesperrtBis - jetzt) / 60_000));
    return { ok: false, meldung: 'Nach drei Fehlversuchen ist die Anmeldung fuer ' + min + ' Minuten gesperrt.' };
  }
  if (laeuft) return { ok: false, meldung: 'Es laeuft bereits ein Anmeldeversuch.' };
  const user = String(roh.user ?? '').trim();
  const passwort = String(roh.passwort ?? '');
  const code = String(roh.code ?? '').replace(/\s+/g, '');
  if (!NAME.test(user)) return { ok: false, meldung: 'Die TU Kennung sieht nicht richtig aus.' };
  if (!passwort) return { ok: false, meldung: 'Das Passwort fehlt.' };
  if (!CODE.test(code)) return { ok: false, meldung: 'Der Einmalcode hat sechs bis acht Ziffern.' };
  if (/[\r\n\0]/.test(passwort) || /[\r\n\0]/.test(user) || /[\r\n\0]/.test(code)) return { ok: false, meldung: 'Ungueltige Eingabe.' };
  if (fs.existsSync(SCHNITTSTELLE)) return { ok: true, meldung: 'Die Verbindung steht bereits.' };
  if (!fs.existsSync(HELFER)) return { ok: false, meldung: 'Der VPN Helfer ist auf diesem Rechner nicht installiert.' };
  laeuft = true;
  try {
    const r = await aufruf('verbinden', user + '\n' + passwort + '\n' + code + '\n');
    if (r.ok) { fehler.length = 0; return r; }
    fehler.push(jetzt);
    const frisch = fehler.filter((t) => jetzt - t < 600_000);
    fehler.length = 0; fehler.push(...frisch);
    if (fehler.length >= 3) { gesperrtBis = jetzt + 600_000; fehler.length = 0; return { ok: false, meldung: r.meldung + ' Nach drei Fehlversuchen ist die Anmeldung fuer zehn Minuten gesperrt.' }; }
    return r;
  } finally {
    laeuft = false;
  }
}

export async function trennen(): Promise<{ ok: boolean; meldung: string }> {
  if (laeuft) return { ok: false, meldung: 'Es laeuft gerade ein Anmeldeversuch.' };
  laeuft = true;
  try { return await aufruf('trennen'); } finally { laeuft = false; }
}
