// Reiter Limits und Kosten: Abrechnung, Limits, Verbrauch und Guthaben je Konto an einer Stelle.
import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { box, h3, mu, mono, btn, inp, PaidBadge, BillingEdit, LimitsEdit, fmtUse, loading, naechsteErneuerung, type LL } from './SettingsExtra';

const norm = (s: any) => String(s || '').toLowerCase().replace(/^models\//, '');
const mm = (a: any, b: any) => { const x = norm(a), y = norm(b); return x === y || x.endsWith('/' + y) || y.endsWith('/' + x); };
const ago = (t: string) => { const s = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 1000)); return s < 90 ? 'vor ' + s + ' s' : s < 5400 ? 'vor ' + Math.round(s / 60) + ' min' : s < 172800 ? 'vor ' + Math.round(s / 3600) + ' h' : 'vor ' + Math.round(s / 86400) + ' Tagen'; };
const money = (x: number) => '$' + (x >= 0.01 ? x.toFixed(2) : x.toFixed(4));
const colorOf = (p: number) => (p >= 1 ? 'var(--err)' : p >= 0.8 ? '#d9a441' : 'var(--ok)');
const Bar = ({ p, w = 90 }: { p: number; w?: number }) => <span style={css('display:inline-block;width:' + w + 'px;height:6px;border-radius:3px;background:var(--bd);overflow:hidden;vertical-align:middle')}><span style={css('display:block;height:100%;width:' + Math.min(100, p * 100) + '%;background:' + colorOf(p))} /></span>;
const EMPTY = { req: 0, err: 0, tok: 0, cost: 0 };

