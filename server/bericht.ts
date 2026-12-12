// Prüferbericht am Ende eines Laufs in drei Sprachstufen nach den Reglern aus dem Chatverhalten (chatstil.lesen).
// Baut nur aus vorhandenen Daten (Urteil, Kriterien des Prüfers, maschinelle Prüfung, No Gos aus it.slice, geänderte Dateien),
// ruft kein Modell auf und geht nur in den Arbeitsverlauf. Er darf nie in Auftragsdateien oder Eingaben an Agenten landen.

import { BELEG_NAME, type Beleg } from './pruefkarte.ts';
// k: Kennung K1 … (seit S5), beleg: wie das Kriterium belegt ist (seit S10), fundstelle: wo im Diff oder im Code
export type Kriterium = { kriterium: string; erfuellt: boolean | null; grund?: string; k?: string; beleg?: Beleg; fundstelle?: string };
export type MaschinenLauf = { kommando: string; code: number; ms: number; zeit?: boolean };
export type BerichtDaten = {
  nr: string; titel: string; urteil: 'PASS' | 'FAIL' | 'UNGEPRUEFT'; mitPruefer: boolean;
  kriterien: Kriterium[]; // leer, wenn der Prüfer nicht lief oder keine Kriterien beschrieben sind
  kriterienText?: string[]; // Kriterien aus der Beschreibung, falls der Prüfer nicht lief
  maschine: { ok: boolean; uebersprungen: boolean; laeufe: MaschinenLauf[]; text: string } | null;
  happy?: string; nogos: string[]; dateien: string[]; abschluss?: string; hinweis?: string;
  diffGekuerzt?: boolean; // der Diff war länger als die Grenze, der Prüfer sah nur den Anfang
};
export type Stufe = 'einfach' | 'mittel' | 'fach';
// Was die Prüfung im Läufer zusätzlich zum Urteil mitliefert
export type PruefInfo = { mitPruefer: boolean; kriterien: Kriterium[]; maschine: BerichtDaten['maschine']; hinweis?: string; abgeschnitten?: boolean; jsonRepariert?: boolean };

// Abnahmekriterien aus der Beschreibung (für Läufe ohne Prüfer: dann prüft Chris sie selbst)
function kriterienAus(doc: string): string[] {
  const teil = (String(doc || '').replace(/\r\n/g, '\n').split(/^#+\s*Abnahmekriterien\s*$/m)[1] || '').split(/^#+ /m)[0];
  return teil.split('\n').map((l) => l.replace(/^\s*(?:[-*+]|\d+[.)]|K\d+\s*[.:)])\s*/, '').trim()).filter((l) => l && !/^\(.*\)$/.test(l)).slice(0, 12);
}

export function daten(id: string, it: { titel?: string; slice?: { happy?: string; nogos?: string[] } | null } | undefined, v: { urteil: 'PASS' | 'FAIL' | 'UNGEPRUEFT'; text: string; info?: PruefInfo }, doc: string, dateien: string[], abschluss: string): BerichtDaten {
  const i = v.info;
  return {
    nr: id.replace(/^v-/, ''), titel: it?.titel || '', urteil: v.urteil, mitPruefer: !!i?.mitPruefer, kriterien: i?.kriterien || [],
    kriterienText: i?.mitPruefer ? undefined : kriterienAus(doc), maschine: i?.maschine || null,
    happy: it?.slice?.happy || '', nogos: it?.slice?.nogos || [], dateien, abschluss, hinweis: i?.hinweis,
    diffGekuerzt: !!i?.abgeschnitten,
  };
}
export const MARKE = '#### Prüferbericht';

export function stufeVon(fach: number): Stufe { return fach < 35 ? 'einfach' : fach > 65 ? 'fach' : 'mittel'; }

