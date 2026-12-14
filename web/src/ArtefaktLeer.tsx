// Die leere Leinwand: sie ist immer da, auch wenn in diesem Chat noch nichts gebaut wurde. Damit niemand vor einer
// weißen Fläche sitzt, stehen hier ein kurzer Satz und drei fertige Aufträge bereit, die in die Eingabe wandern.
import React from 'react';
import { css } from './css';

const VORSCHLAEGE: { knopf: string; text: string }[] = [
  {
    knopf: 'Webseite',
    text: 'Baue mir eine Startseite für das Café „Kornblume“: Speisekarte, Öffnungszeiten, ein Knopf zum Reservieren, auf Deutsch und mit erfundenen Beispieldaten. '
      + 'Schreib sie als Artefakt (```artefakt titel="Café Kornblume") damit ich sie hier anklicken und ausprobieren kann.',
  },
  {
    knopf: 'Formular',
    text: 'Baue mir ein Anmeldeformular mit Prüfung der Eingaben: leere Felder und ein zu kurzes Passwort werden gemeldet, nach dem Absenden erscheint eine Bestätigung. '
      + 'Schreib es als Artefakt (```artefakt titel="Anmeldung") damit ich es hier ausprobieren kann.',
  },
  {
    knopf: 'Präsentation',
    text: 'Baue mir eine Präsentation mit fünf Folien zum Thema „Wie wir in Zukunft arbeiten“: ein Deckblatt, drei Folien mit Stichpunkten und eine Schlussfolie. '
      + 'Schreib sie als Artefakt (```artefakt titel="Zukunft der Arbeit" art="slides") mit einem JSON aus { "titel": "…", "folien": [ { "titel": "…", "untertitel": "…", "punkte": ["…"], "vorlage": "inhalt" } ] }; erlaubte Vorlagen sind titel, inhalt, zwei, zitat, bild und trenn.',
  },
  {
    knopf: 'Dashboard',
    text: 'Baue mir ein Dashboard mit drei Kennzahlen, einem Balkendiagramm und einem Umschalter zwischen Tag und Woche, mit erfundenen Beispieldaten. '
      + 'Schreib es als Artefakt (```artefakt titel="Dashboard") damit ich es hier anklicken kann.',
  },
];

export function ArtefaktLeer({ onVorschlag, onClose, onBibliothek, ohneChat, onBoard }: { onVorschlag: (t: string) => void; onClose?: () => void; onBibliothek?: () => void; ohneChat?: boolean; onBoard?: () => void }) {
  return (
    <div style={css('flex:1 1 0;min-height:0;overflow:auto;display:flex;flex-direction:column')}>
      <div style={css('display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--bd)')}>
        <div style={css('flex:1 1 0;min-width:0;font-size:13px;font-weight:600')}>Artefakte</div>
        {onBoard && <button onClick={onBoard} title="Ein leeres Whiteboard öffnen: Formen, Zettel, Pfeile, Bereiche"
          style={css('height:28px;padding:0 10px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px')}>Whiteboard</button>}
        {onBibliothek && <button onClick={onBibliothek} title="Alle Vorschauen aus allen Chats ansehen"
          style={css('height:28px;padding:0 10px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px')}>Bibliothek</button>}
        {onClose && <button onClick={onClose} aria-label="Leinwand schließen" title="Schließen" style={css('width:28px;height:28px;border:0;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer')}>×</button>}
      </div>
      <div style={css('flex:1 1 0;display:flex;align-items:center;justify-content:center;padding:20px')}>
        <div style={css('max-width:520px;display:flex;flex-direction:column;gap:16px')}>
          <div style={css('width:54px;height:54px;border-radius:14px;border:1px solid var(--bd);display:flex;align-items:center;justify-content:center;color:var(--mu)')}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" /><line x1="3" y1="9" x2="21" y2="9" /><line x1="9" y1="9" x2="9" y2="20" />
            </svg>
          </div>
          <div>
            <div style={css('font-size:15px;font-weight:600')}>{ohneChat ? 'Die Leinwand gehört zu einem Chat' : 'Hier entstehen die Vorschauen aus diesem Chat'}</div>
            <div style={css('margin-top:6px;font-size:13px;color:var(--mu)')}>
              {ohneChat
                ? 'Wähle links einen Chat, dann liegt seine Vorschau hier auf der Leinwand. Was schon gebaut wurde, findest du in der Bibliothek, auch aus anderen Chats.'
                : 'Diese Fläche ist immer da, auch wenn noch nichts gebaut ist. Bittet man im Chat um eine Oberfläche, eine Seite oder einen Prototyp, schreibt Goose einen Block mit dem Kennzeichen „artefakt“. Er erscheint dann hier als lebendige Seite, in der man klicken, tippen und blättern kann.'}
            </div>
          </div>
          {!ohneChat && <div style={css('display:flex;flex-direction:column;gap:8px')}>
            <div style={css('font-size:12px;font-weight:600')}>Oder gleich einen Vorschlag in die Eingabe legen</div>
            <div style={css('display:flex;flex-wrap:wrap;gap:6px')}>
              {VORSCHLAEGE.map((w) => (
                <button key={w.knopf} onClick={() => onVorschlag(w.text)} title="Setzt einen fertigen Auftrag in das Eingabefeld des Chats"
                  style={css('height:30px;padding:0 12px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:12.5px')}>
                  {w.knopf}
                </button>
              ))}
            </div>
            <div style={css('font-size:11.5px;color:var(--mu)')}>Der Vorschlag landet nur in der Eingabe. Abschicken entscheidest du.</div>
            {onBoard && (
              <div style={css('font-size:11.5px;color:var(--mu)')}>
                Zum Skizzieren gibt es ein eigenes <button onClick={onBoard} style={css('border:0;background:transparent;color:var(--acc);cursor:pointer;font-size:11.5px;padding:0;text-decoration:underline')}>Whiteboard</button>: Zettel, Formen, Pfeile, Bereiche. Von dort geht eine Skizze als Auftrag in den Chat.
              </div>
            )}
            {onBibliothek && (
              <div style={css('font-size:11.5px;color:var(--mu)')}>
                Schon gebaute Vorschauen aus anderen Chats liegen in der <button onClick={onBibliothek} style={css('border:0;background:transparent;color:var(--acc);cursor:pointer;font-size:11.5px;padding:0;text-decoration:underline')}>Bibliothek</button>.
              </div>
            )}
          </div>}
        </div>
      </div>
    </div>
  );
}
