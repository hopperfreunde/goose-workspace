// Verdrahtung hinter Schaltern (Meta-Harness, Aufgabe 8). Der Test beweist zweierlei: bei ausgeschaltetem Gate
// wird die Gate-Funktion gar nicht erst aufgerufen, und bei eingeschaltetem wirkt sie. Dazu Review Focus 5: eine
// Konfiguration ohne den Schlüssel `gates` lädt ohne Fehler, alle vier gelten als aus.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  leseGates,
  vorspannMitUmgebung,
  urteilMitReparatur,
  AbschlussKorrektur,
  Schleifenwache,
  werkzeugAusEreignis,
} from '../laeufer/gates/verdrahtung.ts';

const ereignis = (args: unknown, hash = 'h', fehler = true) => ({
  name: 'developer__shell',
  args,
  ergebnisHash: hash,
  fehler,
});

test('Review Focus 5: fehlender oder kaputter Schlüssel gates heißt alles aus', () => {
  for (const roh of [null, undefined, '', '{}', 'kein json', '[]', '"an"']) {
    assert.deepEqual(leseGates(roh as any), {
      schleifenbremse: false,
      jsonReparatur: false,
      abschluss: false,
      schnappschuss: false,
    });
  }
});

test('nur ein ausdrückliches true schaltet ein', () => {
  const g = leseGates('{"abschluss":true,"jsonReparatur":"ja","schnappschuss":1}');
  assert.equal(g.abschluss, true);
  assert.equal(g.jsonReparatur, false);
  assert.equal(g.schnappschuss, false);
  assert.equal(g.schleifenbremse, false);
});

test('Schnappschuss aus: der Vorspann bleibt unverändert, nichts wird erzeugt', async () => {
  let aufrufe = 0;
  const vorspann = 'Kontext und Schutz';
  const aus = await vorspannMitUmgebung(false, '/tmp/x', 'Ändere a.ts', vorspann, async () => {
    aufrufe++;
    return 'SNAPSHOT';
  });
  assert.equal(aus, vorspann);
  assert.equal(aufrufe, 0);
});

test('Schnappschuss an: der Abschnitt Umgebung steht vor dem Vorspann', async () => {
  const aus = await vorspannMitUmgebung(true, '/tmp/x', 'Ändere a.ts', 'Kontext', async (dir, auftrag) => {
    assert.equal(dir, '/tmp/x');
    assert.match(auftrag, /a\.ts/);
    return 'SNAPSHOT';
  });
  assert.match(aus, /^Umgebung\nSNAPSHOT/);
  assert.match(aus, /Kontext$/);
});

test('ein Fehler im Schnappschuss lässt den Vorspann heil', async () => {
  const aus = await vorspannMitUmgebung(true, '/tmp/x', 'a.ts', 'Kontext', async () => {
    throw new Error('kaputt');
  });
  assert.equal(aus, 'Kontext');
});

test('JSON-Reparatur aus: die kaputte Antwort führt zum Rückfall', () => {
  let repariert = 0;
  const r = urteilMitReparatur('{"urteil": "PASS",}', false, (t) => {
    try {
      return JSON.parse(t);
    } catch {
      return null;
    }
  }, () => {
    repariert++;
    return { ok: false, grund: 'nicht aufgerufen' };
  });
  assert.equal(r.urteil, null);
  assert.equal(r.repariert, false);
  assert.equal(repariert, 0, 'bei ausgeschaltetem Gate wird nicht repariert');
});

test('JSON-Reparatur an: eine Antwort mit Schlusskomma wird doch gelesen', () => {
  const r = urteilMitReparatur('```json\n{"urteil": "PASS",}\n```', true, (t) => {
    try {
      return JSON.parse(t);
    } catch {
      return null;
    }
  });
  assert.deepEqual(r.urteil, { urteil: 'PASS' });
  assert.equal(r.repariert, true);
});

test('JSON-Reparatur an, aber unreparierbar: kein Ergebnis, kein Absturz', () => {
  const r = urteilMitReparatur('{"urteil": "PA', true, (t) => {
    try {
      return JSON.parse(t);
    } catch {
      return null;
    }
  });
  assert.equal(r.urteil, null);
  assert.equal(r.repariert, false);
});

test('Abschlussgate aus: die Prüfung wird gar nicht erst gerufen', () => {
  let aufrufe = 0;
  const k = new AbschlussKorrektur();
  const aus = k.einmal(false, 'Ich habe a.ts geändert.', [], () => {
    aufrufe++;
    return { fehlend: ['a.ts'], korrektur: 'Bitte berichtigen' };
  });
  assert.equal(aus, null);
  assert.equal(aufrufe, 0);
});

