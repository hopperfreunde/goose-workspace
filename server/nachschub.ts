// Direkt senden: eine Nachricht aus der Warteschlange ohne Umweg in den Agenten bringen.
// Zusage: nach spaetestens 30 Sekunden liegt sie im laufenden Durchgang oder startet selbst einen.
// Ein laufender Werkzeugaufruf wird dabei nie abgebrochen. Goose nimmt die Nachricht in seine eigene
// Warteschlange auf und der Agent liest sie beim naechsten Schritt; laenger dauert es nur, solange ein
// Werkzeug (etwa ein Bau oder ein Unteragent) laeuft, und genau dieses Werkzeug soll nicht abgerissen werden.
export const FRIST_MS = 30_000;
const TAKT_MS = 700;

export type Anschluss = {
  L: (id: string) => any;
  goose: { steer: (sessionId: string, runId: string, text: string) => Promise<any> };
  runPrompt: (c: any, text: string) => Promise<any>;
  log: (text: string) => void;
};

// weg: durchgang = die Nachricht startet einen neuen Durchgang
//      eingefuegt = sie liegt im laufenden Durchgang und wird beim naechsten Schritt gelesen
//      spaeter = Goose nimmt gerade nichts an; die Nachricht bleibt in der Warteschlange
export type Ergebnis = { weg: 'durchgang' | 'eingefuegt' | 'spaeter'; ms: number; messageId?: string; meldung: string };

// Ein Fehler, der nur heisst «der Lauf ist noch nicht so weit», ist einen neuen Versuch wert.
// Alles andere (etwa eine falsche Laufkennung) wird sofort gemeldet, statt 30 Sekunden zu warten.
const voruebergehend = (text: string) => /no active run|expected active run|startet gerade|not ready|try again/i.test(text);

const warte = (ms: number) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

export async function senden(a: Anschluss, c: any, text: string): Promise<Ergebnis> {
  const start = Date.now();
  const l = a.L(c.id);
  const rest = () => FRIST_MS - (Date.now() - start);
  let letzterGrund = '';

  for (;;) {
    // Kein Durchgang offen: die Nachricht loest selbst einen aus. Das dauert nur Sekunden.
    if (!l.prompting) {
      void a.runPrompt(c, text);
      return { weg: 'durchgang', ms: Date.now() - start, meldung: 'Sofort gesendet, der Agent beginnt mit deiner Nachricht' };
    }
    if (l.runId && c.session_id) {
      try {
        const r = await a.goose.steer(c.session_id, l.runId, text);
        const kennung = String(r?.messageId || r?.message_id || '') || undefined;
        return { weg: 'eingefuegt', ms: Date.now() - start, messageId: kennung, meldung: 'In den laufenden Durchgang eingefügt, der Agent liest sie beim nächsten Schritt' };
      } catch (e: any) {
        const grund = String(e?.message || e || '');
        if (!voruebergehend(grund)) { letzterGrund = grund; break; }
        letzterGrund = grund;
      }
    }
    if (rest() <= 0) break;
    await warte(Math.min(TAKT_MS, rest()));
  }

  if (letzterGrund) a.log('Direkt senden nicht möglich: ' + letzterGrund);
  return {
    weg: 'spaeter', ms: Date.now() - start,
    meldung: 'Der Durchgang nimmt gerade keine Nachricht an. Sie bleibt in der Warteschlange und geht beim nächsten Schritt raus',
  };
}
