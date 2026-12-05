// Gemeinsame Daten und Anzeigehilfen der Vorhaben: Typen, Statusfarben, Zahlenformate.
// Aus PlanPanel ausgelagert (Schritt S6), damit Vorhabenkarte.tsx, Liste und Seitenleiste
// dieselben Definitionen nutzen und es nur eine Wahrheit je Formatierung gibt.
import { css } from './css';
import type { Laufnotiz } from './Laufnotizen';
import type { ProfilId } from './ProfilWahl';

export type Status = 'offen' | 'bearbeitung' | 'umgesetzt' | 'fertig' | 'verworfen';
export type Item = {
  fassung?: number; vorschlag?: { grund: string; von: string; at: string } | null;
  uebernommen?: boolean; eingespielt?: string | null; revision?: boolean; autopruefung?: { laeuft: boolean; chat: string | null; at: string } | null; direkt?: boolean; zweig?: string | null; commit?: string | null; erstellt?: string; tags?: string[]; paket?: string | null;
  id: string; art: 'feature' | 'fehler'; titel: string; status: Status; bereich: string;
  kurz?: string;
  leitziel?: string;
  eltern: string | null; teil: number | null; gruppe: boolean; abhaengig: string[]; schwere: 'blockiert' | 'stoert' | 'kosmetisch' | null; zu: string | null; chat: string | null;
  schaetzung?: Estimate | null; weg?: 'direkt' | 'orchestrator'; laufnotizen?: Laufnotiz[];
  profil?: ProfilId | null; profilRolle?: string | null; profilEff?: ProfilId; profilVorschlag?: ProfilId; profilGrund?: string;
  pruefung?: { urteil: 'PASS' | 'FAIL' | 'UNGEPRUEFT'; at: string; mitPruefer: boolean; abgeschnitten?: boolean; kriterien: { k: string; text: string; erfuellt: boolean | null; beleg: 'maschine' | 'diff' | 'browser' | 'keiner'; grund?: string; fundstelle?: string }[] } | null;
  abnahme?: { k: string; text: string; at: string }[];
  parkplatz?: { id: string; text: string; at: string }[];
};
export type Step = { titel: string; rolle: string; modell: string; ein: [number, number]; aus: [number, number] };
export type Costs = { min: number; max: number; erw: number; tokensMin: number; tokensMax: number; unbekannt: boolean; gratis: boolean; secMin?: number; secMax?: number; weitung?: number; kalibriert?: { n: number; zTok: number; zSec: number; usd: number; qLo?: number; qHi?: number; tok?: number } };
export type Talk = { wer: 'du' | 'planer'; text: string; at: string };
export type Ist = { tok: number; usd: number; netSec: number; waitSec: number; turns: number; quelle: string };
export type Estimate = { machbarkeit: 'machbar' | 'vorbehalt' | 'unklar'; rueckmeldung: string; loesungsweg?: string; problem?: string; loesung?: string; schritte: Step[]; problemrisiko: number; kosten: Costs; planer: string; at?: string; weg?: 'direkt' | 'ablauf'; wegGrund?: string; diskussion?: Talk[]; ist?: Ist; istUnscharf?: boolean };
export type Group = Item & { total: number; done: number; impl: number };

export const mono = "font-family:'JetBrains Mono',monospace;";
export const btn = 'flex:0 0 auto;height:28px;padding:0 10px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px;';
export const btnOn = btn + 'background:var(--acc);color:var(--onacc);border-color:var(--acc);';
export const ghost = 'border:0;background:transparent;color:var(--mu);cursor:pointer;padding:2px 6px;font-size:12px;border-radius:6px;';
export const field = 'box-sizing:border-box;width:100%;padding:6px 9px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font-size:12.5px;';
export const small = 'font-size:11.5px;color:var(--mu);';
export const STATUS: Record<Status, string> = { offen: 'offen', bearbeitung: 'in Bearbeitung', umgesetzt: 'umgesetzt, wartet auf dein Passt', fertig: 'fertig', verworfen: 'verworfen' };
export const SCHWERE: Record<string, string> = { blockiert: 'blockiert die Arbeit', stoert: 'stört', kosmetisch: 'kosmetisch' };
export const MACH: Record<Estimate['machbarkeit'], { t: string; c: string }> = { machbar: { t: 'machbar', c: 'var(--ok)' }, vorbehalt: { t: 'machbar mit Vorbehalt', c: 'var(--warn)' }, unklar: { t: 'unklar', c: 'var(--err)' } };