// Für die einfache Stufe: Dateinamen, Pfade und Kommandos durch Alltagsworte ersetzen.
const ENDUNG = 'tsx?|jsx?|mjs|cjs|json|jsonl|md|css|html?|ya?ml|py|bat|ps1|sh|kt|java|gradle|xml|txt|sql|db';
const SEG = '[\\wÄÖÜäöüß.\\-]';
const PFAD_QUELLE = '(?:[A-Za-z]:[\\\\/])?(?:' + SEG + '+[\\\\/])*[\\wÄÖÜäöüß\\-]+\\.(?:' + ENDUNG + ')(?![\\wÄÖÜäöüß])|(?:' + SEG + '+[\\\\/]){2,}';
const PFAD = new RegExp(PFAD_QUELLE, 'g');
const KMD_QUELLE = '\\b(?:npm|npx|pnpm|yarn|git|node|tsc|vite|gradlew?|python|pip|adb|curl)\\b(?:\\s+(?:run\\s+[\\w:-]+|--?[\\w-]+|[\\w-]*[.:\\/][\\w.:\\/-]*|add|commit|merge|diff|status|install|build|typecheck|test))*';
const KOMMANDO = new RegExp(KMD_QUELLE, 'gi');
const technisch = (x: string) => new RegExp(PFAD_QUELLE).test(x) || new RegExp(KMD_QUELLE, 'i').test(x) || /[(){};=<>]|\w\.\w+\(/.test(x);
export function entschaerfen(t: string): string {
  return String(t || '')
    .replace(/`([^`\n]*)`/g, (_m, x) => (technisch(x) ? 'ein Programmteil' : x))
    .replace(KOMMANDO, 'ein Prüfbefehl').replace(PFAD, 'eine Datei')
    .replace(/\b(eine Datei|ein Programmteil|ein Prüfbefehl)(\s*,\s*\1)+/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

const sek = (ms: number) => (Math.round(ms / 100) / 10).toString().replace('.', ',') + ' s';
const NUR_SICHTBAR = /oberfl|anzeig|sichtbar|zeigt|browser|klick|button|knopf|leiste|dialog|ansicht|fenster|farbe|layout/i;

export function bauen(d: BerichtDaten, fach: number, laenge: number): string {
  const st = stufeVon(fach); const kurz = laenge < 35; const lang = laenge > 65;
  const tx = (t: string) => (st === 'einfach' ? entschaerfen(t) : String(t || '').trim());
  const out: string[] = [MARKE + ' · Nr. ' + d.nr + ' · ' + tx(d.titel)];
  const ok = d.urteil === 'PASS'; const ungeprueft = d.urteil === 'UNGEPRUEFT';
  const offen = d.kriterien.filter((k) => k.erfuellt === false);
  const erfuellt = d.kriterien.filter((k) => k.erfuellt === true);

  // Urteil
  out.push('**Urteil:** ' + (ungeprueft ? 'ungeprüft' : ok ? (d.mitPruefer && d.kriterien.length ? 'bestanden' : 'technisch in Ordnung') : 'nicht bestanden') + '.');
  const urteil: string[] = [];
  if (ungeprueft) urteil.push(st === 'einfach'
    ? 'Niemand hat bisher nachgewiesen, dass die Punkte der Abnahme wirklich funktionieren. Das Vorhaben ist nicht abgelehnt, gilt aber als ungeprüft.'
    : 'Ungeprüft: kein Kriterium wurde von der Maschine belegt. Das Vorhaben läuft weiter, ist aber nicht als geprüft anzusehen.');
  else if (d.mitPruefer && d.kriterien.length) urteil.push(st === 'einfach'
    ? (offen.length ? `Von ${d.kriterien.length} Punkten der Abnahme sind ${offen.length} noch nicht erfüllt.` : `Alle ${d.kriterien.length} Punkte der Abnahme sind laut Prüfer erfüllt.`)
    : `Prüfer: ${erfuellt.length} von ${d.kriterien.length} Abnahmekriterien erfüllt.`);
  else if (d.mitPruefer) urteil.push(st === 'einfach' ? 'Es waren keine Punkte für die Abnahme beschrieben.' : 'Keine Abnahmekriterien beschrieben, der Prüfer hatte nichts zu vergleichen.');
  else urteil.push(st === 'einfach' ? 'Bei dieser Laufart schaut kein Prüfer auf die Abnahme, nur die Technik wurde kontrolliert.' : 'Ohne Prüfer (Quick Fix): nur die maschinelle Prüfung zählte.');
  const m = d.maschine;
  if (m) {
    if (st === 'einfach') urteil.push(m.uebersprungen ? 'Eine technische Kontrolle ist für dieses Projekt nicht eingerichtet.' : m.ok ? 'Die technische Kontrolle lief ohne Fehler.' : 'Die technische Kontrolle hat einen Fehler gefunden.');
    else if (st === 'mittel') urteil.push(m.uebersprungen ? 'Maschinelle Prüfung: nicht eingerichtet.' : 'Maschinelle Prüfung: ' + (m.ok ? 'bestanden' : 'fehlgeschlagen') + (m.laeufe.length ? ' (' + m.laeufe.length + (m.laeufe.length === 1 ? ' Schritt' : ' Schritte') + ', ' + sek(m.laeufe.reduce((a, l) => a + l.ms, 0)) + ').' : '.'));
    else urteil.push('Maschinelle Prüfung: ' + (m.uebersprungen ? m.text : m.laeufe.map((l) => '`' + l.kommando + '` Exit ' + l.code + (l.zeit ? ' (Zeitgrenze)' : '') + ', ' + sek(l.ms)).join('; ') || m.text) + '.');
  }
  if (d.diffGekuerzt) urteil.push(st === 'einfach' ? 'Die Änderung war zu groß, um sie ganz zu vergleichen; den Rest hat niemand angesehen.' : 'Der Diff war für den Prüfer gekürzt, die nicht gezeigten Teile sind ungeprüft.');
  if (d.hinweis) urteil.push(tx(d.hinweis));
  out.push(urteil.join(' '));

  // Kriterien im Einzelnen (bei kurz nur die offenen)
  const liste = kurz ? offen : d.kriterien;
  if (liste.length) {
    out.push(st === 'einfach' ? '**Die Punkte der Abnahme**' : '**Abnahmekriterien**');
    out.push(liste.map((k) => '- ' + (k.erfuellt === false ? '✗ ' : k.erfuellt ? '✓ ' : '· ') + (st === 'fach' && k.beleg ? '[' + BELEG_NAME[k.beleg] + '] ' : '') + tx(k.kriterium) + ((k.erfuellt === false || lang || st === 'fach') && k.grund ? ': ' + tx(k.grund) : '')).join('\n'));
    if (st === 'mittel' && !kurz) {
      const n = (b: Beleg) => d.kriterien.filter((k) => k.beleg === b).length;
      const teile = [n('browser') ? n('browser') + ' im Browser' : '', n('maschine') ? n('maschine') + ' per Test' : '', n('diff') ? n('diff') + ' nur im Diff' : '', n('keiner') ? n('keiner') + ' nicht belegt' : ''].filter(Boolean);
      if (teile.length) out.push('Belege: ' + teile.join(', ') + '.');
    }
  }
  if (st === 'fach' && d.dateien.length) out.push('**Geänderte Dateien (' + d.dateien.length + ')**\n' + d.dateien.slice(0, kurz ? 8 : 40).map((f) => '- `' + f + '`').join('\n') + (d.dateien.length > (kurz ? 8 : 40) ? '\n- …' : ''));
  else if (st === 'mittel' && d.dateien.length) out.push(d.dateien.length + (d.dateien.length === 1 ? ' Datei geändert.' : ' Dateien geändert.'));

  // Das musst du selbst prüfen
  const selbst: string[] = [];
  if (d.happy) selbst.push((st === 'einfach' ? 'Probiere den Hauptweg einmal selbst aus: ' : 'Happy Path durchspielen: ') + tx(d.happy));
  if (!d.mitPruefer) for (const k of (d.kriterienText || []).slice(0, kurz ? 3 : 12)) selbst.push(tx(k));
  else for (const k of d.kriterien) if (k.erfuellt !== false && NUR_SICHTBAR.test(k.kriterium)) selbst.push((st === 'einfach' ? 'Ansehen: ' : 'Nur im Browser prüfbar: ') + tx(k.kriterium));
  if (!selbst.length) selbst.push(st === 'einfach' ? 'Schau dir die Änderung einmal kurz an, bevor du sie übernimmst.' : 'Kurze Sichtprüfung im Änderungsserver vor dem Einspielen.');
  out.push('**Das musst du selbst prüfen**\n' + selbst.slice(0, kurz ? 3 : 12).map((s) => '- ' + s).join('\n'));

  // Bewusst nicht gebaut
  out.push('**Bewusst nicht gebaut**\n' + (d.nogos.length ? d.nogos.slice(0, kurz ? 3 : 12).map((n) => '- ' + tx(n)).join('\n') : (st === 'einfach' ? 'Für diesen Schritt war nichts ausdrücklich ausgeschlossen.' : 'Keine No Gos angegeben.')));
  if (d.abschluss) out.push(tx(d.abschluss));
  return out.join('\n\n');
}

// Beispiel für die Vorschau in den Einstellungen
export const BEISPIEL: BerichtDaten = {
  nr: '42', titel: 'Suchfeld in der Vorhabenliste', urteil: 'PASS', mitPruefer: true,
  kriterien: [
    { kriterium: 'Die Liste filtert beim Tippen nach Titel', erfuellt: true, grund: 'Filter in `web/src/Vorhaben.tsx` auf it.titel' },
    { kriterium: 'Die Suche überlebt das Neuladen der Seite', erfuellt: true, grund: 'Wert liegt in `uiState.ts` (localStorage)' },
    { kriterium: 'Ein leeres Suchfeld zeigt wieder alle Vorhaben an', erfuellt: true, grund: 'Leerer Filter gibt die volle Liste zurück' },
  ],
  maschine: { ok: true, uebersprungen: false, laeufe: [{ kommando: 'npm run typecheck', code: 0, ms: 14200 }, { kommando: 'npm run build', code: 0, ms: 9800 }], text: '' },
  happy: 'Suchbegriff eintippen, passende Vorhaben bleiben stehen', nogos: ['Keine Volltextsuche in den Beschreibungen', 'Kein Speichern der Suche je Projekt'],
  dateien: ['web/src/Vorhaben.tsx', 'web/src/uiState.ts'], abschluss: 'In master zusammengeführt.',
};
