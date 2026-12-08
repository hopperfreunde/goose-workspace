// Prueft das Nachschieben in einen laufenden Durchgang (server/nachschub.ts), ohne Goose und ohne Server:
// Kommt der Vorspann mit, der den Agenten an sein laufendes Vorhaben erinnert, und bleibt der reine
// Nutzertext fuer den Verlauf erhalten? Goose selbst ist durch Attrappen ersetzt.
import assert from 'node:assert/strict';
import { senden, unterbrechen, vorspann, ohneVorspann } from '../server/nachschub.ts';

const c = { id: 'chat1', session_id: 'sitzung1' };

// Attrappe: laufender Durchgang mit einer festen Laufkennung. Was ankommt, wird mitgeschrieben.
function bauen({ prompting = true, runId = 'lauf1', steerFehler = null } = {}) {
  const gesteuert = [];
  const gestartet = [];
  const l = { prompting, runId };
  const a = {
    L: () => l,
    goose: {
      steer: async (sid, rid, text) => {
        if (steerFehler) throw new Error(steerFehler);
        gesteuert.push({ sid, rid, text });
        return { messageId: 'm1' };
      },
    },
    cancel: () => { l.prompting = false; },
    runPrompt: async (_c, text) => { gestartet.push(text); },
    log: () => {},
  };
  return { a, l, gesteuert, gestartet };
}

// 1. Der Vorspann verlangt Stand, Pruefung und eine bewusste Entscheidung.
const v = vorspann();
for (const teil of ['Vergiss nicht, woran du gerade arbeitest', '(a)', '(b)', '(c)', '(d)',
  'Beende deinen Durchgang nicht', 'was du entschieden hast']) {
  assert.ok(v.includes(teil), 'Vorspann nennt nicht: ' + teil);
}
// Der unterbrochene Fall sagt zusaetzlich, dass der Schritt abgebrochen wurde.
assert.ok(vorspann(true).includes('abgebrochen'));
assert.ok(!vorspann(false).includes('abgebrochen'));

// 2. Freundlicher Weg: der Text geht mit Vorspann in den laufenden Durchgang, der Vorspann steht vorn.
{
  const { a, gesteuert } = bauen();
  const erg = await senden(a, c, 'Bitte zuerst die Tests.');
  assert.equal(erg.weg, 'eingefuegt');
  assert.equal(gesteuert.length, 1);
  assert.equal(gesteuert[0].rid, 'lauf1');
  assert.ok(gesteuert[0].text.startsWith(v), 'Vorspann steht nicht vorn');
  assert.ok(gesteuert[0].text.endsWith('Bitte zuerst die Tests.'), 'Nutzertext fehlt');
}

// 3. Harter Weg: Durchgang wird angehalten, die Nachricht danach mit Unterbrechungs-Hinweis gestartet.
{
  const { a, gestartet } = bauen();
  const erg = await unterbrechen(a, c, 'Sofort stoppen.');
  assert.equal(erg.weg, 'unterbrochen');
  assert.equal(gestartet.length, 1);
  assert.ok(gestartet[0].startsWith(vorspann(true)));
  assert.ok(gestartet[0].endsWith('Sofort stoppen.'));
}

// 4. Nichts laeuft: dann ist der Text unveraendert, ohne Vorspann. Es gibt kein Vorhaben zu vergessen.
{
  const { a, gestartet, gesteuert } = bauen({ prompting: false });
  const erg = await senden(a, c, 'Neue Aufgabe.');
  assert.equal(erg.weg, 'durchgang');
  assert.equal(gesteuert.length, 0);
  assert.deepEqual(gestartet, ['Neue Aufgabe.']);
}

// 5. Ein echter Fehler (keine Laufkennung) wird nicht verschluckt und nicht 30 Sekunden lang wiederholt.
{
  const { a } = bauen({ steerFehler: 'unknown run id' });
  const t0 = Date.now();
  const erg = await senden(a, c, 'Hallo');
  assert.equal(erg.weg, 'spaeter');
  assert.ok(Date.now() - t0 < 2000, 'haette sofort abbrechen sollen');
}

// 6. Der Vorspann laesst sich wieder abschneiden: im Verlauf steht nur der Nutzertext.
assert.equal(ohneVorspann(vorspann() + 'Bitte die Tests zuerst.'), 'Bitte die Tests zuerst.');
assert.equal(ohneVorspann(vorspann(true) + 'Sofort stoppen.'), 'Sofort stoppen.');
assert.equal(ohneVorspann('Ganz normale Nachricht.'), 'Ganz normale Nachricht.');
assert.equal(ohneVorspann(''), '');

console.log('Nachschub: alle Pruefungen bestanden');
