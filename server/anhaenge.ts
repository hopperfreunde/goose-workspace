// Anhaenge einer Nachricht in ACP Bloecke umsetzen: Bilder als image, Textdateien als eingebetteter Text.
import { httpError } from './httpFehler.ts';

// AnhÃ¤nge einer Nachricht prÃ¼fen und in ACP BlÃ¶cke umsetzen: Bilder als image, Textdateien als eingebetteter Text
export const BILD_TYPEN = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
export const TEXT_ENDUNGEN = /\.(txt|md|json|csv|tsv|log|ts|tsx|js|jsx|mjs|cjs|py|html|css|yml|yaml|toml|xml|sql|sh|bat|ps1|ini|cfg|env|rs|go|java|c|h|cpp|cs|rb|php)$/i;
export function anhaengeZuBloecken(raw: unknown): { blocks: any[]; label: string } | null {
  if (!Array.isArray(raw) || !raw.length) return null;
  if (raw.length > 6) throw httpError(400, 'HÃ¶chstens 6 AnhÃ¤nge je Nachricht');
  const blocks: any[] = []; const namen: string[] = []; let gesamt = 0;
  for (const a of raw) {
    const name = String(a?.name || 'Anhang').replace(/[\r\n`]/g, ' ').slice(0, 120); const mime = String(a?.mime || '').toLowerCase(); const data = String(a?.data || '');
    if (!/^[A-Za-z0-9+/=]+$/.test(data)) throw httpError(400, 'Anhang Â«' + name + 'Â» ist beschÃ¤digt');
    const bytes = Math.floor(data.length * 3 / 4); gesamt += bytes;
    if (bytes > 10_000_000 || gesamt > 20_000_000) throw httpError(413, 'Die AnhÃ¤nge sind zu groÃŸ (je Datei 10 MB, zusammen 20 MB)');
    if (BILD_TYPEN.has(mime)) blocks.push({ type: 'image', mimeType: mime, data }); // Bilder erscheinen als Vorschau, nicht im Beschriftungstext
    else if (mime.startsWith('text/') || mime === 'application/json' || TEXT_ENDUNGEN.test(name)) {
      if (bytes > 300_000) throw httpError(413, 'Die Textdatei Â«' + name + 'Â» ist grÃ¶ÃŸer als 300 KB');
      blocks.push({ type: 'text', text: 'Anhang Â«' + name + 'Â»:\n```\n' + Buffer.from(data, 'base64').toString('utf8').replace(/```/g, 'Â´Â´Â´') + '\n```' }); namen.push(name);
    } else throw httpError(415, 'Â«' + name + 'Â» ist weder ein Bild (PNG, JPEG, GIF, WebP) noch eine Textdatei. Andere Dateitypen gehen noch nicht.');
  }
  return { blocks, label: namen.length ? 'ðŸ“Ž ' + namen.join(', ') : '' };
}

// Anhänge für den Einschätzer: er liest nur Text, und eine riesige Datei soll ihm nicht den Platz
// wegnehmen. Bilder werden abgelehnt, Text wird je Datei und in der Summe gekürzt.
export const ANHANG_JE_DATEI = 20_000;
export const ANHANG_GESAMT = 40_000;
export function anhaengeZuText(raw: unknown): string {
  const r = anhaengeZuBloecken(raw); if (!r) return '';
  const teile: string[] = [];
  for (const b of r.blocks) {
    if (b.type !== 'text') throw httpError(415, 'Der Einschätzer liest nur Text. Ein Bild beschreibst du besser mit einem Satz.');
    const t = String(b.text);
    teile.push(t.length > ANHANG_JE_DATEI ? t.slice(0, ANHANG_JE_DATEI) + '\n… (Datei gekürzt, sie ist länger)' : t);
  }
  let out = teile.join('\n\n');
  if (!out) return '';
  if (out.length > ANHANG_GESAMT) out = out.slice(0, ANHANG_GESAMT) + '\n… (weitere Anhänge gekürzt)';
  return '--- Angehängte Dateien ---\n' + out;
}
