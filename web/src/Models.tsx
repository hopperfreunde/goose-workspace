// Seite Modelle: Katalog aller Konten im Stil einer Modellübersicht mit Reitern, Filtern, Sortierung, Liste und Tabelle.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { Pending, BILL, billConfirm, REQ_LABEL, inferReqs, type LL } from './SettingsExtra';

const box = 'border:1px solid var(--bd);border-radius:12px;background:var(--pan);';
const mu = 'font-size:12.5px;color:var(--mu);';
const mono = "font-family:'JetBrains Mono',monospace;font-size:12px;overflow-wrap:anywhere;";
const btn = 'padding:7px 12px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:13px;';
const inp = 'padding:7px 10px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--tx);font-size:13px;min-width:0;';

type Tags = { coding: boolean; reasoning: boolean; vision: boolean; tools: boolean | null; nochat: boolean; sizeB: number | null; size: string; ctx: number; longCtx: boolean };
// Rollen, die einen Abo Zugang annehmen können (Schlüssel wie in server/zugang.ts)
const aboKeyOf = (role: string) => (/^rolle-[a-z0-9][a-z0-9\-]{0,40}$/.test(role) ? role.slice(6) : '');
type M = { keyEnv: string; provider: string; id: string; model: string; tags: Tags; cls: string; surprise: boolean; paid: boolean; free: boolean; price: { pin: number; pout: number } | null; name: string; desc: string; created: number; expires: string; idx: number | null; source: string; usedIn: string[]; fav: boolean; neu?: boolean };

const CHIPS: [string, string, (m: M) => boolean][] = [
  ['alle', 'Alle', (m) => !m.tags.nochat],
  ['fav', '★ Favoriten', (m) => m.fav],
  ['coding', 'Coding', (m) => m.tags.coding && !m.tags.nochat],
  ['reasoning', 'Reasoning', (m) => m.tags.reasoning && !m.tags.nochat],
  ['vision', 'Bild', (m) => m.tags.vision && !m.tags.nochat],
  ['tools', 'Werkzeuge', (m) => m.tags.tools === true && !m.tags.nochat],
  ['lang', 'Langer Kontext', (m) => m.tags.longCtx && !m.tags.nochat],
  ['gross', 'Groß', (m) => m.tags.size === 'groß' && !m.tags.nochat],
  ['nochat', 'Kein Chatmodell', (m) => m.tags.nochat]
];
const fmtCtx = (n: number) => (n >= 1000000 ? (n / 1000000).toFixed(n % 1000000 ? 1 : 0) + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n));
const fmtP = (x: number) => '$' + (x === 0 ? '0' : x < 0.1 ? x.toFixed(3) : x.toFixed(2));
const score = (m: M) => (m.tags.tools === true ? 2 : 0) + (m.tags.size === 'groß' ? 2 : m.tags.size === 'mittel' ? 1 : 0) + (m.tags.longCtx ? 1 : 0) + (m.idx ? m.idx / 20 : 0) + (m.usedIn.length ? 3 : 0) + (m.free ? 0.5 : 0);

