// Einstellungsreiter: Modelle, Ausweichketten, Anbieter und Konten, Sprache.
import { ProfilEinstellung } from './ProfilWahl'; import { AutoZuweisen } from './AutoZuweisen'; export { Speech } from './SpeechBox';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { pushUndo } from './undo';

export const box = 'border:1px solid var(--bd);border-radius:12px;background:var(--pan);padding:14px 16px;';
export const h3 = 'margin:0 0 6px;font-size:14px;font-weight:600;';
export const mu = 'font-size:12.5px;color:var(--mu);';
export const mono = "font-family:'JetBrains Mono',monospace;font-size:12px;overflow-wrap:anywhere;";
export const btn = 'padding:7px 12px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:13px;';
export const inp = 'padding:6px 9px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font-size:12.5px;min-width:0;';

export type Op = { op: string; [k: string]: any };
export type LL = {
  view: any; shown: any; ops: Op[]; problem: string; busy: boolean;
  add: (o: Op | Op[]) => void; undo: () => void; discard: () => void; apply: () => Promise<void>; reload: () => Promise<void>;
};

// Gemeinsamer Zustand für Modelle und Ausweichketten: Änderungen sammeln, serverseitig prüfen, mit einem Neustart übernehmen.
export function useLL(notify: (t: string) => void): LL {
  const [view, setView] = useState<any>(null);
  const [shown, setShown] = useState<any>(null);
  const [ops, setOps] = useState<Op[]>([]);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const opsRef = useRef<Op[]>([]); opsRef.current = ops;
  const reload = useCallback(() => api('/api/litellm').then(async (v) => {
    setView(v);
    if (opsRef.current.length) { const r = await api('/api/litellm/preview', { body: { ops: opsRef.current } }); setShown(r.view ? { ...v, ...r.view, up: v.up } : v); } else setShown(v);
  }).catch((e) => notify(e.message)), [notify]);
  useEffect(() => { reload(); }, [reload]);
  const check = async (next: Op[]) => {
    if (!next.length) { setShown(view); setProblem(''); return true; }
    const r = await api('/api/litellm/preview', { body: { ops: next } });
    if (r.problem) { setProblem(r.problem); return false; }
    setProblem(''); setShown({ ...view, ...r.view, up: view?.up }); return true;
  };
  const add = (o: Op | Op[]) => {
    const neu = Array.isArray(o) ? o : [o]; const next = [...opsRef.current, ...neu];
    check(next).then((ok) => {
      if (!ok) return;
      setOps(next);
      // Strg+Z nimmt die vorgemerkte Änderung wieder zurück, solange sie nicht übernommen ist
      pushUndo(neu.length === 1 ? describe(neu[0]) : neu.length + ' Änderungen an Rollen', () => {
        const cur = opsRef.current; if (!neu.every((x) => cur.includes(x))) throw new Error('Diese Änderung ist nicht mehr vorgemerkt (schon übernommen oder zurückgenommen). Übernommene Änderungen stellt die Sicherung im LiteLLM Ordner wieder her.');
        const rest = cur.filter((x) => !neu.includes(x)); setOps(rest); return check(rest);
      });
    }).catch((e) => setProblem(e.message));
  };
  const undo = () => { const next = ops.slice(0, -1); setOps(next); check(next).catch(() => {}); };
  const discard = () => { setOps([]); setProblem(''); setShown(view); };
  const apply = async () => {
    if (!ops.length) return;
    if (!window.confirm(ops.length + ' Änderung(en) an der LiteLLM Konfiguration übernehmen? LiteLLM wird neu gestartet, das dauert etwa eine halbe Minute. Läuft danach etwas nicht, wird automatisch die alte Konfiguration wiederhergestellt.')) return;
    setBusy(true);
    try { const r = await api('/api/litellm/apply', { body: { ops } }); setView(r.view); setShown(r.view); setOps([]); setProblem(''); notify('Gespeichert, LiteLLM läuft neu. Sicherung: ' + r.backup); }
    catch (e: any) { notify(e.message); reload(); }
    finally { setBusy(false); }
  };
  return { view, shown, ops, problem, busy, add, undo, discard, apply, reload };
}

function describe(o: Op): string {
  if (o.op === 'access_add') return 'Zugang ' + o.model + ' (' + o.keyEnv + ') zu ' + o.role + ' hinzufügen';
  if (o.op === 'access_remove') return 'Zugang ' + o.model + ' (' + o.keyEnv + ') aus ' + o.role + ' entfernen';
  if (o.op === 'access_order') return 'Reihenfolge der Zugänge in ' + o.role + ' ändern';
  if (o.op === 'role_remove') return 'Rolle ' + o.name + ' entfernen';
  if (o.op === 'chain_to_accesses') return 'Ausweichkette von ' + o.role + ' in Zugänge umwandeln';
  return o.op;
}
export function Pending({ ll }: { ll: LL }) {
  if (!ll.ops.length && !ll.problem) return null;
  return (
    <section style={css(box + 'border-color:var(--acc)')}>
      <h3 style={css(h3)}>Ungespeicherte Änderungen</h3>
      {ll.ops.map((o, i) => <div key={i} style={css(mu)}>{i + 1}. {describe(o)}</div>)}
      {ll.problem && <div style={css('margin-top:6px;font-size:13px;color:var(--warn)')}>{ll.problem}</div>}
      <div style={css('display:flex;gap:8px;margin-top:10px')}>
        <button disabled={ll.busy || !ll.ops.length} onClick={ll.apply} style={css(btn + (ll.busy ? 'opacity:.45;' : ''))}>{ll.busy ? 'Startet neu …' : 'Übernehmen und neu starten'}</button>
        <button disabled={ll.busy} onClick={ll.undo} style={css(btn)}>Letzte zurücknehmen</button>
        <button disabled={ll.busy} onClick={ll.discard} style={css(btn)}>Alles verwerfen</button>
      </div>
    </section>
  );
}
export const BILL: Record<string, [string, string, string]> = {
  frei: ['kostenlos', 'var(--ok)', 'Erneuert sich, es gelten die Kontingente des Anbieters'],
  abo: ['Abo', 'var(--acc)', 'Pauschal über ein Abo, meist mit monatlichem Kontingent, keine Kosten nach Verbrauch'],
  guthaben: ['Guthaben', 'var(--warn)', 'Fester Betrag, der sich nicht erneuert und irgendwann aufgebraucht ist'],
  'guthaben-monatlich': ['Guthaben monatlich', 'var(--warn)', 'Fester Betrag, der sich jeden Monat ab dem Startdatum erneuert'],
  bezahlt: ['kostenpflichtig', 'var(--err)', 'Abrechnung nach Verbrauch beim Anbieter'] };