export function Control({ ll, notify }: { ll: LL; notify: (t: string) => void }) {
  const v = ll.shown; const [u, setU] = useState<any>(null); const [open, setOpen] = useState<Record<string, boolean>>({}); const [busy, setBusy] = useState('');
  const load = useCallback(() => api('/api/llm/usage').then(setU).catch((e) => notify(e.message)), [notify]);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  if (!v || !u) return loading;
  if (!v.ok) return <div style={css(mu)}>{v.error}</div>;
  const run = async (tag: string, fn: () => Promise<any>, ok?: string) => { setBusy(tag); try { await fn(); if (ok) notify(ok); await ll.reload(); await load(); } catch (e: any) { notify(e.message); } finally { setBusy(''); } };
  const upd = (env: string, b: any) => api('/api/llm/account', { method: 'PUT', body: { keyEnv: env, ...b } }).then(() => ll.reload()).catch((e) => notify(e.message));
  const usedOf = (env: string) => (l: any) => {
    const acc = u.accounts[env]; if (!acc) return 0;
    const f = (w: any) => (l.measure === 'req' ? w.req : l.measure === 'tok' ? w.tok : w.cost);
    if (l.scope === 'konto') return f(acc.total[l.period]);
    if (l.model) return Object.entries<any>(acc.models).filter(([m]) => mm(m, l.model)).reduce((s, [, w]) => s + f(w[l.period]), 0);
    return Math.max(0, ...Object.values<any>(acc.models).map((w) => f(w[l.period])));
  };
  const worst = (a: any) => Math.max(0, ...(a.limits || []).map((l: any) => usedOf(a.keyEnv)(l) / l.value));
  const roles = Object.entries<any>(u.groups).filter(([g]) => g.startsWith('rolle-')).sort((x, y) => Date.parse(y[1].t) - Date.parse(x[1].t));
  const blocksOf = (env: string): any[] => (u.blocks || []).filter((b: any) => b.env === env);
  const label = (env: string) => v.accounts.find((a: any) => a.keyEnv === env)?.label || env;
  return (
    <div style={css('display:flex;flex-direction:column;gap:14px')}>
      <div style={css(mu)}>Hier laufen Abrechnung, Limits, Verbrauch und Guthaben je Konto zusammen. Den Verbrauch liefert das Protokoll aus LiteLLM, es zählt nur Aufrufe, die über LiteLLM laufen (nicht den Verbrauch derselben Schlüssel an anderer Stelle). Die Zeitfenster Tag und Monat laufen in UTC.</div>
      <section style={css(box)}>
        <h3 style={css(h3)}>Zuletzt genutzt je Rolle</h3>
        {roles.length ? roles.map(([g, x]) => <div key={g} style={css('display:flex;gap:10px;flex-wrap:wrap;font-size:12.5px;padding:3px 0;border-top:1px solid var(--bd)')}><span style={css(mono + 'min-width:150px')}>{g}</span><span style={css('color:' + (x.ok ? 'var(--tx)' : 'var(--err)'))}>{x.model}</span><span style={css(mu)}>über {label(x.env)}, {ago(x.t)}{x.ok ? '' : ', Fehler'}</span></div>) : <div style={css(mu)}>{u.exists ? 'Noch kein Aufruf einer Rolle protokolliert.' : 'Das Protokoll fehlt noch. LiteLLM legt es beim ersten Aufruf an.'}</div>}
      </section>
      {v.accounts.map((a: any) => {
        const t = u.accounts[a.keyEnv]; const day = t?.total.day || EMPTY; const mo = t?.total.month || EMPTY; const w = worst(a); const isOpen = !!open[a.keyEnv];
        const cr = a.credit && (a.billing === 'guthaben' || a.billing === 'guthaben-monatlich') ? { amount: Number(a.credit.amount) || 0, spent: t?.spentSince || 0 } : null; const crP = cr && cr.amount > 0 ? cr.spent / cr.amount : 0;
        return (
          <section key={a.keyEnv} style={css(box)}>
            <button onClick={() => setOpen({ ...open, [a.keyEnv]: !isOpen })} aria-expanded={isOpen} style={css('width:100%;display:flex;gap:10px;align-items:center;flex-wrap:wrap;background:transparent;border:0;color:var(--tx);cursor:pointer;text-align:left;padding:0')}>
              <span aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
              <span style={css('font-size:14px;font-weight:600')}>{a.label}</span><span style={css(mu)}>{a.providerLabel}</span><PaidBadge billing={a.billing} />
              <span style={css('flex:1')} />
              <span style={css(mu)}>heute {day.req} Anfragen, {fmtUse(day.tok, 'tok')} Tokens, ≈ {money(day.cost)}</span>
              {(a.limits || []).length > 0 && <span title="Höchste Auslastung der eingetragenen Limits"><Bar p={w} /> <span style={css('font-size:12px;color:' + colorOf(w))}>{Math.round(w * 100)} %</span></span>}
              {blocksOf(a.keyEnv).length > 0 && <span title={blocksOf(a.keyEnv).map((b: any) => (b.model ? b.model + ': ' : '') + b.reason).join('\n')} style={css('font-size:11.5px;border:1px solid var(--err);color:var(--err);border-radius:999px;padding:0 8px')}>gesperrt</span>}
              {cr && <span title="Verbrauchtes Guthaben" style={css('font-size:12px;color:' + colorOf(crP))}>Guthaben {Math.round(crP * 100)} % verbraucht</span>}
            </button>
            {isOpen && (
              <div style={css('margin-top:10px')}>
                <div style={css('display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:12.5px')}>
                  <span style={css(mono + 'color:var(--mu)')}>{a.keyEnv}</span>
                  <BillingEdit key={a.keyEnv + a.billing + (a.credit?.since || '')} a={a} upd={(b) => upd(a.keyEnv, b)} />
                </div>
                {cr && (
                  <div style={css('margin-top:8px;padding:8px 10px;border:1px solid var(--bd);border-radius:8px;font-size:12.5px')}>
                    <div>Guthaben: {a.credit.amount} {a.credit.currency} eingetragen am {a.credit.since ? new Date(a.credit.since).toLocaleDateString('de-DE') : 'unbekannt'}, seitdem verbraucht ≈ {money(cr.spent)}, Rest ≈ {money(Math.max(0, cr.amount - cr.spent))} <Bar p={crP} /></div>
                    {a.billing === 'guthaben-monatlich' && (() => { const e = naechsteErneuerung(a.credit?.cycleStart); return e ? <div style={css('margin-top:2px')}>Nächste Erneuerung: {e.datum}, Verbleibende Tage: {e.tage}</div> : null; })()}
                    <div style={css(mu + 'margin-top:4px')}>Die Kosten sind eine Schätzung aus der Preisliste von LiteLLM und stimmen nicht immer mit der Rechnung des Anbieters überein.{a.credit.currency !== 'USD' ? ' Die Preisliste rechnet in Dollar, das Guthaben steht in ' + a.credit.currency + ', eine Umrechnung findet nicht statt.' : ''} Eine Änderung des Betrags beginnt die Zählung neu. {crP >= 1 ? 'Das Guthaben ist laut Schätzung aufgebraucht. Die App pausiert den Zugang noch nicht selbst, nimm ihn bei Bedarf aus der Rolle.' : crP >= 0.8 ? 'Über 80 Prozent verbraucht.' : ''}</div>
                  </div>
                )}
                {a.billing === 'frei' && day.cost > 0 && <div style={css(mu + 'margin-top:6px')}>Die Kosten stehen hier als Listenpreis des Modells. Das Konto ist kostenlos, es wird nichts berechnet.</div>}
                {blocksOf(a.keyEnv).map((b: any, i: number) => <div key={i} style={css('margin-top:8px;padding:6px 10px;border:1px solid var(--err);border-radius:8px;font-size:12.5px;color:var(--err)')}>Gesperrt{b.model ? ' für ' + b.model : ''}: {b.reason}{b.until ? ', bis ' + new Date(b.until).toLocaleString('de-DE') : ''}. Rollen weichen auf die nächste Stufe aus.</div>)}
                <LimitsEdit a={a} upd={(b) => upd(a.keyEnv, b)} run={run} busy={busy} notify={notify} usedOf={usedOf(a.keyEnv)} rpmUsed={t?.total.min.req ?? 0} reload={async () => { await ll.reload(); await load(); }} />
                <div style={css('margin-top:10px;font-size:12.5px;font-weight:600')}>Verbrauch je Modell</div>
                {t && Object.keys(t.models).length ? (
                  <div style={css('font-size:12px;margin-top:4px')}>
                    <div style={css('display:grid;grid-template-columns:minmax(160px,2fr) repeat(3,minmax(70px,1fr)) minmax(90px,1fr);gap:4px 10px;color:var(--mu);padding-bottom:3px')}><span>Modell</span><span>Heute Anfragen</span><span>Heute Tokens</span><span>Monat Anfragen</span><span>Monat Kosten</span></div>
                    {Object.entries<any>(t.models).sort((x, y) => y[1].month.req - x[1].month.req).map(([m, w]) => (
                      <div key={m} style={css('display:grid;grid-template-columns:minmax(160px,2fr) repeat(3,minmax(70px,1fr)) minmax(90px,1fr);gap:4px 10px;border-top:1px solid var(--bd);padding:3px 0')}>
                        <span style={css(mono)}>{m}</span><span>{w.day.req}{w.day.err ? ' (' + w.day.err + ' Fehler)' : ''}</span><span>{fmtUse(w.day.tok, 'tok')}</span><span>{w.month.req}</span><span>≈ {money(w.month.cost)}</span>
                      </div>
                    ))}
                  </div>
                ) : <div style={css(mu)}>Noch keine Aufrufe über dieses Konto im Protokoll.</div>}
                {t?.last && <div style={css(mu + 'margin-top:6px')}>Letzter Aufruf {ago(t.last.t)}: {t.last.model} für {t.last.group}{t.last.ok ? '' : ' (Fehler)'}.</div>}
              </div>
            )}
          </section>
        );
      })}
      {u.accounts['(unbekannt)'] && <div style={css(mu)}>{u.accounts['(unbekannt)'].total.month.req} Aufrufe in diesem Monat lassen sich keinem Konto zuordnen, zum Beispiel weil der Schlüssel inzwischen ersetzt wurde.</div>}
      <div style={css(mu)}>Protokoll: {u.rows} Aufrufe{u.since ? ' seit ' + new Date(u.since).toLocaleString('de-DE') : ''}, {(u.bytes / 1024).toFixed(0)} KB. Die Ausnahme ist die Zeile Anfragen pro Minute je Zugang: nur sie wirkt im Router, alle anderen Limits zeigt die App an. Ist ein Kontingent aufgebraucht, antwortet der Anbieter mit 429, und LiteLLM weicht auf die nächste Stufe aus.</div>
      <div><button style={css(btn)} onClick={load}>Aktualisieren</button></div>
    </div>
  );
}
