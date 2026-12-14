// Artefakte: Schreibt der Chat einen Block ```artefakt titel="…" … ```, wird daraus eine lebendige Vorschau.
// Hier steht das Lesen der Blöcke und das Sammeln der Fassungen; die Anzeige macht ArtefaktPanel.tsx,
// den Seitenaufbau (React, Schriften, Werkzeugkasten) artefaktSeite.ts.
export type Fassung = { nr: number; code: string; ts: number; nachricht: number; id?: string };
export type Artefakt = { key: string; titel: string; art: string; fassungen: Fassung[] };
// Ein Stück des Chats, wie es buildTranscript liefert: 'user' trennt die Antworten, 'agent' trägt den Text.
export type ChatStueck = { kind?: string; text?: string; ts?: number };

import { istJsx } from './artefaktSeite.ts';

// Der Seitenaufbau bleibt an einer Stelle; wer ihn hier sucht, findet ihn über diese Zeile.
export { baueSeite, baueAusgabeseite, ohneImporte, istJsx } from './artefaktSeite.ts';

const BLOCK = /```artefakt([^\n]*)\n([\s\S]*?)```/g;
// Schlüssel aus dem Titel: derselbe Titel ergibt immer denselben Schlüssel, damit aus einer neuen Antwort eine Fassung wird.
export function schluessel(titel: string): string {
  return String(titel).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// Angaben im Kopf des Blocks: titel="Kasse", art="react". Anführungszeichen sind freiwillig.
export function attribut(kopf: string, name: string): string {
  const m = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s]+))', 'i').exec(kopf);
  if (!m) return '';
  return String(m[1] ?? m[2] ?? m[3] ?? '').trim();
}

// Alle Artefakte eines Chats, in der Reihenfolge des ersten Auftretens, je Titel mit allen Fassungen.
export function sammle(stuecke: ChatStueck[]): Artefakt[] {
  const nachTitel = new Map<string, Artefakt>();
  let nachricht = 0;
  stuecke.forEach((st, i) => {
    if (st.kind === 'user') { nachricht++; return; }
    const text = String(st.text || '');
    if (!text.includes('```artefakt')) return;
    BLOCK.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = BLOCK.exec(text))) {
      const kopf = m[1] || '';
      const code = (m[2] || '').replace(/\s+$/, '');
      if (!code.trim()) continue;
      const titel = attribut(kopf, 'titel') || 'Artefakt ' + (nachTitel.size + 1);
      const key = schluessel(titel) || 'artefakt-' + i;
      const da = nachTitel.get(key) || ({ key, titel, art: '', fassungen: [] } as Artefakt);
      da.art = (attribut(kopf, 'art') || (istJsx(code) ? 'react' : 'html')).toLowerCase();
      da.fassungen.push({ nr: da.fassungen.length + 1, code, ts: Number(st.ts) || 0, nachricht });
      nachTitel.set(key, da);
    }
  });
  return [...nachTitel.values()];
}

// Text für die Vorhabenliste, wenn der Nutzer das Artefakt als Vorhaben übernimmt.
export function vorhabenText(a: Artefakt, f: Fassung): string {
  return [
    '## Ziel', '',
    'Das Artefakt «' + a.titel + '» (' + (a.art === 'react' ? 'React' : 'HTML') + ', Fassung v' + f.nr + ') aus der Vorschau in die Anwendung übernehmen.',
    'Es ist bisher nur eine Vorschau im Chat und noch nicht an das Backend angeschlossen.', '',
    '## Gewünschtes Verhalten', '',
    'Die Oberfläche verhält sich wie in der Vorschau, arbeitet aber mit den echten Daten des Projekts statt mit Beispieldaten.',
    'Das Aussehen der Vorschau bleibt erhalten.', '',
    '## Abnahmekriterien', '',
    '- Die Ansicht ist an die Stelle im Programm eingebaut, an die sie gehört.',
    '- Sie zeigt die echten Daten des Projekts, nicht die Beispieldaten der Vorschau.',
    '- Speichern und Laden funktionieren, Fehler werden verständlich angezeigt.',
    '- Ein Neuladen der Seite behält den Stand.', '',
    '## Offen', '',
    'Wo im Programm die Ansicht eingebaut wird und welche Felder das Backend liefert.', '',
    '## Herkunft', '',
    'Übernommen aus der Artefakt-Vorschau im Chat, Fassung v' + f.nr + '. Der Quelltext der Vorschau steht darunter und ist der Ausgangspunkt für die Umsetzung.', '',
    '## Quelltext der Vorschau', '',
    '```' + (a.art === 'react' ? 'jsx' : 'html'), f.code.slice(0, 20000), '```',
  ].join('\n');
}