export const isOpenS = (s: Status) => s === 'offen' || s === 'bearbeitung';
export const nrOf = (id: string) => id.slice(2);
// Erste Zeile eines Textes fuer das Info-Element ueber der Eingabe
export const ersteZeile = (t: string) => (t.split(/\r?\n/).find((x) => x.trim()) || '').trim();
// Kurzzeile fuer die Karte: die erste inhaltliche Zeile der Beschreibung, direkt unter dem Titel
export const kurzAusDoc = (doc: string | null) => {
  if (!doc) return '';
  const z = doc.split(/\r?\n/).map((x) => x.trim());
  const i = z.findIndex((x) => /^#+\s*(Ziel|Was passiert ist)/i.test(x));
  const ab = i >= 0 ? z.slice(i + 1) : z;
  const s = ab.find((x) => x && !x.startsWith('#'));
  return s ? s.replace(/^[-*–]\s*/, '').slice(0, 1500) : '';
};
// Farbe einer Gruppe aus ihrer Nummer, gleichmäßig über den Farbkreis verteilt
export const gcol = (id: string) => 'hsl(' + Math.round((Number(nrOf(id)) * 137.5) % 360) + ' 62% 58%)';
export const usd = (x: number) => (x === 0 ? '0' : x < 0.01 ? x.toFixed(4) : x.toFixed(2)).replace('.', ',') + ' USD';
export const kt = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' Mio.' : n >= 1000 ? Math.round(n / 1000) + ' k' : String(n));
export function dur(a?: number, b?: number): string {
  if (a == null || b == null || b <= 0) return '';
  if (b < 90) return Math.max(1, Math.round(a)) + ' bis ' + Math.round(b) + ' s';
  if (b < 5400) { const x = Math.max(1, Math.round(a / 60)), y = Math.max(1, Math.round(b / 60)); return x === y ? x + ' Min' : x + ' bis ' + y + ' Min'; }
  const f = (n: number) => (n / 3600).toFixed(1).replace('.', ','); return f(a) + ' bis ' + f(b) + ' Std';
}
export const dur1 = (x: number) => (x < 90 ? Math.round(x) + ' s' : x < 5400 ? Math.round(x / 60) + ' Min' : (x / 3600).toFixed(1).replace('.', ',') + ' Std');
export const effort = (k: Costs) => kt(k.tokensMin) + ' bis ' + kt(k.tokensMax) + ' Tokens' + (dur(k.secMin, k.secMax) ? ' · ' + dur(k.secMin, k.secMax) : '');
export const price = (k: Costs) => (k.unbekannt ? 'Preis unbekannt' : k.gratis ? 'kostenlos' : '€ ' + usd(k.erw));
export const Dot = ({ m, size = 7 }: { m?: Estimate['machbarkeit']; size?: number }) => <span title={m ? MACH[m].t : 'ohne Einschätzung'} style={css('flex:0 0 auto;display:inline-block;width:' + size + 'px;height:' + size + 'px;border-radius:50%;background:' + (m ? MACH[m].c : 'var(--bd)'))} />;
export const ArtIcon = ({ art }: { art: Item['art'] }) => <span title={art === 'fehler' ? 'Fehler' : 'Feature'} style={css('flex:0 0 auto;font-size:11px;color:' + (art === 'fehler' ? 'var(--err)' : 'var(--mu)'))}>{art === 'fehler' ? '⚑' : '◆'}</span>;