test('Abschlussgate an: genau eine Korrektur, beim zweiten Mal keine', () => {
  const k = new AbschlussKorrektur();
  const erster = k.einmal(true, 'Ich habe a.ts geändert.', [], () => ({ fehlend: ['a.ts'], korrektur: 'Bitte a.ts ändern oder berichtigen' }));
  assert.match(erster || '', /berichtigen/);
  const zweiter = k.einmal(true, 'Ich habe a.ts geändert.', [], () => ({ fehlend: ['a.ts'], korrektur: 'nochmal' }));
  assert.equal(zweiter, null);
});

test('Abschlussgate an, aber Bericht stimmt: keine Korrektur und kein Verbrauch der einen Runde', () => {
  const k = new AbschlussKorrektur();
  assert.equal(k.einmal(true, 'Ich habe a.ts geändert.', ['a.ts']), null);
  assert.match(k.einmal(true, 'Ich habe b.ts geändert.', ['a.ts']) || '', /b\.ts/);
});

test('Schleifenbremse aus: fünf gleiche Fehlschläge ergeben keinen Befund', () => {
  const w = new Schleifenwache(false);
  const stub = zaehlendeBremse();
  const wache = new Schleifenwache(false, stub.bremse as any);
  let abbruch = false;
  for (let i = 0; i < 5; i++) { const r = wache.note(ereignis({ command: 'cat a.ts' })); abbruch = abbruch || r.abbruch; }
  assert.equal(w.note(ereignis({ command: 'cat a.ts' })).befund, null);
  assert.equal(abbruch, false);
  assert.equal(w.aktiv, false);
  assert.deepEqual(w.meldungen, []);
  assert.equal(stub.geprueft, 0, 'bei ausgeschaltetem Gate wird die Bremse nicht einmal gefragt');
});

test('Schleifenbremse an: fünf gleiche Fehlschläge beenden den Schritt', () => {
  const stub = zaehlendeBremse();
  const wache = new Schleifenwache(true, stub.bremse as any);
  let abbruch = false;
  for (let i = 0; i < 5; i++) abbruch = wache.note(ereignis({ command: 'cat a.ts' })).abbruch;
  assert.equal(abbruch, true);
  assert.equal(wache.meldungen.length, 2, 'Warnung und Abbruch werden festgehalten');
  assert.equal(stub.geprueft, 5);
});

// Zählt die Prüfungen mit und verhält sich wie die echte Bremse: Warnung beim dritten, Abbruch beim fünften gleichen Aufruf.
function zaehlendeBremse() {
  let n = 0;
  const stub = {
    geprueft: 0,
    bremse: {
      pruefe() {
        n++; stub.geprueft++;
        if (n === 3) return { stufe: 'warnung', art: 'gleiche_signatur', text: 'dritter Aufruf' };
        if (n === 5) return { stufe: 'abbruch', art: 'gleiche_signatur', text: 'fünfter Aufruf' };
        return null;
      },
      zuruecksetzen() { n = 0; },
    },
  };
  return stub;
}

test('Werkzeugereignis: laufende Aufrufe zählen nicht, abgeschlossene schon', () => {
  assert.equal(werkzeugAusEreignis({ sessionUpdate: 'tool_call_update', status: 'in_progress' }), null);
  assert.equal(werkzeugAusEreignis({ sessionUpdate: 'agent_message_chunk' }), null);
  const laufend = werkzeugAusEreignis({ sessionUpdate: 'tool_call', status: 'pending' });
  assert.equal(laufend, null);
  const fertig = werkzeugAusEreignis({ sessionUpdate: 'tool_call_update', status: 'completed', title: 'developer__shell', rawInput: { command: 'ls' }, content: [{ type: 'text', text: 'ok' }] });
  assert.ok(fertig);
  assert.equal(fertig!.name, 'developer__shell');
  assert.equal(fertig!.fehler, false);
  assert.equal(fertig!.ergebnisHash.length, 40);
});

test('Werkzeugereignis: gleicher Inhalt ergibt gleichen Hash, Fehlschlag wird erkannt', () => {
  const a = werkzeugAusEreignis({ sessionUpdate: 'tool_call_update', status: 'completed', title: 'x', rawInput: { a: 1 }, content: 'gleich' });
  const b = werkzeugAusEreignis({ sessionUpdate: 'tool_call_update', status: 'failed', title: 'x', rawInput: { a: 2 }, content: 'gleich' });
  assert.equal(a!.ergebnisHash, b!.ergebnisHash);
  assert.equal(b!.fehler, true);
});
