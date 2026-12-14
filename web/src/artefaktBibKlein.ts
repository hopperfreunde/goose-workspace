// Die Rechnerei der Artefakt-Bibliothek ohne Netz und ohne Fenster: Fingerabdruck, Gruppierung, Zeitangabe.
// Sie liegt getrennt, damit die Prüfdatei sie ohne Browser laden kann.

export type BibZeile = {
  id: string; chat_id: string; project_id: string | null; key: string; titel: string;
  faellung: number; art: string; ts: number; stern: number; hash: string;
  groesse?: number; chat_titel?: string; code?: string;
};

// Kurzer Fingerabdruck im Browser: erspart es, denselben Quelltext bei jedem Anzeigen erneut zu schicken.
export function kurz(code: string): string {
  let h = 0;
  for (let i = 0; i < code.length; i++) h = (h * 31 + code.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + '-' + code.length;
}

export type Gruppe = { chat_id: string; key: string; titel: string; art: string; chat_titel: string; ts: number; stern: number; zeilen: BibZeile[] };

// Fassungen desselben Titels aus demselben Chat werden zu einem Eintrag zusammengefasst.
export function gruppiere(zeilen: BibZeile[]): Gruppe[] {
  const m = new Map<string, Gruppe>();
  for (const z of zeilen) {
    const k = z.chat_id + '|' + z.key;
    const g = m.get(k);
    if (!g) m.set(k, { chat_id: z.chat_id, key: z.key, titel: z.titel, art: z.art, chat_titel: z.chat_titel || 'Chat', ts: z.ts, stern: z.stern, zeilen: [z] });
    else { g.zeilen.push(z); g.ts = Math.max(g.ts, z.ts); g.stern = Math.max(g.stern, z.stern); }
  }
  return [...m.values()].map((g) => ({ ...g, zeilen: g.zeilen.slice().sort((a, b) => a.faellung - b.faellung) }))
    .sort((a, b) => b.stern - a.stern || b.ts - a.ts);
}

// „vor 3 Minuten" statt eines Zeitstempels: das liest sich in einer Liste leichter.
export function wann(ts: number, jetzt = Date.now()): string {
  const s = Math.max(0, Math.round((jetzt - Number(ts || 0)) / 1000));
  if (s < 60) return 'gerade eben';
  if (s < 3600) return 'vor ' + Math.round(s / 60) + ' Min.';
  if (s < 86400) return 'vor ' + Math.round(s / 3600) + ' Std.';
  const t = new Date(Number(ts || 0));
  return t.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ' + t.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}