export const BILL_OPT: [string, string][] = [['frei', 'Kostenlos (erneuert sich)'], ['abo', 'Abo (Pauschale, monatliches Kontingent)'], ['guthaben', 'Guthaben (fester Betrag, erneuert sich nicht)'], ['guthaben-monatlich', 'Guthaben (erneuert sich monatlich)'], ['bezahlt', 'Kostenpflichtig (nach Verbrauch)']];
export function billConfirm(billing: string, labels: string) {
  if (billing === 'guthaben-monatlich') return 'Achtung, monatliches Guthaben: ' + labels + ' verbraucht ein Guthaben, das sich jeden Monat ab dem Startdatum erneuert. Die App zählt den Verbrauch mit und zeigt die nächste Erneuerung. Wirklich hinzufügen?';
  return billing === 'guthaben' ? 'Achtung, Guthaben: ' + labels + ' verbraucht ein festes Guthaben, das sich nicht erneuert. Die App zählt den Verbrauch noch nicht mit. Wirklich hinzufügen?'
    : 'Achtung, kostenpflichtig: ' + labels + ' wird beim Anbieter nach Verbrauch abgerechnet, sobald die Rolle dieses Konto nutzt. Die App kann noch keine Kostengrenze setzen. Wirklich hinzufügen?';
}
export function PaidBadge({ billing }: { billing?: string }) { if (!billing || billing === 'frei' || !BILL[billing]) return null; const [t, c, d] = BILL[billing]; return <span title={d} style={css('display:inline-block;margin-left:8px;padding:0 7px;border:1px solid ' + c + ';border-radius:999px;font-size:11px;line-height:18px;color:' + c + ';white-space:nowrap')}>{t}</span>; }
// Restguthaben aus dem Abruf beim Anbieter, mit Währung. Ohne Währung ist es ein Limit-Wert (Anfragen), dann bleibt es null.
export const restText = (live: any) => {
  if (!live || live.remaining == null || !live.currency) return null;
  const x = Number(live.remaining);
  return (x >= 0.01 ? x.toFixed(2) : x.toFixed(4)).replace('.', ',') + ' ' + live.currency;
};
// Eine Zeile zur letzten Abfrage beim Anbieter: bei Guthaben der Rest mit Zeitpunkt, bei Limits Verbrauch und Rest.
// Fehlt der Abruf, rechnet der Server die lokale Schätzung und markiert sie mit geschaetzt.
function liveZeile(live: any): string {
  const rest = restText(live);
  if (live.geschaetzt) return 'Geschätzt aus Startbetrag und seitdem gezählten Kosten' + (live.at ? ', Stand ' + new Date(live.at).toLocaleDateString('de-DE') : '') + (rest ? ', Rest ' + rest : '') + '.';
  const teile: string[] = [];
  if (live.at) teile.push('Abruf vom ' + new Date(live.at).toLocaleString('de-DE'));
  if (live.usage !== undefined) teile.push('bisher verbraucht ' + live.usage.toFixed(2) + ' Dollar');
  if (rest) teile.push('Rest ' + rest);
  else if (live.remaining != null) teile.push('Rest ' + live.remaining + (live.provider === 'openrouter' ? ' Dollar' : ' Anfragen'));
  if (live.freeTier !== undefined) teile.push(live.freeTier ? 'kostenloser Zugang ohne gekauftes Guthaben' : 'Guthaben vorhanden');
  if (live.note) teile.push(live.note);
  return teile.join(', ') + '.';
}
// Restguthaben in der Infobox: der abgerufene Wert mit Zeitpunkt, sonst die lokale Schätzung aus Startbetrag und Verbrauch.
function guthabenZeile(a: any): string {
  const live = a?.live; const rest = restText(live);
  if (rest && !live.geschaetzt) return 'Restguthaben ' + rest + ', abgerufen am ' + new Date(live.at).toLocaleString('de-DE') + '.';
  if (rest) return 'Restguthaben ' + rest + ' (geschätzt aus Startbetrag und seitdem gezählten Kosten' + (live.at ? ', Stand ' + new Date(live.at).toLocaleDateString('de-DE') : '') + ').';
  const betrag = Number(a?.credit?.amount);
  if (a?.credit && betrag >= 0) return 'Startbetrag ' + betrag.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (a.credit.currency || 'USD') + ', der Verbrauch wird lokal mitgezählt.';
  return 'Noch kein Guthaben eingetragen.';
}
// Datum als TT.MM.JJJJ anzeigen, gespeichert wird JJJJ-MM-TT.
export const dmy = (iso?: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? m[3] + '.' + m[2] + '.' + m[1] : ''; };
// Nächste Erneuerung des monatlichen Guthabens: Startdatum plus ganze Monate, bis der Termin in der Zukunft liegt.
export function naechsteErneuerung(cycleStart?: string): { datum: string; tage: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(cycleStart || ''))) return null;
  const [y, m, d] = String(cycleStart).split('-').map(Number);
  const heute = new Date(); heute.setHours(0, 0, 0, 0);
  let n = 0;
  while (n < 240 && new Date(Date.UTC(y, m - 1 + n, d)).getTime() <= heute.getTime()) n++;
  const t = new Date(Date.UTC(y, m - 1 + n, d));
  return { datum: dmy(t.toISOString().slice(0, 10)), tage: Math.max(0, Math.round((t.getTime() - heute.getTime()) / 86400000)) };
}
export function BillingEdit({ a, upd }: { a: any; upd: (b: any) => void }) {
  const [amt, setAmt] = useState(String(a.credit?.amount ?? '')); const [cur, setCur] = useState(a.credit?.currency || 'USD'); const [exp, setExp] = useState(a.credit?.expires || '');
  const [cyc, setCyc] = useState(a.credit?.cycleStart || ''); const [bill, setBill] = useState(a.billing || 'frei');
  const cr = (o: any = {}) => ({ amount: amt === '' ? 0 : Number(amt), currency: cur, expires: exp, ...o });
  const change = (b: string) => {
    if (b === a.billing) return;
    if ((b === 'guthaben' || b === 'guthaben-monatlich' || b === 'bezahlt') && !window.confirm('Als ' + BILL[b][0] + ' markieren? Die App warnt dann bei jedem neuen Zugang mit diesem Konto. Kostenlimits und Guthaben pflegst du im Reiter Limits und Kosten.')) return;
    setBill(b);
    if (b === 'guthaben-monatlich') { if (cyc) upd({ billing: b, credit: cr({ cycleStart: cyc }) }); return; }
    upd({ billing: b, credit: cr() });
  };
  return (
    <>
      <label>Abrechnung <select value={bill} onChange={(e) => change(e.target.value)} style={css(inp)}>{BILL_OPT.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      {a.billing === 'guthaben' && (
        <>
          <label>Startbetrag <input type="number" min="0" step="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} onBlur={() => upd({ billing: 'guthaben', credit: cr() })} style={css(inp + 'width:90px')} /></label>
          <select aria-label="Währung" value={cur} onChange={(e) => { setCur(e.target.value); upd({ billing: 'guthaben', credit: cr({ currency: e.target.value }) }); }} style={css(inp)}><option>USD</option><option>EUR</option><option>CHF</option></select>
          <label>Läuft ab <input type="date" value={exp} onChange={(e) => { setExp(e.target.value); upd({ billing: 'guthaben', credit: cr({ expires: e.target.value }) }); }} style={css(inp)} /></label>
          <div style={css(mu + 'width:100%')}>{guthabenZeile(a)}</div>
        </>
      )}
      {bill === 'guthaben-monatlich' && (
        <>
          <label>Startdatum <input type="date" required value={cyc} onChange={(e) => { setCyc(e.target.value); if (e.target.value) upd({ billing: 'guthaben-monatlich', credit: cr({ cycleStart: e.target.value }) }); }} style={css(inp)} /></label>
          <label>Betrag je Zyklus <input type="number" min="0" step="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} onBlur={() => { if (cyc) upd({ billing: 'guthaben-monatlich', credit: cr({ cycleStart: cyc }) }); }} style={css(inp + 'width:90px')} /></label>
          <div style={css(mu + 'width:100%')}>{cyc ? 'Startdatum ' + dmy(cyc) + (naechsteErneuerung(cyc) ? ', nächste Erneuerung ' + naechsteErneuerung(cyc)!.datum + ' in ' + naechsteErneuerung(cyc)!.tage + ' Tagen' : '') : 'Pflichtfeld: Startdatum des Zyklus wählen, gespeichert wird es als JJJJ-MM-TT.'}</div>
        </>
      )}
    </>
  );
}
export const loading = <div style={css(mu)}>Wird geladen …</div>;
const noCfg = (v: any) => <div style={css(mu)}>{v.error}. Ordner: <span style={css(mono)}>{v.dir}</span></div>;

const tiersOf = (accs: any[]) => { const t: any[][] = []; accs.forEach((a, i) => { const k = a.order ?? 1000 + i; const last = t[t.length - 1]; if (last && (last[0].order ?? -1) === k && a.order !== null) last.push(a); else t.push([a]); }); return t; };

export const REQ_LABEL: Record<string, string> = { coding: 'Coding', reasoning: 'Reasoning', vision: 'Bild', tools: 'Werkzeuge', lang: 'Langer Kontext', gross: 'Groß' };
export function inferReqs(r: any): string[] {
  const t = ((r?.name || '') + ' ' + (r?.desc || '')).toLowerCase().replace(/anderes modell als [^.,;]*/g, ''); const out = new Set<string>(); const has = (rx: RegExp) => rx.test(t);
  if (has(/bild|screenshot|vision|visuell|grafik/)) out.add('vision');
  if (has(/code|test|programm|umsetz|entwickl|implement/)) { out.add('coding'); out.add('tools'); }
  if (has(/plan|eskalat|stärkst|architekt|strateg|entscheid/)) { out.add('reasoning'); out.add('gross'); }
  if (has(/prüf|review|kritik|kontroll|abnahme/)) out.add('reasoning');
  if (has(/steuer|orchestr|werkzeug|ablauf|tool/)) { out.add('tools'); out.add('reasoning'); }
  if (has(/dokument|umfangreich|kontext/)) out.add('lang');
  return [...out];
}
function ReqChips({ reqs, onToggle, note }: { reqs: string[]; onToggle: (k: string) => void; note?: string }) {
  return (
    <div style={css('display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12.5px')}>
      <span style={css('color:var(--mu)')} title="Daraus entstehen die Empfehlungen im Reiter Modelle. Bild ist Pflicht, Werkzeuge ebenfalls, sobald ein Modell sie sicher nicht kann. Die übrigen Anforderungen bringen Punkte, ihr Fehlen kostet Punkte.">Anforderungen:</span>
      {Object.entries(REQ_LABEL).map(([k, n]) => <button key={k} type="button" aria-pressed={reqs.includes(k)} onClick={() => onToggle(k)} style={css('padding:2px 9px;border-radius:999px;font-size:12px;cursor:pointer;border:1px solid ' + (reqs.includes(k) ? 'var(--acc)' : 'var(--bd)') + ';color:' + (reqs.includes(k) ? 'var(--acc)' : 'var(--mu)') + ';background:transparent')}>{reqs.includes(k) ? '✓ ' : ''}{n}</button>)}
      {note && <span style={css('color:var(--mu)')}>{note}</span>}
    </div>
  );
}

export function Roles({ ll, notify, goModels }: { ll: LL; notify: (t: string) => void; goModels: (role: string) => void }) {
  const v = ll.shown;
  const [zg, setZg] = useState<any>(null);
  useEffect(() => { api('/api/zugang').then(setZg).catch(() => {}); }, []);
  const setZugang = (key: string, id: string) => {
    const next: Record<string, string> = { ...(zg?.auswahl || {}) }; if (id) next[key] = id; else delete next[key];
    api('/api/zugang', { body: { auswahl: next } }).then((r: any) => setZg({ ...zg, auswahl: r.auswahl })).catch((e: any) => notify(e.message));
  };
  const [nr, setNr] = useState(''); const [nd, setNd] = useState(''); const [nReq, setNReq] = useState<string[] | null>(null); const [making, setMaking] = useState(false);
  // Ziehen an den Punkten: welcher Zugang einer Rolle hängt gerade am Zeiger, und über welcher Zeile würde er landen
  const dragRef = useRef<{ role: string; from: number } | null>(null);
  const [drag, setDrag] = useState<{ role: string; from: number; at: number | null } | null>(null);
  // Frisch umgestellter Vorrang sofort anzeigen; der Server liefert die Position beim nächsten Laden der Rollen
  const [posLocal, setPosLocal] = useState<Record<string, number>>({});
  if (!v) return loading; if (!v.ok) return noCfg(v);
  const save = (name: string, body: any) => api('/api/llm/role', { method: 'PUT', body: { name, ...body } }).then(() => ll.reload()).catch((e) => notify(e.message));
  const reqOf = (r: any): string[] => r.req ?? inferReqs(r);
  const toggle = (r: any, k: string) => { const cur = reqOf(r); save(r.name, { req: cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k] }); };
  // Vorrang des Abos je Rolle: 0 heißt Abo vor den Zugängen, alles darüber heißt Abo erst, wenn alle Zugänge gescheitert sind.
  // Eine feinere Mischung geht nicht: LiteLLM arbeitet seine Stufen selbst ab, das Abo läuft außerhalb von LiteLLM.
  const aboZuerst = (r: any) => (posLocal[r.name] ?? Number(r.aboPos ?? 0)) <= 0;
  const setAboZuerst = (r: any, zuerst: boolean) => {
    const key = r.aboKey; if (!key || !zg) return;
    const pos = zuerst ? 0 : 1;
    setPosLocal((p) => ({ ...p, [r.name]: pos }));
    api('/api/zugang', { body: { pos: { ...(zg.pos || {}), [key]: pos } } }).then((res: any) => setZg({ ...zg, pos: res.pos })).catch((e: any) => notify(e.message));
  };
  // Rechnet durch, welche Stufen sich ergeben, wenn ein Zugang auf eine andere Stelle wandert.
  // Grundlage sind die bestehenden Stufengruppen: gleich eingestufte Modelle wechseln sich ab.
  // Das gezogene Element bekommt eine eigene Stufe an der Zielstelle, alle anderen rücken nach.
  const stufenPlan = (r: any, from: number, to: number) => {
    const accs = r.accesses;
    const k = (a: any) => a.model + '|' + a.keyEnv;
    const jetzt = new Map<string, number>();
    tiersOf(accs).forEach((g: any[], gi: number) => g.forEach((a: any) => jetzt.set(k(a), gi + 1)));
    if (from === to || from < 0 || to < 0 || from >= accs.length || to >= accs.length) return { jetzt, neu: jetzt, gleich: true };
    const gezogen = k(accs[from]);
    const zielKey = k(accs[to]);
    // Die Gruppen ohne das gezogene Element, leere Gruppen fallen weg
    const gruppen = tiersOf(accs).map((g: any[]) => g.map(k)).map((g: string[]) => g.filter((x: string) => x !== gezogen)).filter((g: string[]) => g.length > 0);
    // Das gezogene Element kommt an die Stelle der Zielzeile, es bildet dort eine eigene Stufe
    let ziel = gruppen.findIndex((g: string[]) => g.includes(zielKey));
    if (ziel < 0) ziel = Math.min(to, gruppen.length);
    // Nach unten gezogen landet das Element hinter der Zielzeile, nach oben davor
    if (to > from) ziel = ziel + 1;
    const mit = [...gruppen]; mit.splice(ziel, 0, [gezogen]);
    const neu = new Map<string, number>();
    mit.forEach((g: string[], gi: number) => g.forEach((x: string) => neu.set(x, gi + 1)));
    const gleich = accs.every((a: any) => jetzt.get(k(a)) === neu.get(k(a)));
    return { jetzt, neu, gleich };
  };
  // Verschiebt einen Zugang an eine andere Stelle. Alle anderen Stufen rücken mit, es bleibt bei fortlaufenden Nummern.
  const reorder = (r: any, from: number, to: number) => {
    const accs = r.accesses;
    if (from === to || from < 0 || to < 0 || from >= accs.length || to >= accs.length) return;
    const plan = stufenPlan(r, from, to);
    if (plan.gleich) { notify('Diese Stelle hat dieselbe Stufe, an der Reihenfolge ändert sich dadurch nichts.'); return; }
    const list = accs.map((a: any) => ({ model: a.model, keyEnv: a.keyEnv, order: plan.neu.get(a.model + '|' + a.keyEnv) || 1 }));
    ll.add({ op: 'access_order', role: r.name, list });
  };
  const short = (m: string) => m.replace(/^openai\//, '');
  const newName = 'rolle-' + nr;
  const nameErr = !nr ? '' : !/^[a-z0-9][a-z0-9-]{0,40}$/.test(nr) ? 'Kleinbuchstaben, Ziffern und Bindestriche, höchstens 41 Zeichen.' : v.roles.some((r: any) => r.name === newName) ? 'Die Rolle ' + nr + ' gibt es schon.' : '';
  const reqNew = nReq ?? inferReqs({ name: newName, desc: nd });
  const create = async () => {
    setMaking(true);
    try { await api('/api/llm/role', { method: 'PUT', body: { name: newName, create: true, desc: nd, req: reqNew } }); await ll.reload(); notify('Rolle ' + nr + ' angelegt, jetzt Modelle hinzufügen'); setNr(''); setNd(''); setNReq(null); goModels(newName); }
    catch (e: any) { notify(e.message); } finally { setMaking(false); }
  };
  return (
    <div style={css('display:flex;flex-direction:column;gap:14px')}>
      <Pending ll={ll} /><div style={css('display:flex;gap:10px;align-items:center;flex-wrap:wrap')}><AutoZuweisen ll={ll} notify={notify} /></div>
      <ProfilEinstellung notify={notify} />
      <div style={css(mu)}>Eine Rolle ist ein Name, den Rezepte oder die App rufen. Darunter stehen die Zugänge, jeweils ein Modell über ein Konto. LiteLLM nimmt die Zugänge der Reihe nach und weicht bei Limit oder Fehler auf die nächste Stufe aus. Zugänge in derselben Stufe wählt LiteLLM nach Antwortzeit. {v.up === false ? 'LiteLLM antwortet gerade nicht, Änderungen lassen sich erst nach dem Start übernehmen.' : ''}</div>
      {[
        { t: 'Rezeptrollen', h: 'Diese Rollen werden von Rezepten oder von der App benutzt. Sie lassen sich ändern, aber nicht entfernen, solange sie benutzt werden.', l: v.roles.filter((r: any) => r.art === 'rezept') },
        { t: 'Freie Rollen', h: 'Kein Rezept und keine App Funktion benutzt diese Rollen. Sie sind für Chats gedacht und lassen sich jederzeit ändern und entfernen.', l: v.roles.filter((r: any) => r.art !== 'rezept') },
      ].map((g) => g.l.length > 0 && (
        <div key={g.t} style={css('display:flex;flex-direction:column;gap:14px')}>
          <div><h3 style={css(h3)}>{g.t}</h3><div style={css(mu)}>{g.h}</div></div>
          {g.l.map((r: any) => {
        const tiers = tiersOf(r.accesses);
        return (
          <section key={r.name} style={css(box)}>
            <div style={css('display:flex;gap:8px;align-items:baseline;flex-wrap:wrap')}>
              <span title={'Technischer Name in LiteLLM: ' + r.name} style={css('font-weight:600;font-size:14px')}>{r.anzeige || r.name}</span>
              {r.empty && (r.aboKey && zg?.auswahl?.[r.aboKey]
                ? <span style={css(mu)}>kein Zugang in LiteLLM, läuft nur über das Abo</span>
                : <span role="status" title="Ohne Zugang und ohne Abo kann ein Lauf mit dieser Rolle nicht antworten. Erlaubt ist es trotzdem." style={css('font-size:12px;font-weight:600;color:var(--err);border:1px solid var(--err);border-radius:5px;padding:1px 7px')}>⚠ weder Zugang noch Abo</span>)}
              {r.mixed && <span title="Die Zugänge dieser Rolle nutzen verschiedene Modelle. Bei einem Ausweichen wechselt mitten in einer Sitzung das Modell." style={css(mu + 'color:var(--warn)')}>gemischte Modelle</span>}
            </div>
            {r.art === 'rezept' && <div style={css(mu)}>Benutzt von {[...(r.rezepte || []), ...(r.app || [])].join(', ')}.</div>}
            <input defaultValue={r.desc} placeholder="Beschreibung der Rolle, zum Beispiel: Schreibt Code und Tests" onBlur={(e) => { if (e.target.value !== r.desc) save(r.name, { desc: e.target.value }); }} style={css(inp + 'width:100%;box-sizing:border-box;margin:6px 0;')} />
            <ReqChips reqs={reqOf(r)} onToggle={(k) => toggle(r, k)} note={r.req ? '' : reqOf(r).length ? 'aus der Beschreibung abgeleitet' : 'nichts ableitbar, Beschreibung ergänzen oder anklicken'} />
            {zg && (() => {
              const key = r.aboKey; const abo: string = key ? (zg.auswahl?.[key] || '') : '';
              const a = abo ? zg.angebote.find((x: any) => x.id === abo) : null; const cl = abo.startsWith('claude') ? zg.claude : null;
              const sp = key ? zg.sperre?.[key] : null;
              const stufeVon: Record<string, number> = {}; tiers.forEach((t, ti) => t.forEach((x: any) => { stufeVon[x.model + '|' + x.keyEnv] = ti; }));
              const gesehen = new Set<number>();
              const zuerst = aboZuerst(r);
              // Waehrend des Ziehens werden die Stufen aller Zeilen so angezeigt, wie sie nach dem Ablegen stehen
              const plan = drag && drag.role === r.name && drag.at !== null ? stufenPlan(r, drag.from, drag.at) : null;
              return (
                <div style={css('border-top:1px solid var(--bd);margin-top:8px;padding-top:6px')}>
                  {key && (
                    <div style={css('margin-bottom:8px')}>
                      <div style={css('display:flex;gap:8px;align-items:center;flex-wrap:wrap')}>
                        <span style={css(mu + 'flex:0 0 auto;width:58px')}>Abo</span>
                        <select aria-label={'Abo Modell für ' + (r.anzeige || r.name)} value={abo} onChange={(e) => setZugang(key, e.target.value)} style={css(inp + 'flex:1;max-width:300px;min-width:0;box-sizing:border-box')}>
                          <option value="">Kein Abo, nur die Zugänge</option>
                          {zg.angebote.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                      </div>
                      {abo && (
                        <div style={css('display:flex;gap:8px;align-items:center;margin-top:6px;flex-wrap:wrap')}>
                          <span style={css(mu + 'flex:0 0 auto;width:58px')}>Zuerst</span>
                          <div role="group" aria-label={'Reihenfolge für ' + (r.anzeige || r.name)} style={css('display:inline-flex;border:1px solid var(--bd);border-radius:8px;overflow:hidden')}>
                            <button disabled={ll.busy} onClick={() => setAboZuerst(r, true)} aria-pressed={zuerst}
                              style={css('border:0;padding:3px 12px;font-size:12.5px;font-weight:600;cursor:pointer;background:' + (zuerst ? 'var(--acc)' : 'transparent') + ';color:' + (zuerst ? 'var(--onacc)' : 'var(--mu)'))}>Abo</button>
                            <button disabled={ll.busy} onClick={() => setAboZuerst(r, false)} aria-pressed={!zuerst}
                              style={css('border:0;border-left:1px solid var(--bd);padding:3px 12px;font-size:12.5px;font-weight:600;cursor:pointer;background:' + (!zuerst ? 'var(--acc)' : 'transparent') + ';color:' + (!zuerst ? 'var(--onacc)' : 'var(--mu)'))}>LiteLLM Zugänge</button>
                          </div>
                        </div>
                      )}
                      <div style={css(mu + 'margin-top:4px')}>
                        {!abo ? 'Ist ein Abo gewählt, lässt sich einstellen, ob es vor oder nach den LiteLLM Zugängen dran ist. Für Direktläufe gilt die Wahl der Rolle Umsetzer.'
                          : (zuerst ? 'Das Abo läuft vor den Zugängen. Bei Limit oder fehlender Anmeldung übernehmen sie, das Abo wird 60 Minuten übergangen.' : 'Das Abo läuft nach den Zugängen: erst wenn LiteLLM alle Stufen ohne Erfolg versucht hat, übernimmt das Abo.')
                          + (a ? ' ' + a.hinweis : '') + (cl && !cl.angemeldet ? ' Die Claude CLI ist noch nicht angemeldet, siehe Reiter Anmeldungen.' : '')}
                      </div>
                      {sp && <div role="status" style={css('margin-top:2px;font-size:12.5px;color:var(--warn)')}>Abo gerade übergangen ({sp.grund}), bis {new Date(sp.bis).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr. <button onClick={() => api('/api/zugang/sperre', { body: { rolle: key } }).then(() => api('/api/zugang').then(setZg)).catch((e: any) => notify(e.message))} style={css(btn + 'padding:1px 8px;font-size:12px;margin-left:6px')} title="Hebt die Sperre auf, die Rolle nutzt dann wieder ihr Abo">Sperre aufheben</button></div>}
                    </div>
                  )}
                  <div style={css(mu + 'margin-bottom:2px')}>Zugänge in dieser Reihenfolge, oben zuerst. Eine Zeile anfassen und auf eine andere Zeile ziehen, oder die Pfeile nutzen.</div>
                  {r.accesses.length === 0 && <div style={css(mu)}>{abo ? 'Kein Zugang in LiteLLM, die Rolle läuft allein über das Abo.' : 'Kein Zugang in LiteLLM. Diese Rolle kann so nicht antworten.'}</div>}
                  {r.accesses.map((acc: any, i: number) => {
                    const kk = acc.model + '|' + acc.keyEnv;
                    const stufe = stufeVon[kk] ?? 0;
                    const erste = !gesehen.has(stufe); gesehen.add(stufe);
                    const stufeNr = (plan && !plan.gleich ? plan.neu.get(kk) : 0) || stufe + 1;
                    const zieht = !!drag && drag.role === r.name && drag.from === i;
                    const drueber = !!drag && drag.role === r.name && drag.from !== i && drag.at === i;
                    return (
                      <div key={acc.model + acc.keyEnv} draggable
                        onDragStart={(e) => { dragRef.current = { role: r.name, from: i }; setDrag({ role: r.name, from: i, at: null }); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); }}
                        onDragEnd={() => { dragRef.current = null; setDrag(null); }}
                        onDragOver={(e) => { const d = dragRef.current; if (!d || d.role !== r.name) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'; if (!drag || drag.at !== i) setDrag({ ...d, at: i }); }}
                        onDrop={(e) => { const d = dragRef.current; if (!d || d.role !== r.name) return; e.preventDefault(); e.stopPropagation(); reorder(r, d.from, i); dragRef.current = null; setDrag(null); }}
                        style={css('display:flex;gap:6px;align-items:flex-start;margin:1px 0;padding:3px 2px;border-radius:8px;cursor:grab;border-top:2px solid ' + (drueber && drag && drag.from > i ? 'var(--acc)' : 'transparent') + ';border-bottom:2px solid ' + (drueber && drag && drag.from < i ? 'var(--acc)' : 'transparent') + ';background:' + (zieht ? 'var(--bg)' : 'transparent') + ';opacity:' + (zieht ? '.55' : '1'))}>
                        <span title="Zeile anfassen und ziehen, um die Stufe zu ändern" aria-hidden="true" style={css('user-select:none;color:var(--mu);font-size:16px;line-height:1;padding:3px 0 0;letter-spacing:-2px;flex:0 0 auto')}>⠿</span>
                        <span style={css(mu + 'flex:0 0 auto;width:62px;padding-top:4px')}>{'Stufe ' + stufeNr + (!plan && erste && (tiers[stufe] || []).length > 1 ? ' · ' + tiers[stufe].length + ' im Wechsel' : '')}</span>
                        <div style={css('flex:1;min-width:0;padding-top:3px')}><span style={css(mono)}>{short(acc.model)}</span><span style={css(mu)}>  über {acc.accountLabel}{acc.rpm ? ', ' + acc.rpm + ' pro Minute' : ''}</span><PaidBadge billing={acc.kosten || (v.accounts.find((x: any) => x.keyEnv === acc.keyEnv) || {}).billing} /></div>
                        <button disabled={ll.busy || i === 0} onClick={() => reorder(r, i, i - 1)} style={css(btn + 'padding:2px 8px;flex:0 0 auto')} aria-label="Nach oben">↑</button>
                        <button disabled={ll.busy || i === r.accesses.length - 1} onClick={() => reorder(r, i, i + 1)} style={css(btn + 'padding:2px 8px;flex:0 0 auto')} aria-label="Nach unten">↓</button>
                        <button disabled={ll.busy} title={r.accesses.length < 2 ? 'Letzter Zugang: erlaubt, die Rolle bleibt dann ohne Zugang stehen und wird markiert' : ''} onClick={() => ll.add({ op: 'access_remove', role: r.name, model: acc.model, keyEnv: acc.keyEnv })} style={css(btn + 'padding:2px 8px;flex:0 0 auto')} aria-label="Entfernen">✕</button>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
            {r.chain.length > 0 && (
              <div style={css('margin-top:6px;padding:8px 10px;border:1px dashed var(--warn);border-radius:8px;font-size:12.5px')}>
                Diese Rolle hat noch eine alte Ausweichkette über eigene Einträge ({r.chain.join(', ')}). <button disabled={ll.busy} onClick={() => ll.add({ op: 'chain_to_accesses', role: r.name })} style={css(btn + 'padding:3px 9px;font-size:12px;')}>In Zugänge umwandeln</button>
              </div>)}
            <div style={css('display:flex;gap:8px;margin-top:10px')}>
              <button onClick={() => goModels(r.name)} title="Öffnet den Katalog mit den Empfehlungen für diese Rolle" style={css(btn + 'padding:4px 10px;font-size:12px;border-color:var(--acc);color:var(--acc);')}>Modelle hinzufügen</button>
              {r.empty
                ? <button onClick={() => { if (window.confirm('Den Entwurf der Rolle ' + (r.anzeige || r.name) + ' verwerfen?')) api('/api/llm/role', { method: 'DELETE', body: { name: r.name } }).then(() => ll.reload()).catch((e) => notify(e.message)); }} style={css(btn + 'padding:4px 10px;font-size:12px;')}>Entwurf verwerfen</button>
                : <button disabled={ll.busy || r.art === 'rezept'} title={r.art === 'rezept' ? r.grund : ''} onClick={() => { if (window.confirm('Die Rolle ' + (r.anzeige || r.name) + ' mit allen Zugängen aus der Konfiguration entfernen?')) ll.add({ op: 'role_remove', name: r.name }); }} style={css(btn + 'padding:4px 10px;font-size:12px;')}>Rolle entfernen</button>}
            </div>
          </section>
        );
      })}
        </div>))}
      <section style={css('border:2px dashed var(--bd);border-radius:12px;background:transparent;padding:16px 18px;')} aria-label="Neue Rolle hinzufügen">
        <h3 style={css(h3 + 'display:flex;align-items:center;gap:8px;font-size:15px')}><span aria-hidden="true" style={css('display:inline-flex;width:22px;height:22px;border-radius:50%;background:var(--acc);color:var(--onacc);align-items:center;justify-content:center;font-size:16px;line-height:1')}>+</span>Neue Rolle hinzufügen</h3>
        <div style={css(mu + 'margin-bottom:10px')}>Name und Beschreibung festlegen. Aus der Beschreibung leitet die App Anforderungen ab, danach richten sich die Empfehlungen im Katalog. Die Rolle entsteht in LiteLLM erst, wenn du den ersten Zugang übernimmst. Damit ein Rezept sie nutzt, muss es den Namen als Modell der Rolle eintragen.</div>
        <div style={css('display:flex;gap:6px;align-items:center')}><input aria-label="Name der Rolle" value={nr} onChange={(e) => setNr(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} placeholder="name" style={css(inp + 'width:220px')} /></div>
        {nameErr && <div role="alert" style={css('margin-top:4px;font-size:12.5px;color:var(--err)')}>{nameErr}</div>}
        <input aria-label="Beschreibung der neuen Rolle" value={nd} onChange={(e) => setNd(e.target.value)} placeholder="Beschreibung, zum Beispiel: Prüft Code auf Fehler und Sicherheitslücken" style={css(inp + 'width:100%;box-sizing:border-box;margin:8px 0;')} />
        <ReqChips reqs={reqNew} onToggle={(k) => setNReq(reqNew.includes(k) ? reqNew.filter((x) => x !== k) : [...reqNew, k])} note={nReq ? '' : reqNew.length ? 'aus der Beschreibung abgeleitet' : 'nichts ableitbar, Beschreibung ergänzen oder anklicken'} />
        <button disabled={!nr || !!nameErr || making} onClick={create} style={css(btn + 'margin-top:12px;' + (!nr || nameErr ? 'opacity:.5;' : 'border-color:var(--acc);color:var(--acc);'))}>{making ? 'Legt an …' : 'Rolle anlegen und Modelle wählen'}</button>
      </section>
      {v.legacy.length > 0 && <section style={css(box)}><h3 style={css(h3)}>Alte Einträge ohne Rolle</h3><div style={css(mu)}>Diese Namen stammen aus früheren Aufbauten und werden von den Agenten nicht genutzt: {v.legacy.join(', ')}. Sie bleiben unangetastet, solange du sie nicht in der Konfigurationsdatei entfernst.</div></section>}
    </div>
  );
}

const PROV_OPT: [string, string][] = [['groq', 'Groq'], ['openrouter', 'OpenRouter'], ['gemini', 'Google Gemini'], ['nvidia_nim', 'NVIDIA NIM'], ['anthropic', 'Anthropic Claude'], ['openai-kompatibel', 'OpenAI kompatibel (mit Adresse)']];

// Verbindung Goose zu LiteLLM: drei Zustände, ein Durchlauftest, Schlüssel bei Bedarf in Goose eintragen.
function Connection({ notify }: { notify: (t: string) => void }) {
  const [c, setC] = useState<any>(null); const [busy, setBusy] = useState(''); const [res, setRes] = useState<any>(null);
  const load = useCallback(() => api('/api/litellm/connection').then(setC).catch((e) => notify(e.message)), [notify]);
  useEffect(() => { load(); }, [load]);
  const dot = (ok: boolean | null) => <span aria-hidden="true" style={css('display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:8px;background:' + (ok === null ? 'var(--bd)' : ok ? 'var(--ok)' : 'var(--err)'))} />;
  const line = (ok: boolean | null, text: string) => <div style={css('font-size:13px;display:flex;align-items:center;padding:2px 0')}>{dot(ok)}{text}</div>;
  const test = () => { setBusy('test'); setRes(null); api('/api/litellm/connection/test', { body: {} }).then(setRes).catch((e) => setRes({ ok: false, error: e.message })).finally(() => setBusy('')); };
  const put = () => { setBusy('put'); api('/api/litellm/connection/goose-key', { body: {} }).then(() => { notify('Schlüssel in Goose eingetragen'); return load(); }).catch((e) => notify(e.message)).finally(() => setBusy('')); };
  return (
    <section style={css(box)}>
      <h3 style={css(h3)}>Verbindung zu LiteLLM</h3>
      <div style={css(mu + 'margin-bottom:8px')}>Goose spricht über den Anbieter custom_litellm mit LiteLLM. Der Master Key wird von der App aus der .env gelesen und nie angezeigt.</div>
      {!c ? <div style={css(mu)}>Prüfe …</div> : <>
        {line(c.envKey, c.envKey ? 'LITELLM_MASTER_KEY steht in der .env' : 'Kein LITELLM_MASTER_KEY in der .env')}
        {line(c.reachable, c.reachable ? 'LiteLLM ist erreichbar' : 'LiteLLM ist nicht erreichbar')}
        {line(c.keyValid, c.keyValid === null ? 'Schlüssel nicht geprüft' : c.keyValid ? 'Der Master Key wird von LiteLLM akzeptiert' : 'LiteLLM lehnt den Master Key ab')}
        {line(c.gooseKey, !c.gooseUp ? 'Goose läuft nicht' : c.gooseKey ? 'Goose hat einen Schlüssel für custom_litellm gespeichert' : 'Goose hat keinen Schlüssel für custom_litellm')}
        <div style={css('display:flex;gap:8px;margin-top:10px;flex-wrap:wrap')}>
          <button style={css(btn)} disabled={!!busy} onClick={test}>{busy === 'test' ? 'Teste …' : 'Test mit Goose'}</button>
          <button style={css(btn)} disabled={!!busy || !c.envKey || !c.gooseUp} onClick={put} title="Schreibt den Master Key aus der .env in Goose. Nur nötig, wenn der Test scheitert.">In Goose eintragen</button>
          <button style={css(btn)} disabled={!!busy} onClick={load}>Neu prüfen</button>
        </div>
        {res && <div role="status" style={css('margin-top:8px;font-size:13px;color:' + (res.ok ? 'var(--ok)' : 'var(--err)'))}>{res.ok ? 'Goose hat über LiteLLM geantwortet' + (res.model ? ' (' + res.model + ')' : '') + ' in ' + (res.ms / 1000).toFixed(1) + ' s.' : 'Der Test ist fehlgeschlagen: ' + (res.error || 'keine normale Antwort') + (/401|Authentication|auth/i.test(res.error || '') ? ' Bei einem 401 ist entweder der Schlüssel in Goose falsch (dann hilft In Goose eintragen) oder der Hochschulzugang antwortet nicht (VPN prüfen).' : '')}</div>}
      </>}
    </section>
  );
}


const M_LAB: Record<string, string> = { req: 'Anfragen', tok: 'Tokens', cost: 'Kosten in Dollar' };
const P_LAB: Record<string, string> = { min: 'pro Minute', hour: 'pro Stunde', day: 'pro Tag', month: 'pro Monat' };
const O_LAB: Record<string, [string, string]> = { auto: ['automatisch', 'var(--ok)'], vorgabe: ['Vorgabe', 'var(--mu)'], eigen: ['eigene Angabe', 'var(--acc)'] };
const HAS_DEFAULTS = ['openrouter', 'groq', 'gemini', 'nvidia_nim']; const HAS_FETCH = ['openrouter', 'groq'];
export const fmtUse = (x: number, m: string) => (m === 'cost' ? '$' + (x >= 0.01 ? x.toFixed(2) : x.toFixed(4)) : Math.round(x).toLocaleString('de-DE'));
// Preise von Hand je 1 Mio. Tokens: oeffnet sich am Badge einer Kostenzeile, damit die Dollar-Betraege mit eigenen Preisen rechnen.
function PreisPanel({ env, model, limit, reload, notify, onClose }: { env: string; model: string; limit?: number; reload: () => Promise<void>; notify: (t: string) => void; onClose: () => void }) {
  const [mod, setMod] = useState(model);
  const [pin, setPin] = useState(''); const [pout, setPout] = useState('');
  const [lim, setLim] = useState(limit && limit > 0 ? String(limit) : '');
  const [fehler, setFehler] = useState(''); const [busy, setBusy] = useState(false);
  // Nur positive Dezimalzahlen mit Punkt, wie der Server sie annimmt.
  const zahl = (s: string) => /^\d+(\.\d+)?$/.test(s.trim()) && Number(s.trim()) > 0;
  const speichern = async () => {
    const m = mod.trim();
    if (!m) { setFehler('Bitte das Modell angeben, für das die Preise gelten.'); return; }
    if (!zahl(pin)) { setFehler('Input-Preis muss eine positive Zahl sein, zum Beispiel 0.15.'); return; }
    if (!zahl(pout)) { setFehler('Output-Preis muss eine positive Zahl sein, zum Beispiel 0.6.'); return; }
    if (lim.trim() && !zahl(lim)) { setFehler('Das monatliche Limit muss eine positive Zahl sein oder leer bleiben.'); return; }
    setFehler(''); setBusy(true);
    try {
      await api('/api/llm/price', { method: 'PUT', body: { keyEnv: env, model: m, pin: pin.trim(), pout: pout.trim(), limit: lim.trim() || undefined } });
      await reload(); notify('Preise für ' + m + ' gespeichert, die Beträge rechnen neu'); onClose();
    } catch (e: any) { setFehler(e.message); } finally { setBusy(false); }
  };
  const feld = 'display:flex;flex-direction:column;gap:2px;font-size:11.5px;color:var(--mu)';
  return (
    <div role="dialog" aria-label="Preise je 1 Mio. Tokens" style={css('position:absolute;top:calc(100% + 6px);left:0;z-index:40;width:252px;background:var(--pan2);border:1px solid var(--bd);border-radius:8px;padding:10px;box-shadow:0 8px 24px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:7px;text-align:left;font-weight:400')}>
      <div style={css('font-size:12px;font-weight:600;color:var(--tx)')}>Preise je 1 Mio. Tokens</div>
      {!model && <label style={css(feld)}>Modell<input aria-label="Modell für den Preis" value={mod} onChange={(e) => setMod(e.target.value)} placeholder="z. B. openai/gpt-4o-mini" style={css(inp + 'font-size:12px')} /></label>}
      <label style={css(feld)}>Input-Preis ($/1M)<input aria-label="Input-Preis in Dollar je 1 Mio. Tokens" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="0.15" style={css(inp + 'font-size:12px')} /></label>
      <label style={css(feld)}>Output-Preis ($/1M)<input aria-label="Output-Preis in Dollar je 1 Mio. Tokens" value={pout} onChange={(e) => setPout(e.target.value)} placeholder="0.6" style={css(inp + 'font-size:12px')} /></label>
      <label style={css(feld)}>Monatliches Limit ($/Monat, optional)<input aria-label="Monatliches Limit in Dollar" value={lim} onChange={(e) => setLim(e.target.value)} placeholder="leer lassen für kein Limit" style={css(inp + 'font-size:12px')} /></label>
      {fehler && <div role="alert" style={css('font-size:11.5px;color:var(--err)')}>{fehler}</div>}
      <div style={css('display:flex;gap:6px;justify-content:flex-end')}>
        <button onClick={onClose} style={css(btn + 'padding:3px 9px;font-size:12px')}>Abbrechen</button>
        <button disabled={busy} onClick={speichern} style={css(btn + 'padding:3px 9px;font-size:12px;border-color:var(--acc);color:var(--acc);' + (busy ? 'opacity:.5;' : ''))}>{busy ? 'Speichert …' : 'Speichern'}</button>
      </div>
      <div style={css('font-size:11px;color:var(--mu)')}>Die Preise gelten für {model || 'das angegebene Modell'} und überschreiben die Liste des Anbieters.</div>
    </div>
  );
}

// Badge an einer Kostenzeile: Hover mit kurzer Verzögerung oder Klick öffnet das Preisfenster, Escape oder Klick daneben schließt es.
function PreisBadge({ env, model, limit, titel, farbe, text, reload, notify }: { env: string; model: string; limit?: number; titel: string; farbe: string; text: string; reload: () => Promise<void>; notify: (t: string) => void }) {
  const [offen, setOffen] = useState(false);
  const wrap = useRef<HTMLSpanElement | null>(null);
  const timer = useRef<any>(null);
  const zu = useCallback(() => setOffen(false), []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => {
    if (!offen) return;
    const onDoc = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOffen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOffen(false); };
    document.addEventListener('mousedown', onDoc); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [offen]);
  const auf = () => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setOffen(true), 350); };
  const weg = () => { if (timer.current) clearTimeout(timer.current); };
  return (
    <span ref={wrap} style={css('position:relative;display:inline-block')} onMouseEnter={auf} onMouseLeave={weg}>
      <span role="button" tabIndex={0} aria-expanded={offen} title={titel + ' Klicken oder kurz verweilen, um eigene Preise je 1 Mio. Tokens einzutragen.'} onClick={() => setOffen(!offen)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOffen(!offen); } }} style={css('font-size:11px;border:1px solid ' + farbe + ';color:' + farbe + ';border-radius:10px;padding:0 7px;cursor:pointer')}>{text}</span>
      {offen && <PreisPanel env={env} model={model} limit={limit} reload={reload} notify={notify} onClose={zu} />}
    </span>
  );
}

export function LimitsEdit({ a, upd, run, busy, notify, usedOf, rpmUsed, reload }: { a: any; upd: (b: any) => void; run: (tag: string, fn: () => Promise<any>, ok?: string) => Promise<void>; busy: string; notify: (t: string) => void; usedOf?: (l: any) => number; rpmUsed?: number; reload: () => Promise<void> }) {
  const list: any[] = a.limits || []; const env: string = a.keyEnv;
  const [n, setN] = useState<any>({ measure: 'req', period: 'day', value: '', scope: 'konto', model: '', block: false });
  const [fm, setFm] = useState('');
  const save = (l: any[], ok?: string) => run('l' + env, () => api('/api/llm/limits', { method: 'PUT', body: { keyEnv: env, limits: l } }), ok);
  const toggleBlock = (i: number, block: boolean) => save(list.map((x, j) => (j === i ? { ...x, block } : x)));
  const edit = (i: number, patch: any) => save(list.map((x, j) => (j === i ? { ...x, ...patch, origin: 'eigen', note: undefined, at: undefined } : x)));
  const sel = css(inp + 'padding:2px 4px;font-size:12px');
  const live = a.live;
  return (
    <div style={css('margin-top:8px;border:1px solid var(--bd);border-radius:8px;padding:8px 10px')}>
      <div style={css('font-size:12.5px;font-weight:600;margin-bottom:4px')}>Limits</div>
      <div style={css('display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12.5px;padding:3px 0')}>
        <input type="number" aria-label="Anfragen pro Minute je Zugang" defaultValue={a.rpm || ''} onBlur={(e) => { if (Number(e.target.value || 0) !== (a.rpm || 0)) upd({ rpm: e.target.value }); }} style={css(inp + 'width:84px')} />
        <span>Anfragen pro Minute, je Zugang</span>{rpmUsed !== undefined && <span style={css(mu)}>in der letzten Minute über dieses Konto: {rpmUsed}</span>}<span title="Steht als rpm in der LiteLLM Konfiguration. Der Router beachtet sie bei der Wahl des Zugangs." style={css('font-size:11px;color:var(--mu);border:1px solid var(--bd);border-radius:10px;padding:0 7px')}>Konfiguration</span>
      </div>
      {list.map((l, i) => (
        <div key={l.id + ':' + l.value + l.origin} style={css('display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12.5px;padding:3px 0;border-top:1px dashed var(--bd)')}>
          <input type="number" aria-label="Wert" defaultValue={l.value} min="0" onBlur={(e) => { const v = Number(e.target.value); if (v > 0 && v !== l.value) edit(i, { value: v }); }} style={css(inp + 'width:84px')} />
          <span>{M_LAB[l.measure]} {P_LAB[l.period]}</span>
          <select aria-label="Geltung" value={l.scope} onChange={(e) => edit(i, { scope: e.target.value, model: e.target.value === 'konto' ? undefined : l.model })} style={sel}><option value="konto">je Konto</option><option value="modell">je Modell</option></select>
          {l.scope === 'modell' && <input aria-label="Modell" placeholder="alle Modelle" defaultValue={l.model || ''} onBlur={(e) => { if ((e.target.value || '') !== (l.model || '')) edit(i, { model: e.target.value.trim() || undefined }); }} style={css(inp + 'width:150px;font-size:12px')} />}
          {usedOf && (() => { const x = usedOf(l); const p = x / l.value; const c = p >= 1 ? 'var(--err)' : p >= 0.8 ? '#d9a441' : 'var(--ok)'; return <span title={'Verbrauch im aktuellen Zeitraum (UTC), aus dem Protokoll von LiteLLM'} style={css('display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:' + c)}>bisher {fmtUse(x, l.measure)} ({Math.round(p * 100)} %)<span style={css('display:inline-block;width:46px;height:5px;border-radius:3px;background:var(--bd);overflow:hidden')}><span style={css('display:block;height:100%;width:' + Math.min(100, p * 100) + '%;background:' + c)} /></span></span>; })()}
          <label title={l.measure === 'cost' ? 'Kostenlimits sperren den Zugang standardmäßig, sobald sie erreicht sind. Entfernst du das Häkchen, wird nur angezeigt.' : 'Ist das Limit erreicht, nimmt LiteLLM diesen Zugang aus der Auswahl, bis der Zeitraum endet. Die Rolle fällt auf die nächste Stufe zurück, hat sie keine, antwortet sie mit einem Fehler.'} style={css('display:inline-flex;align-items:center;gap:4px;font-size:11.5px;color:var(--mu);cursor:pointer')}><input type="checkbox" checked={l.measure === 'cost' ? l.block !== false : !!l.block} onChange={(e) => toggleBlock(i, e.target.checked)} />bei Erreichen sperren</label>
          {l.measure === 'cost' && l.period === 'month'
            ? <PreisBadge env={env} model={l.scope === 'modell' ? String(l.model || '') : ''} limit={l.value} titel={(l.note || '') + (l.at ? ' Stand ' + new Date(l.at).toLocaleDateString('de-DE') + '.' : '')} farbe={O_LAB[l.origin][1]} text={O_LAB[l.origin][0]} reload={reload} notify={notify} />
            : <span title={(l.note || '') + (l.at ? ' Stand ' + new Date(l.at).toLocaleDateString('de-DE') + '.' : '')} style={css('font-size:11px;border:1px solid ' + O_LAB[l.origin][1] + ';color:' + O_LAB[l.origin][1] + ';border-radius:10px;padding:0 7px')}>{O_LAB[l.origin][0]}</span>}
          <button aria-label="Limit entfernen" onClick={() => save(list.filter((_, j) => j !== i))} style={css(btn + 'padding:0 7px;font-size:12px')}>×</button>
        </div>
      ))}
      <div style={css('display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12.5px;margin-top:6px;padding-top:6px;border-top:1px dashed var(--bd)')}>
        <input type="number" aria-label="Neuer Wert" placeholder="Wert" min="0" value={n.value} onChange={(e) => setN({ ...n, value: e.target.value })} style={css(inp + 'width:84px')} />
        <select aria-label="Maß" value={n.measure} onChange={(e) => setN({ ...n, measure: e.target.value })} style={sel}>{Object.entries(M_LAB).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        <select aria-label="Zeitraum" value={n.period} onChange={(e) => setN({ ...n, period: e.target.value })} style={sel}>{Object.entries(P_LAB).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        <select aria-label="Geltung" value={n.scope} onChange={(e) => setN({ ...n, scope: e.target.value })} style={sel}><option value="konto">je Konto</option><option value="modell">je Modell</option></select>
        {n.scope === 'modell' && <input aria-label="Modell" placeholder="alle Modelle" value={n.model} onChange={(e) => setN({ ...n, model: e.target.value })} style={css(inp + 'width:150px;font-size:12px')} />}
        {n.measure !== 'cost' && <label style={css('display:inline-flex;align-items:center;gap:4px;font-size:11.5px;color:var(--mu);cursor:pointer')}><input type="checkbox" checked={n.block} onChange={(e) => setN({ ...n, block: e.target.checked })} />bei Erreichen sperren</label>}
        <button disabled={!!busy || !(Number(n.value) > 0)} onClick={() => { save([...list, { measure: n.measure, period: n.period, value: Number(n.value), scope: n.scope, model: n.scope === 'modell' && n.model.trim() ? n.model.trim() : undefined, origin: 'eigen', block: n.measure === 'cost' ? true : !!n.block }]); setN({ ...n, value: '' }); }} style={css(btn + 'padding:3px 9px;font-size:12px;' + (!(Number(n.value) > 0) ? 'opacity:.45;' : ''))}>Hinzufügen</button>
      </div>
      <div style={css('display:flex;gap:6px;flex-wrap:wrap;margin-top:8px')}>
        {HAS_FETCH.includes(a.provider) && <button disabled={!!busy} title={a.provider === 'groq' ? 'Ein kleiner Aufruf mit einem Token Antwort, er zählt als eine Anfrage.' : 'Fragt die Auskunft zum Schlüssel ab, das kostet keine Anfrage.'} onClick={() => run('f' + env, async () => { const r = await api('/api/llm/limits/fetch', { body: { keyEnv: env, model: a.provider === 'groq' && fm.trim() ? fm.trim() : undefined } }); notify(r.found + ' Limits vom Anbieter übernommen'); })} style={css(btn + 'padding:3px 9px;font-size:12px;')}>{busy === 'f' + env ? 'Ruft ab …' : 'Limits beim Anbieter abrufen'}</button>}
        {a.provider === 'groq' && <input aria-label="Modell für den Abruf" placeholder="Modell für den Abruf (leer: automatisch)" value={fm} onChange={(e) => setFm(e.target.value)} style={css(inp + 'width:230px;font-size:12px')} />}
        {HAS_DEFAULTS.includes(a.provider) && <button disabled={!!busy} title="Ergänzt Werte aus meinem Kenntnisstand, nicht gegen die Anbieterseite geprüft. Bestehende Angaben bleiben." onClick={() => run('d' + env, async () => { const r = await api('/api/llm/limits/defaults', { body: { keyEnv: env } }); notify((r.added ? r.added + ' Vorgabe eingetragen. ' : 'Nichts zu ergänzen. ') + r.note); })} style={css(btn + 'padding:3px 9px;font-size:12px;')}>Vorgaben einsetzen</button>}
      </div>
      {live && <div style={css(mu + 'margin-top:6px')}>{liveZeile(live)}</div>}
    </div>
  );
}

// Eigenes Feld für den Claude Schlüssel von Anthropic: prüfen, speichern, ersetzen.
// Der Schlüssel steht danach in der .env des LiteLLM Ordners, die Modelle erscheinen im Reiter Modelle.
function ClaudeKey({ ll, notify }: { ll: LL; notify: (t: string) => void }) {
  const v = ll.shown; const [wert, setWert] = useState(''); const [busy, setBusy] = useState(''); const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null);
  const konto = (v?.accounts || []).find((a: any) => a.provider === 'anthropic');
  const env = konto?.keyEnv || 'ANTHROPIC_API_KEY';
  const vorhanden = (v?.envNames || []).includes(env);
  const pruefen = async () => { setBusy('p'); setMeldung(null); try { const r: any = await api('/api/llm/key/test', { body: { provider: 'anthropic', value: wert.trim() } }); setMeldung({ art: 'ok', text: 'Der Schlüssel gilt, Anthropic zeigt ' + r.count + ' Modelle.' }); } catch (e: any) { setMeldung({ art: 'fehler', text: e.message }); } finally { setBusy(''); } };
  const speichern = async () => {
    setBusy('s'); setMeldung(null);
    try {
      if (vorhanden) await api('/api/llm/key', { method: 'PUT', body: { keyEnv: env, value: wert.trim() } });
      else await api('/api/llm/key', { body: { provider: 'anthropic', keyEnv: env, value: wert.trim(), label: 'Claude (Anthropic)', billing: 'bezahlt' } });
      setWert(''); notify(vorhanden ? 'Claude Schlüssel ersetzt, LiteLLM läuft neu' : 'Claude Schlüssel gespeichert, LiteLLM läuft neu'); await ll.reload();
    } catch (e: any) { setMeldung({ art: 'fehler', text: e.message }); } finally { setBusy(''); }
  };
  const can = !!wert.trim() && !busy;
  return (
    <section style={css(box)} aria-label="Claude API Key">
      <h3 style={css(h3)}>Claude API Key (Anthropic)</h3>
      <div style={css(mu + 'margin-bottom:10px')}>Eigener Zugang zu den Claude Modellen von Anthropic, ohne Umweg über einen anderen Anbieter. Der Schlüssel steht danach in der .env des LiteLLM Ordners, die Modelle erscheinen im Reiter Modelle und lassen sich dort einer Rolle zuweisen. Anthropic rechnet nach Verbrauch ab.</div>
      {konto && <div style={css(mu + 'margin-bottom:8px')}>Gespeichert als <span style={css(mono)}>{konto.keyEnv}</span>, Katalog: {konto.catalogCount ? konto.catalogCount + ' Modelle' + (konto.catalogAt ? ' vom ' + new Date(konto.catalogAt).toLocaleString('de-DE') : '') : 'noch nicht abgerufen'}{konto.catalogError ? ', Fehler: ' + konto.catalogError : ''}</div>}
      <div style={css('display:flex;gap:8px;flex-wrap:wrap;align-items:center')}>
        <input type="password" autoComplete="off" aria-label="Claude API Key" placeholder={konto ? 'Neuen Schlüssel einfügen, um zu ersetzen' : 'sk-ant-...'} value={wert} onChange={(e) => { setWert(e.target.value.trim()); setMeldung(null); }} style={css(inp + 'flex:1;min-width:240px')} />
        <button disabled={!can} onClick={pruefen} style={css(btn + (!can ? 'opacity:.45;' : ''))}>{busy === 'p' ? 'Prüft …' : 'Prüfen'}</button>
        <button disabled={!can} onClick={speichern} style={css(btn + (!can ? 'opacity:.45;' : 'background:var(--acc);color:var(--onacc);border-color:var(--acc);'))}>{busy === 's' ? 'LiteLLM wird neu erstellt …' : konto ? 'Schlüssel ersetzen' : 'Schlüssel speichern'}</button>
      </div>
      {meldung && <div role={meldung.art === 'fehler' ? 'alert' : 'status'} style={css('margin-top:8px;font-size:12.5px;color:' + (meldung.art === 'fehler' ? 'var(--err)' : 'var(--tx)'))}>{meldung.text}</div>}
    </section>
  );
}

export function Accounts({ ll, notify }: { ll: LL; notify: (t: string) => void }) {
  const v = ll.shown; const [busy, setBusy] = useState(''); const [adv, setAdv] = useState(false); const [f, setF] = useState<any>({ provider: 'groq', keyEnv: '', value: '', label: '', apiBase: '', limitKind: 'unbekannt', billing: 'frei', amount: '', currency: 'USD', expires: '', cycleStart: '' });
  if (!v) return loading; if (!v.ok) return noCfg(v);
  const run = async (tag: string, fn: () => Promise<any>, ok?: string) => { setBusy(tag); try { await fn(); if (ok) notify(ok); await ll.reload(); } catch (e: any) { notify(e.message); } finally { setBusy(''); } };
  const upd = (env: string, b: any) => api('/api/llm/account', { method: 'PUT', body: { keyEnv: env, ...b } }).then(() => ll.reload()).catch((e) => notify(e.message));
  const replace = (env: string) => { const val = window.prompt('Neuen Schlüssel für ' + env + ' einfügen. LiteLLM wird danach neu erstellt, das dauert etwa eine Minute.'); if (val) run('k' + env, () => api('/api/llm/key', { method: 'PUT', body: { keyEnv: env, value: val.trim() } }), 'Schlüssel ersetzt, LiteLLM läuft neu'); };
  const drop = (env: string) => { if (window.confirm(env + ' aus der .env löschen? LiteLLM wird danach neu erstellt.')) run('k' + env, () => api('/api/llm/key', { method: 'DELETE', body: { keyEnv: env } }), 'Schlüssel entfernt'); };
  const BASE: Record<string, string> = { groq: 'GROQ_API_KEY', openrouter: 'OPENROUTER_API_KEY', gemini: 'GEMINI_API_KEY', nvidia_nim: 'NVIDIA_NIM_API_KEY', anthropic: 'ANTHROPIC_API_KEY' };
  const taken: string[] = v.envNames || [];
  const baseName = f.provider === 'openai-kompatibel' ? ((() => { try { const p = new URL(f.apiBase).hostname.split('.'); return (p.length > 1 ? p[p.length - 2] : p[0]).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'CUSTOM'; } catch { return 'CUSTOM'; } })() + '_API_KEY') : BASE[f.provider];
  const suggest = (() => { if (!taken.includes(baseName)) return baseName; for (let i = 2; i < 100; i++) if (!taken.includes(baseName + '_' + i)) return baseName + '_' + i; return baseName; })();
  const name: string = f.keyEnv || suggest;
  const nameErr = !/^[A-Z][A-Z0-9_]{2,60}$/.test(name) ? 'Nur Großbuchstaben, Ziffern und Unterstriche, mindestens drei Zeichen.' : !/KEY|TOKEN/.test(name) ? 'Der Name muss KEY oder TOKEN enthalten.' : /MASTER|SECRET|JWT|CREDS|MEILI|SESSION/.test(name) ? 'Dieser Name ist für andere Zwecke reserviert.' : taken.includes(name) ? name + ' gibt es schon in der .env.' : '';
  const add = () => {
    if ((f.billing === 'bezahlt' || f.billing === 'guthaben' || f.billing === 'guthaben-monatlich') && !window.confirm((f.billing === 'guthaben' ? 'Konto mit Guthaben: Das Guthaben erneuert sich nicht, die App schätzt den Verbrauch aus den Aufrufen über LiteLLM und sperrt den Zugang bei 100 Prozent.' : 'Kostenpflichtiges Konto: Der Anbieter rechnet Nutzung über diesen Schlüssel ab. Ein Kostenlimit trägst du danach im Reiter Limits und Kosten ein, es sperrt den Zugang bei Erreichen.') + ' Trotzdem speichern?')) return;
    return run('add', async () => { await api('/api/llm/key', { body: { ...f, keyEnv: name, credit: { amount: f.amount === '' ? 0 : Number(f.amount), currency: f.currency, expires: f.expires, cycleStart: f.cycleStart } } }); setF({ provider: f.provider, keyEnv: '', value: '', label: '', apiBase: '', limitKind: 'unbekannt', billing: 'frei', amount: '', currency: 'USD', expires: '', cycleStart: '' }); setAdv(false); }, 'Schlüssel gespeichert, LiteLLM läuft neu');
  };
  const can = !nameErr && f.value && (f.provider !== 'openai-kompatibel' || f.apiBase) && (f.billing !== 'guthaben-monatlich' || !!f.cycleStart);
  return (
    <div style={css('display:flex;flex-direction:column;gap:14px')}>
      <Connection notify={notify} />
      <ClaudeKey ll={ll} notify={notify} />
      <div style={css(mu)}>Ein Konto ist ein Schlüssel bei einem Anbieter. Hat ein Anbieter mehrere Schlüssel, bilden sie eine Gruppe, die Summe zeigt die eingetragenen Limits. Abrechnung, Limits und Verbrauch stehen im Reiter Limits und Kosten. Schlüsselwerte stehen nur in der .env und werden nie angezeigt.</div>
      {v.providers.map((g: any) => (
        <section key={g.id} style={css(box)}>
          <div style={css('display:flex;gap:10px;align-items:baseline;flex-wrap:wrap')}><h3 style={css(h3 + 'margin:0')}>{g.label}</h3><span style={css(mu)}>{g.accounts.length} Schlüssel, eingetragene Limits zusammen {g.rpmSum || 'keine'}{g.rpmSum ? ' pro Minute' : ''}</span></div>
          {g.accounts.map((env: string) => { const a = v.accounts.find((x: any) => x.keyEnv === env); return (
            <div key={env} style={css('border-top:1px solid var(--bd);margin-top:8px;padding-top:8px')}>
              <div style={css('display:flex;gap:8px;align-items:center;flex-wrap:wrap')}>
                <input defaultValue={a.label} onBlur={(e) => { if (e.target.value !== a.label) upd(env, { label: e.target.value }); }} style={css(inp + 'width:180px')} aria-label="Name des Kontos" />
                <span style={css(mono + 'color:var(--mu)')}>{env}</span><PaidBadge billing={a.billing} />
              </div>
              <div style={css(mu + 'margin-top:4px')}>Genutzt von: {a.roles.length ? a.roles.join(', ') : 'keiner Rolle'}{a.legacyUses ? ', ' + a.legacyUses + ' alten Einträgen' : ''}. Katalog: {a.catalogCount ? a.catalogCount + ' Modelle' + (a.catalogAt ? ' vom ' + new Date(a.catalogAt).toLocaleString('de-DE') : '') : 'noch nicht abgerufen'}{a.catalogError ? ', Fehler: ' + a.catalogError : ''}</div>
              <div style={css('display:flex;gap:6px;margin-top:6px')}>
                <button disabled={!!busy} onClick={() => run('c' + env, () => api('/api/llm/catalog/refresh', { body: { keyEnv: env } }))} style={css(btn + 'padding:3px 9px;font-size:12px;')}>{busy === 'c' + env ? 'Ruft ab …' : 'Katalog aktualisieren'}</button>
                <button disabled={!!busy} onClick={() => replace(env)} style={css(btn + 'padding:3px 9px;font-size:12px;')}>Schlüssel ersetzen</button>
                <button disabled={!!busy || a.used > 0} title={a.used ? 'Wird noch genutzt' : ''} onClick={() => drop(env)} style={css(btn + 'padding:3px 9px;font-size:12px;' + (a.used ? 'opacity:.45;' : ''))}>Entfernen</button>
              </div>
            </div>); })}
        </section>
      ))}
      <section style={css('border:2px dashed var(--bd);border-radius:12px;background:transparent;padding:16px 18px;')} aria-label="Neues Konto hinzufügen">
        <h3 style={css(h3 + 'display:flex;align-items:center;gap:8px;font-size:15px')}><span aria-hidden="true" style={css('display:inline-flex;width:22px;height:22px;border-radius:50%;background:var(--acc);color:var(--onacc);align-items:center;justify-content:center;font-size:16px;line-height:1')}>+</span>Neues Konto hinzufügen</h3>
        <div style={css(mu + 'margin-bottom:10px')}>Anbieter wählen, Schlüssel einfügen, fertig. Den Variablennamen vergibt die App selbst. Der Schlüssel kommt in die .env des LiteLLM Ordners (vorher entsteht eine Sicherung), danach wird der Container neu erstellt, das dauert etwa eine Minute.</div>
        <div style={css('display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px')}>
          <select aria-label="Anbieter" value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value, keyEnv: '' })} style={css(inp)}>{PROV_OPT.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
          <input type="password" autoComplete="off" aria-label="Schlüssel" placeholder="Schlüssel einfügen" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value.trim() })} style={css(inp)} />
          {f.provider === 'openai-kompatibel' && <input aria-label="Adresse" placeholder="Adresse, z. B. https://host/api" value={f.apiBase} onChange={(e) => setF({ ...f, apiBase: e.target.value })} style={css(inp)} />}
        </div>
        <div style={css('display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px;font-size:13px')}>
          <label>Abrechnung <select value={f.billing} onChange={(e) => setF({ ...f, billing: e.target.value })} style={css(inp)}>{BILL_OPT.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          {f.billing === 'guthaben' && <><label>Startbetrag <input type="number" min="0" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} style={css(inp + 'width:90px')} /></label><select aria-label="Währung" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} style={css(inp)}><option>USD</option><option>EUR</option><option>CHF</option></select><label>Läuft ab <input type="date" value={f.expires} onChange={(e) => setF({ ...f, expires: e.target.value })} style={css(inp)} /></label></>}{f.billing === 'guthaben-monatlich' && <><label>Startdatum <input type="date" required value={f.cycleStart} onChange={(e) => setF({ ...f, cycleStart: e.target.value })} style={css(inp)} /></label><span style={css(mu)}>{f.cycleStart ? 'Anzeige ' + dmy(f.cycleStart) : 'Pflichtfeld'}</span></>}
        </div>
        {f.billing !== 'frei' && <div style={css('margin-top:6px;padding:6px 10px;border:1px solid ' + BILL[f.billing][1] + ';border-radius:8px;font-size:12.5px;color:' + BILL[f.billing][1])}>{BILL[f.billing][2]}. {f.billing === 'abo' ? 'Das Kontingent des Abos kennt die App noch nicht, sie warnt nicht vor dem Ende.' : 'Jeder neue Zugang mit diesem Konto verlangt eine Bestätigung. Ein Kostenlimit trägst du danach im Reiter Limits und Kosten ein.'}</div>}
        <div style={css('margin-top:8px;font-size:12.5px;color:var(--mu)')}>Variablenname: <span style={css(mono)}>{name}</span>{!f.keyEnv ? ' (automatisch)' : ''}</div>
        {nameErr && <div role="alert" style={css('margin-top:4px;font-size:12.5px;color:var(--err)')}>{nameErr}</div>}
        <button onClick={() => setAdv(!adv)} aria-expanded={adv} style={css('margin-top:8px;padding:0;border:0;background:transparent;color:var(--mu);cursor:pointer;font-size:12.5px;text-decoration:underline')}>{adv ? 'Erweitert ausblenden' : 'Erweitert'}</button>
        {adv && (
          <div style={css('display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;margin-top:8px')}>
            <input aria-label="Variablenname" placeholder={'Variablenname, Vorschlag ' + suggest} value={f.keyEnv} onChange={(e) => setF({ ...f, keyEnv: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })} style={css(inp)} />
            <input aria-label="Anzeigename" placeholder="Anzeigename (optional)" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} style={css(inp)} />
          </div>
        )}
        <div style={css('margin-top:12px')}><button disabled={!can || !!busy} onClick={add} style={css(btn + (!can || busy ? 'opacity:.45;' : 'background:var(--acc);color:var(--onacc);border-color:var(--acc);'))}>{busy === 'add' ? 'LiteLLM wird neu erstellt …' : 'Konto speichern'}</button></div>
      </section>
    </div>
  );
}

// Tarif des Copilot Abos: im Studentenplan nur automatische Modellwahl (laut GitHub seit 24.06.2026), im Plan Pro wählbare Modelle
function CopilotTarif({ notify }: { notify: (t: string) => void }) {
  const [t, setT] = useState<string>('');
  useEffect(() => { api('/api/zugang').then((r: any) => setT(r.copilotTarif || 'student')).catch(() => {}); }, []);
  const set = (v: string) => api('/api/zugang').then((r: any) => api('/api/zugang', { body: { auswahl: r.auswahl, copilotTarif: v } })).then((r: any) => { setT(r.copilotTarif); notify('Copilot Tarif gespeichert. Der Katalog zeigt jetzt ' + (r.copilotTarif === 'student' ? 'nur die automatische Modellwahl.' : 'die wählbaren Modelle.')); }).catch((e: any) => notify(e.message));
  if (!t) return null;
  return (
    <label style={css('display:flex;gap:8px;align-items:center;margin-top:10px;font-size:13px')}>
      Copilot Tarif
      <select value={t} onChange={(e) => set(e.target.value)} style={css(inp + 'padding:4px 8px;font-size:13px')}>
        <option value="student">Student oder Free (nur Auto)</option>
        <option value="pro">Pro (Modelle wählbar)</option>
      </select>
    </label>
  );
}

export function Providers({ notify }: { notify: (t: string) => void }) {
  const [d, setD] = useState<any>(null);
  const [login, setLogin] = useState<any>(null);
  const timer = useRef<any>(null);
  const load = useCallback(() => api('/api/providers').then((r) => { setD(r); setLogin(r.login); }).catch((e) => notify(e.message)), [notify]);
  useEffect(() => { load(); return () => clearInterval(timer.current); }, [load]);
  const [cliBusy, setCliBusy] = useState('');
  const cliLogin = async (which: string) => {
    try {
      await api('/api/providers/cli-login', { body: { cli: which } }); setCliBusy(which); clearInterval(timer.current); let n = 0;
      timer.current = setInterval(async () => { n++; const x = await api('/api/providers').catch(() => null); if (x) setD(x); if ((x && x.cli?.[which]?.angemeldet) || n > 60) { clearInterval(timer.current); setCliBusy(''); } }, 3000);
    } catch (e: any) { notify(e.message); }
  };
  const start = async () => {
    try {
      const r = await api('/api/providers/copilot/login', { body: {} }); setLogin(r.login);
      clearInterval(timer.current);
      timer.current = setInterval(async () => { const x = await api('/api/providers/login').catch(() => null); if (!x) return; setLogin(x.login); if (x.login.status !== 'wait') { clearInterval(timer.current); load(); } }, 2000);
    } catch (e: any) { notify(e.message); }
  };
  if (!d) return loading;
  return (
    <div style={css('display:flex;flex-direction:column;gap:14px')}>
      <section style={css(box)}>
        <h3 style={css(h3)}>Anbieter und Konten in Goose</h3>
        <div style={css(mu + 'margin-bottom:10px')}>{d.configuredCount} Anbieter sind in Goose eingerichtet. Unten stehen die Abo und Konto Anbieter. Rollen laufen weiter über LiteLLM, solange im Reiter Rollen kein Abo Modell gewählt ist. Der Verbrauch der Kontingente ist nur auf der Seite des Anbieters sichtbar, die App kann ihn nicht auslesen.</div>
        {d.interesting.map((p: any) => (
          <div key={p.id} style={css('border-top:1px solid var(--bd);padding:8px 0;display:flex;gap:10px;align-items:flex-start')}>
            <div style={css('flex:1;min-width:0')}><div style={css('font-size:13px;font-weight:600')}>{p.name}</div><div style={css(mu)}>{p.desc || p.id}</div></div>
            <span style={css('font-size:12px;color:' + (p.configured ? 'var(--ok)' : 'var(--mu)'))}>{p.configured ? 'angemeldet' : 'nicht eingerichtet'}</span>
            {p.id === 'github_copilot' && <button onClick={start} disabled={login?.status === 'wait'} style={css(btn + 'padding:4px 9px;font-size:12px;')}>{p.configured ? 'Neu anmelden' : 'Anmelden'}</button>}
          </div>
        ))}
        {d.cli && ([['claude', 'Claude Abo, Kommandozeile', 'Für Rollen mit Claude Abo. Öffnet ein Terminalfenster, die Anmeldung läuft im Browser.'], ['gemini', 'Google Gemini Abo, Kommandozeile', 'Öffnet ein Terminalfenster. Dort die Anmeldung mit Google wählen und im Browser bestätigen.']] as string[][]).map(([k, n, t]) => {
          const c = d.cli[k]; if (!c) return null;
          return (
            <div key={k} style={css('border-top:1px solid var(--bd);padding:8px 0;display:flex;gap:10px;align-items:flex-start')}>
              <div style={css('flex:1;min-width:0')}><div style={css('font-size:13px;font-weight:600')}>{n}{c.version ? ', Version ' + c.version : ''}</div><div style={css(mu)}>{c.installiert ? (c.angemeldet ? 'Angemeldet.' : t) : c.text}</div></div>
              <span style={css('font-size:12px;color:' + (c.angemeldet ? 'var(--ok)' : 'var(--mu)'))}>{c.angemeldet ? 'angemeldet' : cliBusy === k ? 'wartet auf Anmeldung …' : 'nicht angemeldet'}</span>
              {c.installiert && <button onClick={() => cliLogin(k)} disabled={cliBusy === k} style={css(btn + 'padding:4px 9px;font-size:12px;')}>{c.angemeldet ? 'Neu anmelden' : 'Anmelden'}</button>}
            </div>);
        })}
        {login && login.status === 'wait' && (
          <div style={css('margin-top:10px;padding:10px 12px;border:1px solid var(--acc);border-radius:10px')}>
            {login.code ? (<>
              <div style={css('font-size:13px')}>Öffne <a href={login.url} target="_blank" rel="noreferrer" style={css('color:var(--acc)')}>{login.url}</a> und gib diesen Code ein:</div>
              <div style={css(mono + 'font-size:22px;font-weight:700;letter-spacing:.1em;margin:6px 0')}>{login.code}</div>
              <div style={css(mu)}>Diese Seite wartet, bis die Anmeldung bei GitHub bestätigt ist.</div>
            </>) : <div style={css(mu)}>Code wird angefordert …</div>}
          </div>
        )}
        {login && login.status === 'error' && <div style={css('margin-top:8px;font-size:13px;color:var(--warn)')}>Anmeldung fehlgeschlagen: {login.error}</div>}
        {login && login.status === 'done' && <div style={css('margin-top:8px;font-size:13px;color:var(--ok)')}>Anmeldung abgeschlossen.</div>}
        <div style={css(mu + 'margin-top:10px')}>GitHub Copilot im Studentenplan enthält 200 AI Credits im Monat für Chat und Agenten. Das reicht nur für Einzelfälle, nicht für den Regelbetrieb. Ob die Nutzung über Goose den Nutzungsbedingungen entspricht, ist ungeklärt.</div>
        <CopilotTarif notify={notify} />
      </section>
    </div>
  );
}


export function GitHubBox({ notify }: { notify: (t: string) => void }) {
  const [d, setD] = useState<any>(null); const [login, setLogin] = useState<any>(null); const [id, setId] = useState({ name: '', email: '' }); const timer = useRef<any>(null);
  const load = useCallback(() => api('/api/github').then((r) => { setD(r); setLogin(r.login); setId({ name: r.name, email: r.email }); }).catch((e) => notify(e.message)), [notify]);
  useEffect(() => { load(); return () => clearInterval(timer.current); }, [load]);
  const start = async () => {
    try {
      const r = await api('/api/github/login', { body: {} }); setLogin(r.login); clearInterval(timer.current);
      timer.current = setInterval(async () => { const x = await api('/api/github').catch(() => null); if (!x) return; setLogin(x.login); if (x.login.status !== 'wait') { clearInterval(timer.current); load(); } }, 2500);
    } catch (e: any) { notify(e.message); }
  };
  if (!d) return loading;
  const setup = () => api('/api/github/setup-git', { body: {} }).then(() => { notify('Git nutzt für GitHub jetzt die Anmeldung von gh'); load(); }).catch((e) => notify(e.message));
  const saveId = () => api('/api/github/identity', { method: 'PUT', body: id }).then(() => { notify('Git Identität gespeichert'); load(); }).catch((e) => notify(e.message));
  return (
    <section style={css(box)}>
      <h3 style={css(h3)}>GitHub für Push und Pull</h3>
      {!d.gh && <div style={css(mu)}>Das GitHub Kommandozeilenprogramm gh ist nicht installiert. Ohne gh geht die Anmeldung nur über den Git Credential Manager, den die App nicht bedient.</div>}
      {d.gh && (<>
        <div style={css('font-size:13px')}>{d.loggedIn ? <>Angemeldet als <b>{d.account}</b>{d.scopes ? ', Rechte: ' + d.scopes : ''}.</> : 'Nicht angemeldet.'}</div>
        <div style={css(mu + 'margin:4px 0 8px')}>Git nutzt für GitHub {d.helperGh ? 'die Anmeldung von gh.' : 'noch nicht die Anmeldung von gh. Ohne diese Einstellung kann ein Push im Hintergrund an einer Passwortabfrage scheitern.'}</div>
        <div style={css('display:flex;gap:8px;flex-wrap:wrap')}>
          <button onClick={start} disabled={login?.status === 'wait'} style={css(btn)}>{d.loggedIn ? 'Neu anmelden' : 'Bei GitHub anmelden'}</button>
          {d.loggedIn && !d.helperGh && <button onClick={setup} style={css(btn)}>Git mit dieser Anmeldung verbinden</button>}
        </div>
        {login && login.status === 'wait' && (
          <div style={css('margin-top:10px;padding:10px 12px;border:1px solid var(--acc);border-radius:10px')}>
            {login.code ? (<><div style={css('font-size:13px')}>Öffne <a href={login.url || 'https://github.com/login/device'} target="_blank" rel="noreferrer" style={css('color:var(--acc)')}>{login.url || 'https://github.com/login/device'}</a> und gib diesen Code ein:</div><div style={css(mono + 'font-size:22px;font-weight:700;letter-spacing:.1em;margin:6px 0')}>{login.code}</div><div style={css(mu)}>Diese Seite wartet, bis die Anmeldung bestätigt ist.</div></>) : <div style={css(mu)}>Code wird angefordert …</div>}
          </div>)}
        {login && login.status === 'error' && <div style={css('margin-top:8px;font-size:13px;color:var(--warn)')}>Anmeldung fehlgeschlagen: {login.error}</div>}
        {login && login.status === 'done' && <div style={css('margin-top:8px;font-size:13px;color:var(--ok)')}>Anmeldung abgeschlossen.</div>}
      </>)}
      <h3 style={css(h3 + 'margin-top:16px')}>Git Identität</h3>
      <div style={css(mu + 'margin-bottom:6px')}>Commits und Merges brauchen einen Namen und eine E Mail Adresse. Sie gelten für alle Projekte auf diesem Rechner.</div>
      <div style={css('display:flex;gap:8px;flex-wrap:wrap')}>
        <input placeholder="Name" value={id.name} onChange={(e) => setId({ ...id, name: e.target.value })} style={css(inp + 'width:200px')} />
        <input placeholder="E Mail" value={id.email} onChange={(e) => setId({ ...id, email: e.target.value })} style={css(inp + 'width:240px')} />
        <button onClick={saveId} disabled={!id.name || !id.email} style={css(btn)}>Speichern</button>
      </div>
    </section>
  );
}

