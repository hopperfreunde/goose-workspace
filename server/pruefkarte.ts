// Prüfkarte am Vorhaben (Fahrplan S10, Prüfbericht B4 und B7): das letzte Urteil des Prüfers samt Belegart je
// Abnahmekriterium. Geschrieben wird sie nur vom Läufer nach einer Prüfung; die Oberfläche liest sie und ändert sie nie.
// Belegarten: «maschine» (Typprüfung, Build oder ein Test), «diff» (nur im Diff gesehen), «browser» (im Browser gesehen),
// «keiner» (nicht belegt, das muss Chris selbst prüfen). Grün ist nur Maschine, Browser oder der eigene Haken.
// Reine Funktionen ohne Dateizugriff, damit Server und Tests dieselbe Regel nutzen.

export type Beleg = 'maschine' | 'diff' | 'browser' | 'keiner';
export const BELEGE: Beleg[] = ['maschine', 'diff', 'browser', 'keiner'];
export const BELEG_NAME: Record<Beleg, string> = { maschine: 'Maschine', diff: 'Diff', browser: 'Browser', keiner: 'nicht belegt' };

export type PruefKriterium = { k: string; text: string; erfuellt: boolean | null; beleg: Beleg; grund?: string; fundstelle?: string };
// 'UNGEPRUEFT' heißt: nichts wurde von der Maschine belegt. Das ist keine Ablehnung, sondern ein ehrlicher Vermerk.
export type Pruefkarte = { urteil: 'PASS' | 'FAIL' | 'UNGEPRUEFT'; at: string; mitPruefer: boolean; abgeschnitten?: boolean; kriterien: PruefKriterium[] };

const s = (t: unknown, n: number) => String(t ?? '').replace(/\r/g, '').trim().slice(0, n);
export const istBeleg = (x: unknown): x is Beleg => BELEGE.includes(String(x) as Beleg);

// Kriterien, die man nur an der Oberfläche sieht, bekommen ohne Prüferangabe keinen Diff-Beleg
const NUR_SICHTBAR = /oberfl|anzeig|sichtbar|zeigt|browser|klick|knopf|button|dialog|ansicht|fenster|layout|farbe/i;

// Ersatzregel, wenn der Prüfer keine Belegart nennt: Sichtbares nur im Browser, Unerfülltes gar nicht belegt.
export function belegFuer(text: string, erfuellt: boolean | null): Beleg {
  if (erfuellt !== true) return 'keiner';
  if (NUR_SICHTBAR.test(String(text || ''))) return 'browser';
  return 'diff';
}

// Aus der Antwort des Prüfers eine Karte bauen. Fehlt die Belegart, gilt die Ersatzregel; eine Kennung K1 … bleibt.
export function ausBericht(v: { urteil: 'PASS' | 'FAIL' | 'UNGEPRUEFT'; info?: { mitPruefer: boolean; abgeschnitten?: boolean; kriterien: { k?: string; kriterium: string; erfuellt: boolean | null; grund?: string; beleg?: string; fundstelle?: string }[] } }): Pruefkarte {
  const i = v.info;
  const kriterien: PruefKriterium[] = (i?.kriterien || []).slice(0, 20).map((x, n) => {
    const ganz = s(x.kriterium, 300); const m = ganz.match(/^(K\d{1,3})\s+/);
    const k = x.k && /^K\d{1,3}$/.test(String(x.k)) ? String(x.k) : m ? m[1] : 'K' + (n + 1);
    const text = m ? ganz.slice(m[0].length) : ganz;
    const erfuellt = x.erfuellt === true ? true : x.erfuellt === false ? false : null;
    return {
      k, text, erfuellt, beleg: istBeleg(x.beleg) ? x.beleg : belegFuer(text, erfuellt),
      ...(s(x.grund, 300) ? { grund: s(x.grund, 300) } : {}), ...(s(x.fundstelle, 300) ? { fundstelle: s(x.fundstelle, 300) } : {}),
    };
  });
  return { urteil: v.urteil === 'FAIL' ? 'FAIL' : v.urteil === 'UNGEPRUEFT' ? 'UNGEPRUEFT' : 'PASS', at: new Date().toISOString(), mitPruefer: !!i?.mitPruefer, ...(i?.abgeschnitten ? { abgeschnitten: true } : {}), kriterien };
}

// Für Läufe ohne Prüfer (Quick Fix): die Kriterien der Beschreibung als Karte, alle ohne Beleg
export function ohnePruefer(texte: string[], urteil: 'PASS' | 'FAIL' | 'UNGEPRUEFT'): Pruefkarte {
  return {
    urteil, at: new Date().toISOString(), mitPruefer: false,
    kriterien: texte.slice(0, 20).map((t, n) => ({ k: 'K' + (n + 1), text: s(t, 300), erfuellt: null, beleg: 'keiner' as Beleg })),
  };
}

// Laden: nur brauchbare Angaben kommen mit. Kaputte Einträge fallen still weg, damit alte vorhaben.json weiter laden.
export function cleanPruefkarte(raw: unknown): Pruefkarte | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o: any = raw; const urteil = o.urteil === 'FAIL' ? 'FAIL' : o.urteil === 'PASS' ? 'PASS' : o.urteil === 'UNGEPRUEFT' ? 'UNGEPRUEFT' : null;
  if (!urteil) return undefined;
  const kriterien: PruefKriterium[] = (Array.isArray(o.kriterien) ? o.kriterien : []).filter((x: any) => x && s(x.text, 300)).slice(0, 20).map((x: any, n: number) => {
    const erfuellt = x.erfuellt === true ? true : x.erfuellt === false ? false : null;
    return {
      k: /^K\d{1,3}$/.test(String(x.k || '')) ? String(x.k) : 'K' + (n + 1), text: s(x.text, 300), erfuellt,
      beleg: istBeleg(x.beleg) ? x.beleg : belegFuer(s(x.text, 300), erfuellt),
      ...(s(x.grund, 300) ? { grund: s(x.grund, 300) } : {}), ...(s(x.fundstelle, 300) ? { fundstelle: s(x.fundstelle, 300) } : {}),
    };
  });
  return { urteil, at: s(o.at, 40) || new Date().toISOString(), mitPruefer: !!o.mitPruefer, ...(o.abgeschnitten ? { abgeschnitten: true } : {}), kriterien };
}

// Am Vorhaben eintragen (letztes Urteil ersetzt das vorige). Der Aufrufer speichert die Liste danach selbst.
export function setzen(pl: { items: { id: string; pruefung?: Pruefkarte | null }[] }, id: string, karte: Pruefkarte) {
  const it = pl.items.find((x) => x.id === id); if (it) it.pruefung = karte;
}

// Zählung für die Anzeige: wie viele Kriterien sind grün, gelb (nur Diff), grau (offen) oder rot (nicht erfüllt)?
export function zaehlen(karte: Pruefkarte | null | undefined, selbst: Set<string>): { gruen: number; gelb: number; grau: number; rot: number; von: number } {
  const out = { gruen: 0, gelb: 0, grau: 0, rot: 0, von: 0 };
  for (const k of karte?.kriterien || []) {
    out.von++;
    if (selbst.has(k.k) || (k.erfuellt !== false && (k.beleg === 'maschine' || k.beleg === 'browser'))) out.gruen++;
    else if (k.erfuellt === false) out.rot++;
    else if (k.beleg === 'diff') out.gelb++;
    else out.grau++;
  }
  return out;
}
