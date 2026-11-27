// Dateien an den Einschätzer: nur Text, damit er sie wirklich lesen kann. Die Datei bleibt als Base64
// im Speicher der Seite, bis der Text abgeschickt wird; so ist das Anhängen sofort sichtbar und
// das Senden selbst bleibt schnell. Regeln und Grenzen hier, damit die Oberfläche nichts doppelt prüft.
export type DateiAnhang = { name: string; mime: string; data: string; kb: number };

export const MAX_DATEIEN = 4;
export const MAX_BYTES = 300_000; // zusammen, roh; Base64 bleibt damit deutlich unter der Grenze des Servers
const ENDUNGEN = /\.(txt|md|json|csv|tsv|log|ts|tsx|js|jsx|mjs|cjs|py|html|css|yml|yaml|toml|xml|sql|sh|bat|ps1|ini|cfg|env|rs|go|java|c|h|cpp|cs|rb|php)$/i;
export const DATEI_ANNAHME = 'text/*,.md,.txt,.log,.json,.csv,.tsv,.ts,.tsx,.js,.jsx,.mjs,.cjs,.py,.yml,.yaml,.toml,.xml,.sql,.sh,.bat,.ps1,.ini,.cfg,.html,.css';

// Der Einschätzer ist ein Textmodell: Bilder und fremde Formate (PDF, Word) helfen ihm nicht.
export function istTextdatei(f: File) {
  const mime = (f.type || '').toLowerCase();
  return mime.startsWith('text/') || mime === 'application/json' || ENDUNGEN.test(f.name || '');
}

function lesen(f: File): Promise<DateiAnhang> {
  return new Promise((resolve, reject) => {
    const namen = f.name && f.name !== 'blob' ? f.name : 'Einfügung ' + new Date().toLocaleTimeString('de-DE') + '.txt';
    const rd = new FileReader();
    rd.onerror = () => reject(new Error('«' + namen + '» ließ sich nicht lesen'));
    rd.onload = () => {
      const data = String(rd.result).split(',')[1] || '';
      if (!data) return reject(new Error('«' + namen + '» ist leer'));
      resolve({ name: namen.slice(0, 120), mime: (f.type || '').toLowerCase() || 'text/plain', data, kb: Math.max(1, Math.round(f.size / 1024)) });
    };
    rd.readAsDataURL(f);
  });
}

// Neue Dateien aufnehmen und dabei die Grenzen prüfen. Fehler werden gesammelt zurückgegeben,
// damit die Oberfläche sie in einem Satz zeigen kann, statt je Datei eine Meldung zu öffnen.
export async function dateienHinzunehmen(files: File[], vorhanden: DateiAnhang[]): Promise<{ neu: DateiAnhang[]; fehler: string[] }> {
  const neu: DateiAnhang[] = []; const fehler: string[] = [];
  let gesamt = vorhanden.reduce((s, a) => s + a.kb * 1024, 0);
  for (const f of files) {
    if (vorhanden.length + neu.length >= MAX_DATEIEN) { fehler.push('Höchstens ' + MAX_DATEIEN + ' Dateien je Einschätzung.'); break; }
    if (!istTextdatei(f)) {
      const bild = /^image\//.test((f.type || '').toLowerCase()) || /\.(png|jpe?g|gif|webp|bmp|svg|heic)$/i.test(f.name || '');
      fehler.push(bild
        ? '«' + f.name + '» ist ein Bild. Der Einschätzer ist ein Textmodell und kann Bilder nicht ansehen. Lege das Bild in den Projektordner (z. B. vorlagen/ui.png) und schreibe den Pfad in die Beschreibung; das umsetzende Modell öffnet es dort.'
        : '«' + f.name + '» ist keine Textdatei. Der Einschätzer liest nur Text (Notizen, Logs, Messwerte, Code).');
      continue;
    }
    if (gesamt + f.size > MAX_BYTES) { fehler.push('«' + f.name + '» passt nicht mehr dazu. Zusammen höchstens 300 KB.'); continue; }
    try { const a = await lesen(f); neu.push(a); gesamt += f.size; }
    catch (e: any) { fehler.push(e.message || 'Die Datei ließ sich nicht lesen'); }
  }
  return { neu, fehler };
}

// Was an den Server geht: nur Name, Typ und Inhalt, ohne die Angaben für die Anzeige.
export const zumSenden = (a: DateiAnhang[]) => (a.length ? a.map((x) => ({ name: x.name, mime: x.mime, data: x.data })) : undefined);