const gkey = (id: string) => { const l = id.toLowerCase().replace(/^models\//, ''); const v = /:(extended|thinking)$/.exec(l); return l.replace(/:(free|nitro|floor|extended|thinking)$/, '').split('/').pop()!.replace(/[^a-z0-9]/g, '') + (v ? ':' + v[1] : ''); };
type G = { key: string; items: M[] };
const TIERS = ['frei', 'abo', 'guthaben', 'bezahlt'];

const REQ_F: Record<string, (m: M) => boolean> = { coding: (m) => m.tags.coding, reasoning: (m) => m.tags.reasoning, vision: (m) => m.tags.vision, tools: (m) => m.tags.tools === true, lang: (m) => m.tags.longCtx, gross: (m) => m.tags.size === 'groß' };
function fitScore(m: M, reqs: string[], role: string, roles: any[]) {
  if (m.tags.nochat) return -Infinity;
  if (reqs.includes('vision') && !m.tags.vision) return -Infinity;
  if (reqs.includes('tools') && m.tags.tools === false) return -Infinity;
  let sc = score(m) / 2;
  for (const q of reqs) { if (REQ_F[q](m)) sc += 3; else if (!(q === 'tools' && m.tags.tools === null)) sc -= 1.5; }
  const r = roles.find((x) => x.name === role); const rel = /anderes modell als (?:der |die |das )?([a-zäöüß]+)/i.exec(r?.desc || '');
  if (rel) { const other = roles.find((x) => x.name !== role && x.name.toLowerCase().includes(rel[1].toLowerCase())); if (other && m.usedIn.includes(other.name)) sc -= 6; }
  return sc;
}

function Badge({ text, color, title }: { text: string; color?: string; title?: string }) {
  return <span title={title} style={css('display:inline-block;padding:0 7px;border:1px solid ' + (color || 'var(--bd)') + ';border-radius:999px;font-size:11px;line-height:18px;white-space:nowrap;color:' + (color || 'var(--mu)'))}>{text}</span>;
}

export function Models({ ll, notify, target, onBack }: { ll: LL; notify: (t: string) => void; target: string; onBack: () => void }) {
  const [list, setList] = useState<M[] | null>(null); const [orAt, setOrAt] = useState(''); const [kat, setKat] = useState<{ keyEnv: string; label: string; at: string; n: number; error: string; verbunden?: boolean; fest?: boolean }[]>([]); const [laedt, setLaedt] = useState(false); const [zgw, setZgw] = useState<Record<string, string>>({});
  const [q, setQ] = useState(''); const [sort, setSort] = useState('empfohlen'); const [price, setPrice] = useState('alle'); const [konto, setKonto] = useState('alle');
  const [chip, setChip] = useState('alle'); const [view, setView] = useState('liste'); const [recRole, setRecRole] = useState(target || ''); const [limit, setLimit] = useState(40); const [busy, setBusy] = useState('');
  const load = useCallback(() => api('/api/llm/catalog').then((r) => { setList(r.models); setOrAt(r.orAt || ''); setKat(r.katalog || []); setLaedt(!!r.laedt); setZgw(r.zugang || {}); }).catch((e) => notify(e.message)), [notify]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!laedt) return; const t = setTimeout(load, 4000); return () => clearTimeout(t); }, [laedt, load]);
  const v = ll.shown;
  const accLabel = (env: string) => v?.accounts?.find((a: any) => a.keyEnv === env)?.label || kat.find((k) => k.keyEnv === env)?.label || env;
  const roles: any[] = v?.roles || [];
  useEffect(() => { if (target) setRecRole(target); }, [target]);
  const rec = recRole !== '';
  const reqs: string[] = useMemo(() => (!recRole || recRole === '*' ? [] : (() => { const r = roles.find((x) => x.name === recRole); return r?.req ?? inferReqs(r); })()), [recRole, roles]);
  const toggleReq = (k: string) => api('/api/llm/role', { method: 'PUT', body: { name: recRole, req: reqs.includes(k) ? reqs.filter((x) => x !== k) : [...reqs, k] } }).then(() => ll.reload()).catch((e) => notify(e.message));
  const sc = useCallback((m: M) => (recRole && recRole !== '*' ? fitScore(m, reqs, recRole, roles) : score(m)), [recRole, reqs, roles]);
  useEffect(() => { setLimit(40); }, [q, sort, price, konto, chip, recRole, view]);

  const base = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (list || []).filter((m) => (konto === 'alle' || m.keyEnv === konto) && (price === 'alle' || m.cls === price) && (!t || (m.id + ' ' + m.name).toLowerCase().includes(t)));
  }, [list, q, konto, price]);
  const counts = useMemo(() => Object.fromEntries(CHIPS.map(([k, , f]) => [k, new Set(base.filter(f).map((m) => gkey(m.id))).size])), [base]);
  const shown = useMemo(() => {
    const f = CHIPS.find((c) => c[0] === chip)![2];
    let r = base.filter(f);
    if (rec) { const per = new Map<string, M[]>(); for (const m of [...r].filter((x) => sc(x) > -Infinity).sort((a, b) => sc(b) - sc(a))) { const k = m.provider; per.set(k, [...(per.get(k) || []), m]); } r = [...per.values()].flatMap((x) => x.slice(0, 5)); }
    const key: Record<string, (a: M, b: M) => number> = {
      empfohlen: (a, b) => sc(b) - sc(a),
      name: (a, b) => (a.name || a.id).localeCompare(b.name || b.id),
      neu: (a, b) => b.created - a.created,
      kontext: (a, b) => b.tags.ctx - a.tags.ctx,
      preis: (a, b) => (a.price ? a.price.pin : Infinity) - (b.price ? b.price.pin : Infinity)
    };
    return [...r].sort(key[sort]);
  }, [base, chip, rec, sort, sc]);

  const groups = useMemo<G[]>(() => { const map = new Map<string, M[]>(); for (const m of shown) { const k = gkey(m.id); map.set(k, [...(map.get(k) || []), m]); } return [...map.entries()].map(([key, items]) => ({ key, items })); }, [shown]);

  const setFav = (m: M, fav: boolean) => {
    setList((cur) => (cur || []).map((x) => (x.model === m.model && x.keyEnv === m.keyEnv ? { ...x, fav } : x)));
    api('/api/llm/fav', { method: 'PUT', body: { model: m.model, keyEnv: m.keyEnv, fav } }).catch((e) => { notify(e.message); load(); });
  };
  const star = (m: M) => <button aria-pressed={m.fav} aria-label={(m.fav ? 'Favorit entfernen: ' : 'Als Favorit markieren: ') + (m.name || m.id)} title={m.fav ? 'Favorit entfernen' : 'Als Favorit markieren'} onClick={() => setFav(m, !m.fav)} style={css('border:0;background:transparent;cursor:pointer;font-size:18px;line-height:1;padding:0 4px;color:' + (m.fav ? 'var(--warn)' : 'var(--mu)'))}>{m.fav ? '★' : '☆'}</button>;
  const expiring = (list || []).filter((m) => m.expires && m.usedIn.length);
  const refresh = (tag: string, url: string, ok: string) => { setBusy(tag); api(url, { body: {} }).then(() => { notify(ok); return load(); }).catch((e) => notify(e.message)).finally(() => setBusy('')); };
  const addTo = (m: M, role: string) => {
    if (!role) return;
    if ((m.cls === 'bezahlt' || m.cls === 'guthaben') && !window.confirm(billConfirm(m.cls, accLabel(m.keyEnv) + (m.surprise ? ' (das Konto gilt als kostenlos, dieses Modell hat laut OpenRouter einen Preis)' : '')))) return;
    if (m.keyEnv.startsWith('ABO:')) {
      const key = aboKeyOf(role);
      if (!key) { notify('Ein Abo Modell läuft nur in Rollen, die ein Rezept ausführt (Planer, Umsetzer, Prüfer, Standard). Die Stufen schnell, mittel und stark laufen im Chat über LiteLLM und können kein Abo nutzen.'); return; }
      api('/api/zugang', { body: { auswahl: { ...zgw, [key]: m.model } } }).then((r: any) => { setZgw(r.auswahl || {}); notify(accLabel(m.keyEnv) + ' ist jetzt das Modell der Rolle ' + role + ' (gilt ab dem nächsten Lauf).'); return load(); }).catch((e) => notify(e.message));
      return;
    }
    const r = roles.find((x) => x.name === role); const bs = Math.max(0, ...(r?.accesses || []).map((a: any, i: number) => a.order ?? i + 1));
    ll.add({ op: 'access_add', role, model: m.model, keyEnv: m.keyEnv, order: bs + 1 });
  };
  const have = (m: M, role: string) => m.keyEnv.startsWith('ABO:') ? zgw[aboKeyOf(role)] === m.model : !!roles.find((x) => x.name === role)?.accesses.some((a: any) => a.model === m.model && a.keyEnv === m.keyEnv);
  const picker = (m: M) => target ? (
    have(m, target) ? <span style={css(mu)}>schon in {target}</span>
      : <button disabled={ll.busy} onClick={() => addTo(m, target)} style={css(btn + 'padding:4px 10px;font-size:12px;border-color:var(--acc);color:var(--acc);white-space:nowrap')}>+ Zu {target}</button>
  ) : (
    <select aria-label={'Zu Rolle hinzufügen: ' + (m.name || m.id)} value="" onChange={(e) => addTo(m, e.target.value)} disabled={ll.busy} style={css(inp + 'padding:4px 8px;font-size:12px;max-width:150px')}>
      <option value="">Zu Rolle …</option>
      {roles.map((r) => <option key={r.name} value={r.name} disabled={have(m, r.name) || (m.keyEnv.startsWith('ABO:') && !aboKeyOf(r.name))}>{r.name}{have(m, r.name) ? ' (schon drin)' : ''}</option>)}
    </select>
  );
  const clsBadge = (m: M) => <Badge text={BILL[m.cls][0]} color={BILL[m.cls][1]} title={m.surprise ? 'Konto als kostenlos markiert, aber dieses Modell hat laut OpenRouter einen Preis' : m.cls === 'frei' && m.source === 'openrouter' && m.price ? 'Preis laut OpenRouter 0' : BILL[m.cls][2]} />;
  const badges = (m: M) => (
    <span style={css('display:inline-flex;gap:5px;flex-wrap:wrap;align-items:center')}>
      {clsBadge(m)}
      {m.tags.coding && <Badge text="Coding" />}{m.tags.reasoning && <Badge text="Reasoning" />}{m.tags.vision && <Badge text="Bild" />}{m.tags.tools === true && <Badge text="Werkzeuge" />}
      {m.tags.size && <Badge text={m.tags.size + (m.tags.sizeB ? ' ' + m.tags.sizeB + 'B' : '')} />}
      {m.expires && <Badge text={'Läuft aus am ' + new Date(m.expires).toLocaleDateString('de-DE')} color="var(--err)" title="Angabe von OpenRouter, das Modell wird abgeschaltet" />}
    </span>
  );
  const src = (m: M) => (m.source === 'openrouter' ? 'Angaben von OpenRouter' : m.source === 'ähnlich' ? 'Angaben eines ähnlich benannten OpenRouter Modells, nicht bestätigt' : 'Merkmale aus dem Namen vermutet');

  const bundle = (items: M[], role: string, mode: 'frei' | 'gestaffelt') => {
    if (!role) return;
    const r = roles.find((x) => x.name === role); const bs = Math.max(0, ...(r?.accesses || []).map((a: any, i: number) => a.order ?? i + 1));
    const todo = items.filter((m) => !have(m, role) && (mode === 'gestaffelt' || m.cls === 'frei'));
    if (!todo.length) { notify('Alle diese Zugänge sind schon in ' + role); return; }
    const tiers = mode === 'frei' ? [todo] : TIERS.map((c) => todo.filter((m) => m.cls === c)).filter((t) => t.length);
    const plan = tiers.map((t, i) => 'Stufe ' + (bs + 1 + i) + ': ' + t.map((m) => accLabel(m.keyEnv) + ' (' + BILL[m.cls][0] + ')').join(', ')).join('\n');
    if (todo.some((m) => m.cls === 'bezahlt' || m.cls === 'guthaben') && !window.confirm('Achtung, dabei kommen auch Zugänge mit möglichen Kosten in die Rolle. Die günstigste Stufe steht zuerst:\n' + plan + '\n\nSpätere Stufen sollen erst drankommen, wenn die Stufen davor ausfallen. Wie sich LiteLLM bei einem erreichten Limit verhält, prüft die App nicht. Fortfahren?')) return;
    ll.add(tiers.flatMap((t, i) => t.map((m) => ({ op: 'access_add' as const, role, model: m.model, keyEnv: m.keyEnv, order: bs + 1 + i }))));
    notify(todo.length + ' Zugänge zu ' + role + ' vorgemerkt');
  };
  const bundleSel = (g: G, mode: 'frei' | 'gestaffelt', aria: string, border?: string) => target ? (
    <button disabled={ll.busy} aria-label={aria + ': ' + (g.items[0].name || g.items[0].id)} onClick={() => bundle(g.items, target, mode)} style={css(btn + 'padding:4px 10px;font-size:12px;white-space:nowrap;' + (border ? 'border-color:' + border + ';color:' + border + ';' : 'border-color:var(--acc);color:var(--acc);'))}>Zu {target}</button>
  ) : (
    <select aria-label={aria + ': ' + (g.items[0].name || g.items[0].id)} value="" onChange={(e) => bundle(g.items, e.target.value, mode)} disabled={ll.busy} style={css(inp + 'padding:4px 8px;font-size:12px;' + (border ? 'border-color:' + border + ';' : ''))}>
      <option value="">Rolle wählen …</option>
      {roles.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
    </select>
  );
  const card = (g: G) => {
    const items = g.items; const lead = items.find((m) => m.source === 'openrouter') || items.find((m) => m.source === 'ähnlich') || items[0];
    const ctxs = items.map((m) => m.tags.ctx).filter((c) => c > 0); const ctxDiff = ctxs.length > 1 && Math.min(...ctxs) !== Math.max(...ctxs);
    const kontos = new Set(items.map((m) => m.keyEnv)); const multi = items.length > 1; const fav = items.some((m) => m.fav);
    const costly = items.filter((m) => m.cls === 'bezahlt' || m.cls === 'guthaben'); const nFree = items.filter((m) => m.cls === 'frei').length; const nCls = new Set(items.map((m) => m.cls)).size;
    const title = lead.name || lead.id;
    return (
      <div key={g.key} style={css(box + 'padding:12px 14px;display:flex;flex-direction:column;gap:8px')}>
        <div style={css('display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap')}>
          <button aria-pressed={fav} aria-label={(fav ? 'Favorit entfernen: ' : 'Als Favorit markieren: ') + title} title={fav ? 'Favorit entfernen' : 'Als Favorit markieren'} onClick={() => items.forEach((m) => setFav(m, !fav))} style={css('border:0;background:transparent;cursor:pointer;font-size:18px;line-height:1;padding:0 4px;color:' + (fav ? 'var(--warn)' : 'var(--mu)'))}>{fav ? '★' : '☆'}</button>
          <div style={css('flex:1 1 260px;min-width:0')}>
            <div style={css('font-size:14px;font-weight:600;overflow-wrap:anywhere')}>{title}</div>
            {lead.name && <div style={css(mono + 'color:var(--mu)')}>{lead.id}</div>}
          </div>
          <span style={css('display:inline-flex;gap:5px;flex-wrap:wrap;align-items:center')}>
            {lead.tags.coding && <Badge text="Coding" />}{lead.tags.reasoning && <Badge text="Reasoning" />}{lead.tags.vision && <Badge text="Bild" />}{lead.tags.tools === true && <Badge text="Werkzeuge" />}
            {lead.tags.size && <Badge text={lead.tags.size + (lead.tags.sizeB ? ' ' + lead.tags.sizeB + 'B' : '')} />}
            {items.some((m) => m.neu) && <Badge text="neu" color="var(--acc)" title="In den letzten sieben Tagen im Katalog des Anbieters aufgetaucht" />}
            {items.find((m) => m.expires) && <Badge text={'Läuft aus am ' + new Date(items.find((m) => m.expires)!.expires).toLocaleDateString('de-DE')} color="var(--err)" title="Angabe von OpenRouter, das Modell wird abgeschaltet" />}
          </span>
        </div>
        {lead.desc && <div style={css('font-size:12.5px;color:var(--mu);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden')}>{lead.desc}</div>}
        <div style={css('display:flex;flex-direction:column;gap:6px')}>
          {items.map((m) => (
            <div key={m.model + m.keyEnv} style={css('display:flex;gap:4px 12px;flex-wrap:wrap;align-items:center;border-top:1px solid var(--bd);padding-top:6px;font-size:12.5px')}>
              <span style={css('flex:0 0 150px;min-width:0;font-weight:500;overflow-wrap:anywhere')}>{accLabel(m.keyEnv)}</span>
              {clsBadge(m)}
              <span style={css(mono + 'color:var(--mu);overflow-wrap:anywhere')} title={src(m)}>{m.id}</span>
              <span style={css('color:var(--mu)')} title="Eingabe / Ausgabe pro Mio. Tokens">{m.price ? fmtP(m.price.pin) + ' / ' + fmtP(m.price.pout) : 'Preis unbekannt'}</span>
              {m.tags.ctx > 0 && <span style={css('color:' + (ctxDiff ? 'var(--warn)' : 'var(--mu)'))}>Kontext {fmtCtx(m.tags.ctx)}</span>}
              {m.usedIn.length > 0 && <span style={css('color:var(--acc)')}>genutzt in {m.usedIn.join(', ')}</span>}
              <span style={css('margin-left:auto')}>{picker(m)}</span>
            </div>
          ))}
        </div>
        {multi && (
          <div style={css('border-top:1px solid var(--bd);padding-top:8px;display:flex;flex-direction:column;gap:6px')}>
            <div style={css(mu)}>Gleicher Name bei {items.length} Zugängen{kontos.size > 1 ? ' über ' + kontos.size + ' Konten' : ''}. Die App prüft nicht, ob es dieselbe Fassung ist, Kontext, Rechengenauigkeit und Limits können abweichen.{ctxDiff ? ' Der Kontext unterscheidet sich, die Werte sind gelb markiert.' : ''} Zugänge auf derselben Stufe wählt LiteLLM nach Antwortzeit, nicht gleichmäßig.</div>
            <div style={css('display:flex;gap:12px;flex-wrap:wrap;align-items:stretch')}>
              {nFree >= 2 && (
                <div style={css('display:flex;gap:8px;align-items:center;flex-wrap:wrap')}>
                  <span style={css('font-size:12.5px')}>Nur die {nFree} kostenlosen auf eine Stufe</span>
                  {bundleSel(g, 'frei', 'Kostenlose Zugänge hinzufügen')}
                </div>
              )}
              {nCls >= 2 && (
                <div style={css('margin-left:auto;display:flex;gap:8px;align-items:center;flex-wrap:wrap')} title={costly.length ? 'Enthält ' + [...new Set(costly.map((m) => accLabel(m.keyEnv) + ' (' + BILL[m.cls][0] + ')'))].join(', ') + '. Diese Stufen kommen erst nach den kostenlosen dran, Kosten sind trotzdem möglich. Vor dem Hinzufügen fragt die App nach.' : 'Enthält ein Abo ohne Kosten nach Verbrauch. Die Abo Stufe kommt nach den kostenlosen dran.'}>
                  <span style={css('font-size:12.5px;color:' + (costly.length ? 'var(--warn)' : 'var(--acc)'))}>{costly.length ? '⚠ Alle ' + items.length + ' in Stufen, mit Kosten' : 'Alle ' + items.length + ' in Stufen, mit Abo'}</span>
                  {bundleSel(g, 'gestaffelt', 'Alle Zugänge gestaffelt hinzufügen', costly.length ? 'var(--warn)' : undefined)}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  if (!v) return <div style={css(mu)}>Wird geladen …</div>;
  return (
    <div style={css('display:flex;flex-direction:column;gap:12px;min-width:0')}>
      <Pending ll={ll} />
      {target && <div style={css('display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:8px 12px;border:1px solid var(--acc);border-radius:10px;font-size:13px')}><span>Du fügst Zugänge zu <b style={css(mono)}>{target}</b> hinzu. Jede Karte hat dafür einen Knopf.</span><button onClick={onBack} style={css(btn + 'padding:3px 10px;font-size:12px;')}>Fertig, zurück zu Rollen</button></div>}
      {expiring.length > 0 && <div role="alert" style={css('padding:8px 12px;border:1px solid var(--err);border-radius:10px;font-size:13px;color:var(--err)')}>Achtung, Modelle in Rollen laufen aus: {expiring.map((m) => (m.name || m.id) + ' (' + m.usedIn.join(', ') + ', ' + new Date(m.expires).toLocaleDateString('de-DE') + ')').join('; ')}. Ersetze sie rechtzeitig durch ein anderes Modell.</div>}
      <div style={css('display:flex;gap:8px;flex-wrap:wrap;align-items:center')}>
        <input aria-label="Modelle suchen" placeholder="Modelle suchen" value={q} onChange={(e) => setQ(e.target.value)} style={css(inp + 'flex:1 1 220px')} />
        <select aria-label="Sortierung" value={sort} onChange={(e) => setSort(e.target.value)} style={css(inp)}><option value="empfohlen">Empfohlen zuerst</option><option value="name">Name</option><option value="neu">Neueste</option><option value="kontext">Längster Kontext</option><option value="preis">Günstigste</option></select>
        <select aria-label="Preis" value={price} onChange={(e) => setPrice(e.target.value)} style={css(inp)}><option value="alle">Alle Preise</option><option value="frei">Kostenlos</option><option value="abo">Abo</option><option value="guthaben">Guthaben</option><option value="bezahlt">Kostenpflichtig</option></select>
        <select aria-label="Konto" value={konto} onChange={(e) => setKonto(e.target.value)} style={css(inp)}><option value="alle">Alle Konten</option>{kat.filter((k) => k.verbunden !== false).map((k) => <option key={k.keyEnv} value={k.keyEnv}>{k.label}{k.keyEnv.startsWith('ABO:') ? ' (Abo)' : ''}</option>)}</select>
        <select aria-label="Empfehlung für Rolle" value={recRole} onChange={(e) => setRecRole(e.target.value)} title="Zeigt je Anbieter die besten fünf. Mit einer Rolle richtet sich die Auswahl nach deren Anforderungen." style={css(inp + (rec ? 'border-color:var(--acc);color:var(--acc);' : ''))}><option value="">Keine Empfehlung</option><option value="*">Allgemein empfohlen</option>{roles.map((r) => <option key={r.name} value={r.name}>Empfohlen für {r.name}</option>)}</select>
        <div role="group" aria-label="Ansicht" style={css('display:inline-flex;border:1px solid var(--bd);border-radius:8px;overflow:hidden')}>
          {[['liste', 'Karten'], ['tabelle', 'Tabelle']].map(([k, n]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)} style={css('padding:7px 12px;border:0;font-size:13px;cursor:pointer;color:var(--tx);background:' + (view === k ? 'var(--bd)' : 'transparent'))}>{n}</button>)}
        </div>
      </div>
      <div role="tablist" aria-label="Merkmale" style={css('display:flex;gap:4px;flex-wrap:wrap;border-bottom:1px solid var(--bd);padding-bottom:6px')}>
        {CHIPS.map(([k, n]) => <button key={k} role="tab" aria-selected={chip === k} onClick={() => setChip(k)} style={css('padding:6px 12px;border:0;border-radius:8px;font-size:13px;cursor:pointer;color:' + (chip === k ? 'var(--acc)' : 'var(--tx)') + ';background:' + (chip === k ? 'var(--pan2)' : 'transparent') + ';font-weight:' + (chip === k ? 600 : 400))}>{n} <span style={css(mu)}>{counts[k]}</span></button>)}
      </div>
      {rec && (recRole === '*' ? (
        <div style={css(mu)}>Allgemeine Bewertung nach Werkzeugen, Größe, Kontext, OpenRouter Index und Nutzung. Für eine passende Auswahl oben eine Rolle wählen.</div>
      ) : (
        <div style={css('display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12.5px')}>
          <span style={css('color:var(--mu)')} title="Aus Name und Beschreibung der Rolle abgeleitet. Zum Ändern anklicken. Bild ist Pflicht, Werkzeuge ebenfalls, sobald ein Modell sie sicher nicht kann. Die übrigen Anforderungen bringen Punkte, ihr Fehlen kostet Punkte. Angezeigt werden je Anbieter die besten fünf.">Passend zu {recRole}:</span>
          {Object.entries(REQ_LABEL).map(([k, n]) => <button key={k} aria-pressed={reqs.includes(k)} onClick={() => toggleReq(k)} style={css('padding:2px 9px;border-radius:999px;font-size:12px;cursor:pointer;border:1px solid ' + (reqs.includes(k) ? 'var(--acc)' : 'var(--bd)') + ';color:' + (reqs.includes(k) ? 'var(--acc)' : 'var(--mu)') + ';background:transparent')}>{reqs.includes(k) ? '✓ ' : ''}{n}</button>)}
          <span style={css('color:var(--mu)')}>{roles.find((x) => x.name === recRole)?.req ? 'gespeichert' : reqs.length ? 'aus der Beschreibung abgeleitet' : 'nichts ableitbar, allgemeine Bewertung. Beschreibung unter Rollen ergänzen oder hier anklicken'}</span>
        </div>
      ))}
      <div style={css(mu + 'display:flex;gap:10px;flex-wrap:wrap;align-items:center')}>
        <span>{view === 'liste' ? groups.length + ' Modelle mit ' + shown.length + ' Zugängen' : shown.length + ' Zugänge'}{list && list.length ? ' von ' + list.length + ' in allen Katalogen' : ''}. {orAt ? 'OpenRouter Angaben vom ' + new Date(orAt).toLocaleString('de-DE') + '.' : 'Noch keine OpenRouter Angaben, Merkmale stammen nur aus den Namen.'}</span>
        <button disabled={!!busy} onClick={() => refresh('kat', '/api/llm/catalog/refresh', 'Kataloge aktualisiert')} style={css(btn + 'padding:3px 9px;font-size:12px')}>{busy === 'kat' ? 'Lade …' : 'Kataloge aktualisieren'}</button>
        <button disabled={!!busy} onClick={() => refresh('or', '/api/llm/meta/refresh', 'OpenRouter Angaben aktualisiert')} style={css(btn + 'padding:3px 9px;font-size:12px')}>{busy === 'or' ? 'Lade …' : 'OpenRouter Angaben aktualisieren'}</button>
      </div>
      {list && !list.length && <div style={css(box + 'padding:14px;' + mu)}>{laedt ? 'Die App holt gerade die Modelllisten aller Konten …' : 'Noch keine Modelle im Katalog. Die App fragt die Konten beim Öffnen automatisch ab. Falls es hier leer bleibt, steht unten bei den Konten der Grund.'}</div>}
      {kat.length > 0 && (
        <div style={css(mu + 'display:flex;gap:6px 14px;flex-wrap:wrap')}>
          {kat.filter((k) => k.verbunden !== false).map((k) => <span key={k.keyEnv} title={k.error || ''} style={css(k.error ? 'color:var(--err)' : '')}>{k.label}: {k.error ? 'Fehler, ' + k.error : k.n + ' Modelle, ' + (k.fest ? 'fest hinterlegt' : 'Stand ' + (k.at ? new Date(k.at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'nie'))}</span>)}
        </div>
      )}
      {view === 'liste' && groups.slice(0, limit).map(card)}
      {view === 'tabelle' && shown.length > 0 && (
        <div style={css(box + 'overflow-x:auto')}>
          <table style={css('width:100%;border-collapse:collapse;font-size:12.5px')}>
            <thead><tr style={css('text-align:left;color:var(--mu)')}>{['', 'Modell', 'Konto', 'Kontext', 'Eingabe', 'Ausgabe', 'Merkmale', ''].map((h) => <th key={h} style={css('padding:8px 10px;font-weight:500;border-bottom:1px solid var(--bd);white-space:nowrap')}>{h}</th>)}</tr></thead>
            <tbody>{shown.slice(0, limit).map((m) => (
              <tr key={m.model + m.keyEnv} style={css('border-bottom:1px solid var(--bd)')}>
                <td style={css('padding:7px 4px')}>{star(m)}</td>
                <td style={css('padding:7px 10px;min-width:220px')}><div style={css('font-weight:600;overflow-wrap:anywhere')}>{m.name || m.id}</div>{m.name && <div style={css(mono + 'color:var(--mu)')}>{m.id}</div>}</td>
                <td style={css('padding:7px 10px;white-space:nowrap')}>{accLabel(m.keyEnv)}</td>
                <td style={css('padding:7px 10px;white-space:nowrap')}>{m.tags.ctx ? fmtCtx(m.tags.ctx) : ''}</td>
                <td style={css('padding:7px 10px;white-space:nowrap')}>{m.price ? fmtP(m.price.pin) : ''}</td>
                <td style={css('padding:7px 10px;white-space:nowrap')}>{m.price ? fmtP(m.price.pout) : ''}</td>
                <td style={css('padding:7px 10px')}>{badges(m)}</td>
                <td style={css('padding:7px 10px')}>{picker(m)}</td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
      {list && list.length > 0 && !shown.length && <div style={css(box + 'padding:14px;' + mu)}>Keine Treffer für diese Auswahl.</div>}
      {(view === 'liste' ? groups.length : shown.length) > limit && <button onClick={() => setLimit(limit + 40)} style={css(btn + 'align-self:center')}>Mehr anzeigen ({(view === 'liste' ? groups.length : shown.length) - limit} weitere)</button>}
      <div style={css(mu)}>Merkmale mit „vermutet“ stammen aus dem Modellnamen, „ähnlich“ von einem gleich benannten Modell bei OpenRouter, „gesichert“ direkt von OpenRouter. Bei Konten außerhalb von OpenRouter fehlen Preis und Kontext, wenn die App kein gleich benanntes Modell dort findet. Ob ein Modell Werkzeuge kann, erscheint nur mit Angabe von OpenRouter.</div>
    </div>
  );
}
