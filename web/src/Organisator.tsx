// Seite «Organisator» im Reiter Vorhaben: Übersicht über alle eingegebenen Vorhaben mit Suche, Tag Filter, Auswahl und Arbeitspaketen.
// Die Daten und Regeln liegen im Backend (plan.ts); hier nur Anzeige und Bedienung. Eigene Zustände, damit PlanPanel nicht weiter wächst.
import React, { useMemo, useState } from 'react';
import { css } from './css';

type Act = (p: string, m: string, b?: unknown, ok?: string) => Promise<any>;
type Props = {
  view: any; items: any[]; act: Act; openDetail: (id: string) => void; notify: (m: string) => void;
  laeuft: boolean; startRun: () => Promise<any>;
};

const TAGCOL: Record<string, string> = { UI: '#7aa2f7', Funktion: '#2dd4b0', Server: '#c792ea', Agenten: '#f0b429', Einspielen: '#ff9e64', Daten: '#4fd1ff', Aufräumen: '#8a93a0', Sonstiges: '#8a93a0' };
const PKCOL = ['#7aa2f7', '#ff9e64', '#c792ea', '#f0b429', '#4fd1ff', '#2dd4b0'];
const tagCol = (t: string) => TAGCOL[t] || '#8a93a0';
const mono = "font-family:'JetBrains Mono',monospace;";
const small = 'font-size:11.5px;color:var(--mu);';
const btn = 'flex:0 0 auto;height:28px;padding:0 10px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:12px;';
const btnOn = btn + 'background:var(--acc);color:var(--onacc);border-color:var(--acc);font-weight:700;';
const ghost = 'border:0;background:transparent;color:var(--mu);cursor:pointer;padding:2px 6px;font-size:12px;border-radius:6px;';
const kopf = 'font-size:10.5px;letter-spacing:.04em;color:var(--mu);';
const nr = (id: string) => id.slice(2);
const erledigt = (s: string) => s === 'umgesetzt' || s === 'fertig';

function tagChip(t: string) {
  const c = tagCol(t);
  return <span key={t} style={css('padding:0 6px;border-radius:5px;font-size:10.5px;font-weight:600;background:' + c + '22;color:' + c)}>{t}</span>;
}
function tagFilterChip(label: string, color: string, on: boolean, n: number, click: () => void) {
  return (
    <button key={label} aria-pressed={on} onClick={click}
      style={css('cursor:pointer;padding:2px 9px;border-radius:999px;font-size:11.5px;border:1px solid ' + (on ? color : 'var(--bd)') + ';background:' + (on ? color + '22' : 'transparent') + ';color:' + (on ? color : 'var(--mu)') + ';' + (on ? 'font-weight:600;' : ''))}>
      {label} <span style={css('opacity:.7')}>{n}</span>
    </button>
  );
}
const tagLabel = (iso: string) => {
  const d = new Date(iso); if (isNaN(d.getTime())) return '';
  const heute = new Date(); const tag0 = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((tag0(heute) - tag0(d)) / 86400000);
  if (diff <= 0) return 'HEUTE'; if (diff === 1) return 'GESTERN';
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace(',', '').toUpperCase();
};
const alter = (iso: string) => {
  const d = new Date(iso); if (isNaN(d.getTime())) return '';
  const ms = Date.now() - d.getTime(); const h = Math.floor(ms / 3600000);
  if (h < 1) return 'vor ' + Math.max(1, Math.round(ms / 60000)) + ' Min'; if (h < 24) return 'vor ' + h + ' Std';
  const t = Math.floor(h / 24); return 'vor ' + t + (t === 1 ? ' Tag' : ' Tagen');
};

export function Organisator({ view, items, act, openDetail, notify, laeuft, startRun }: Props) {
  const [q, setQ] = useState(''); const [tag, setTag] = useState(''); const [status, setStatus] = useState<'offen' | 'ohne' | 'erledigt'>('offen');
  const [sel, setSel] = useState<string[]>([]); const [menu, setMenu] = useState(false); const [neu, setNeu] = useState('');
  const [paketId, setPaketId] = useState<string | null>(null); const [umbenennen, setUmbenennen] = useState<string | null>(null);
  const [sure, setSure] = useState(''); const [busy, setBusy] = useState(false);
  const pakete: any[] = view?.pakete || []; const tagListe: string[] = view?.tagListe || [];
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const pkOf = (id: string | null | undefined) => pakete.find((k) => k.id === id);
  const pkFarbe = (id: string) => PKCOL[Math.max(0, pakete.findIndex((k) => k.id === id)) % PKCOL.length];
  const alle = items.filter((i) => !i.gruppe);
  const ohneTags = alle.filter((i) => !(i.tags || []).length && i.status !== 'verworfen').length;

  // Tags mit Zählern: erst die feste Liste, dann Eigene
  const zaehl = new Map<string, number>(); for (const i of alle) for (const t of i.tags || []) zaehl.set(t, (zaehl.get(t) || 0) + 1);
  const tagReihe = [...tagListe.filter((t) => zaehl.has(t)), ...[...zaehl.keys()].filter((t) => !tagListe.includes(t))];

  const passt = (i: any) => {
    if (tag && !(i.tags || []).includes(tag)) return false;
    const s = q.trim().toLowerCase();
    if (s) { const hay = ('nr. ' + nr(i.id) + ' ' + i.titel + ' ' + (i.bereich || '') + ' ' + (i.tags || []).join(' ') + ' ' + (pkOf(i.paket)?.name || '')).toLowerCase(); if (!s.split(/\s+/).every((w) => hay.includes(w))) return false; }
    return true;
  };
  const inStatus = (i: any) => status === 'offen' ? (i.status === 'offen' || i.status === 'bearbeitung') : status === 'ohne' ? ((i.status === 'offen' || i.status === 'bearbeitung') && !i.paket) : erledigt(i.status);
  const zahl = { offen: alle.filter((i) => i.status === 'offen' || i.status === 'bearbeitung').length, ohne: alle.filter((i) => (i.status === 'offen' || i.status === 'bearbeitung') && !i.paket).length, erledigt: alle.filter((i) => erledigt(i.status)).length };
  const sichtbar = alle.filter((i) => passt(i) && inStatus(i)).sort((a, b) => String(b.erstellt || '').localeCompare(String(a.erstellt || '')) || Number(nr(b.id)) - Number(nr(a.id)));
  const wahl = sel.filter((id) => byId.has(id));
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const run = async (f: () => Promise<any>) => { if (busy) return; setBusy(true); try { return await f(); } finally { setBusy(false); } };
  const zuordnen = (pid: string | null, ids: string[], ok?: string) => run(async () => { const r = await act('/pakete/zuordnen', 'POST', { paket: pid, ids }, ok); if (r) { setSel([]); setMenu(false); } return r; });
  const anlegen = () => run(async () => { const name = neu.trim(); if (!name) { notify('Bitte gib dem Paket einen Namen'); return; } const r = await act('/pakete', 'POST', { name, ids: wahl }, 'Paket «' + name + '» angelegt'); if (r) { setSel([]); setMenu(false); setNeu(''); } });

  const zeile = (i: any, optionen: { cb?: boolean; paketPille?: boolean; sortieren?: boolean; raus?: boolean } = {}) => {
    const an = sel.includes(i.id); const fertig = erledigt(i.status); const tot = i.status === 'verworfen';
    const pk = optionen.paketPille ? pkOf(i.paket) : null;
    return (
      <div key={i.id} style={css('padding:7px 9px;border-radius:9px;border:1px solid ' + (an ? 'var(--acc)' : 'var(--bd)') + ';background:' + (an ? 'color-mix(in srgb,var(--acc) 12%,var(--pan))' : 'var(--pan)') + ';display:flex;flex-direction:column;gap:5px;' + (fertig || tot ? 'opacity:.7;' : ''))}>
        <div style={css('display:flex;align-items:center;gap:8px')}>
          {optionen.cb && <input type="checkbox" checked={an} onChange={() => toggle(i.id)} aria-label={'Nr. ' + nr(i.id) + ' auswählen'} style={css('flex:0 0 auto;width:15px;height:15px;accent-color:var(--acc);margin:0;cursor:pointer')} />}
          {fertig && <span style={css('color:var(--ok);flex:0 0 auto')} title={i.status === 'fertig' ? 'fertig' : 'umgesetzt, wartet auf dein Passt'}>{i.status === 'fertig' ? '✓' : '◐'}</span>}
          <button onClick={() => openDetail(i.id)} title="Detail öffnen" style={css('all:unset;cursor:pointer;display:flex;align-items:center;gap:8px;flex:1 1 0;min-width:0')}>
            <span style={css(mono + 'font-size:11px;color:var(--mu);flex:0 0 auto')}>Nr. {nr(i.id)}</span>
            <span style={css('flex:1 1 0;min-width:0;font-weight:600;font-size:12.5px;overflow-wrap:anywhere;' + (fertig || tot ? 'text-decoration:line-through;' : ''))}>{i.titel}</span>
          </button>
          {!optionen.sortieren && <span style={css('color:var(--mu);font-size:10.5px;flex:0 0 auto')}>{alter(i.erstellt || '')}</span>}
          {optionen.sortieren && i.status === 'offen' && <>
            <button onClick={() => schiebe(i.id, -1)} aria-label="Im Paket nach vorn" title="Im Paket nach vorn" style={css(ghost + 'padding:0 4px')}>▲</button>
            <button onClick={() => schiebe(i.id, 1)} aria-label="Im Paket nach hinten" title="Im Paket nach hinten" style={css(ghost + 'padding:0 4px')}>▼</button>
          </>}
          {optionen.raus && <button onClick={() => zuordnen(null, [i.id], 'Aus dem Paket genommen')} aria-label="Aus dem Paket nehmen" title="Aus dem Paket nehmen" style={css(ghost + 'padding:0 4px')}>✕</button>}
        </div>
        <div style={css('display:flex;flex-wrap:wrap;gap:4px;' + (optionen.cb ? 'padding-left:23px;' : ''))}>
          {(i.tags || []).map(tagChip)}
          {pk && <button onClick={() => setPaketId(pk.id)} title="Paket öffnen" style={css('cursor:pointer;padding:0 6px;border-radius:5px;font-size:10.5px;background:transparent;border:1px solid ' + pkFarbe(pk.id) + '66;color:' + pkFarbe(pk.id))}>▣ {pk.name}</button>}
        </div>
      </div>
    );
  };
  // Reihenfolge innerhalb eines Pakets: mit dem nächsten offenen Nachbarn im Paket die Plätze tauschen
  const schiebe = (id: string, dir: -1 | 1) => {
    const k = pkOf(byId.get(id)?.paket); if (!k) return;
    const offene = (k.ids as string[]).filter((x) => byId.get(x)?.status === 'offen'); const at = offene.indexOf(id); const nb = offene[at + dir]; if (!nb) return;
    const seq = items.map((x) => x.id); const a = seq.indexOf(id); const b = seq.indexOf(nb); [seq[a], seq[b]] = [seq[b], seq[a]];
    run(() => act('/order', 'POST', { order: seq }));
  };

  // ---------- Paket geöffnet ----------
  const paket = pkOf(paketId);
  if (paketId && !paket) setTimeout(() => setPaketId(null), 0);
  if (paket) {
    const its = (paket.ids as string[]).map((x) => byId.get(x)).filter(Boolean);
    const offene = its.filter((i) => i.status === 'offen'); const farbe = pkFarbe(paket.id);
    const pct = paket.total ? Math.round(100 * paket.done / paket.total) : 0;
    const tags = [...new Set(its.flatMap((i) => i.tags || []))];
    const einreihen = (stopp: boolean) => run(async () => {
      const r = await act('/pakete/' + paket.id + '/einreihen', 'POST', { stopp }, stopp ? undefined : 'Paket als Block eingereiht');
      if (r && stopp) { const s = await startRun(); if (s) notify('Paket wird abgearbeitet, danach hält der Lauf an'); }
    });
    return (
      <div style={css('flex:1 1 0;min-height:0;display:flex;flex-direction:column')}>
        <div style={css('flex:0 0 auto;padding:8px 12px 6px;display:flex;flex-direction:column;gap:8px')}>
          <button onClick={() => { setPaketId(null); setUmbenennen(null); setSure(''); }} style={css(ghost + 'align-self:flex-start;padding-left:0')}>‹ Pakete</button>
          <div style={css('padding:10px 12px;border-radius:12px;border:1px solid var(--bd);border-left:3px solid ' + farbe + ';background:var(--pan);display:flex;flex-direction:column;gap:8px')}>
            <div style={css('display:flex;align-items:center;gap:8px')}>
              {umbenennen === null
                ? <><span style={css('font-weight:700;font-size:15px;flex:1 1 0;overflow-wrap:anywhere')}>{paket.name}</span><button onClick={() => setUmbenennen(paket.name)} style={css(ghost)}>umbenennen</button></>
                : <><input autoFocus value={umbenennen} maxLength={60} aria-label="Name des Pakets" onChange={(e) => setUmbenennen(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { run(async () => { const r = await act('/pakete/' + paket.id, 'PATCH', { name: umbenennen }); if (r) setUmbenennen(null); }); } if (e.key === 'Escape') setUmbenennen(null); }} style={css('flex:1 1 0;min-width:0;box-sizing:border-box;padding:5px 8px;border:1px solid var(--acc);border-radius:8px;background:var(--bg);color:var(--tx);font-size:13px')} />
                  <button onClick={() => run(async () => { const r = await act('/pakete/' + paket.id, 'PATCH', { name: umbenennen }); if (r) setUmbenennen(null); })} style={css(btnOn)}>Speichern</button></>}
            </div>
            <div style={css(small)}>{its.length} {its.length === 1 ? 'Vorhaben' : 'Vorhaben'}, {paket.done} von {paket.total} fertig, {offene.length} offen</div>
            <div style={css('height:5px;border-radius:3px;background:var(--bd);overflow:hidden')}><div style={css('width:' + pct + '%;height:100%;background:var(--ok)')} /></div>
            {tags.length > 0 && <div style={css('display:flex;gap:4px;flex-wrap:wrap')}>{tags.map(tagChip)}</div>}
          </div>
        </div>
        <div className="sbscroll" style={css('flex:1 1 0;min-height:0;overflow-y:auto;padding:2px 12px 10px;display:flex;flex-direction:column;gap:6px')}>
          <div style={css(kopf)}>REIHENFOLGE IM PAKET</div>
          {its.map((i) => zeile(i, { sortieren: true, raus: true }))}
          {its.length === 0 && <div style={css(small)}>Das Paket ist leer. Wähle in der Übersicht Vorhaben aus und füge sie hinzu.</div>}
        </div>
        <div style={css('flex:0 0 auto;padding:10px 12px 12px;border-top:1px solid var(--bd);background:var(--pan);display:flex;flex-direction:column;gap:8px')}>
          <div style={css('display:flex;gap:8px;flex-wrap:wrap')}>
            <button disabled={busy || laeuft || !offene.length} onClick={() => einreihen(true)} title={laeuft ? 'Es läuft schon eine Abarbeitung' : !offene.length ? 'Im Paket ist nichts mehr offen' : 'Reiht die offenen Vorhaben als Block vorn ein, setzt die Stopplinie ans Paketende und startet'} style={css(btnOn + 'flex:1 1 auto;height:34px;font-size:13px;' + (busy || laeuft || !offene.length ? 'opacity:.45;cursor:default;' : ''))}>▶ Paket abarbeiten</button>
            <button disabled={busy || !offene.length} onClick={() => einreihen(false)} style={css(btn + 'height:34px;' + (!offene.length ? 'opacity:.45;cursor:default;' : ''))}>Als Block einreihen</button>
          </div>
          <div style={css(small + 'line-height:1.5')}>Abarbeiten und Einreihen nehmen nur die {offene.length} offenen Vorhaben mit. Erledigte bleiben im Paket und zählen im Fortschritt mit. Die Stopplinie steht am Ende des Pakets, danach hält der Lauf an.</div>
          <div style={css('display:flex;gap:14px;flex-wrap:wrap;align-items:center')}>
            <button disabled={busy || !offene.length} onClick={() => run(() => act('/order', 'POST', { order: items.map((x) => x.id), niedrig: { ids: offene.map((x: any) => x.id), wert: true } }, 'Paket in der niedrigen Priorität'))} style={css(ghost)}>Niedrige Priorität</button>
            <button disabled={busy} onClick={() => { if (sure === 'aufloesen') { setSure(''); run(async () => { const r = await act('/pakete/' + paket.id, 'DELETE', undefined, 'Paket aufgelöst, die Vorhaben bleiben erhalten'); if (r) setPaketId(null); }); } else { setSure('aufloesen'); setTimeout(() => setSure(''), 4000); } }} style={css(ghost)}>{sure === 'aufloesen' ? 'Wirklich auflösen?' : 'Paket auflösen'}</button>
            <button disabled={busy || !offene.length} onClick={() => { if (sure === 'verwerfen') { setSure(''); run(async () => { for (const i of offene) await act('/items/' + i.id, 'PATCH', { status: 'verworfen' }); notify(offene.length + ' Vorhaben verworfen'); }); } else { setSure('verwerfen'); setTimeout(() => setSure(''), 4000); } }} style={css(ghost + 'color:var(--err)')}>{sure === 'verwerfen' ? 'Wirklich alle ' + offene.length + ' verwerfen?' : 'Alle offenen verwerfen'}</button>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Übersicht ----------
  const gruppen: { tag: string; liste: any[] }[] = [];
  for (const i of sichtbar) { const t = tagLabel(i.erstellt || ''); const g = gruppen[gruppen.length - 1]; if (g && g.tag === t) g.liste.push(i); else gruppen.push({ tag: t || 'OHNE DATUM', liste: [i] }); }
  const tabs: [typeof status, string, number][] = [['offen', 'Offen', zahl.offen], ['ohne', 'Ohne Paket', zahl.ohne], ['erledigt', 'Erledigt', zahl.erledigt]];
  const tagsErgaenzen = () => run(async () => { notify('Der Einschätzer vergibt Tags, das dauert einen Moment …'); const r = await act('/tags', 'POST', {}); if (r) notify('Tags für ' + (r.gesetzt ?? 0) + ' Vorhaben ergänzt'); });
  return (
    <div style={css('flex:1 1 0;min-height:0;display:flex;flex-direction:column;position:relative')}>
      <div style={css('flex:0 0 auto;padding:8px 12px 0;display:flex;flex-direction:column;gap:8px')}>
        <div style={css('display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:9px;border:1px solid var(--bd);background:var(--pan)')}>
          <span style={css('color:var(--mu)')} aria-hidden="true">⌕</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Alle Vorhaben durchsuchen" placeholder="Alle Vorhaben durchsuchen: Titel, Nummer, Tag" style={css('flex:1 1 0;min-width:0;border:0;outline:0;background:transparent;color:var(--tx);font-size:12.5px')} />
          {q && <button onClick={() => setQ('')} aria-label="Suche leeren" style={css(ghost + 'padding:0 4px')}>✕</button>}
        </div>
        {tagReihe.length > 0 && <div style={css('display:flex;flex-wrap:wrap;gap:5px')}>
          {tagFilterChip('Alle', 'var(--acc)', !tag, alle.length, () => setTag(''))}
          {tagReihe.map((t) => tagFilterChip(t, tagCol(t), tag === t, zaehl.get(t) || 0, () => setTag(tag === t ? '' : t)))}
        </div>}
        {ohneTags > 0 && <div style={css(small + 'display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
          <span>{ohneTags} Vorhaben haben noch keinen Tag.</span>
          <button disabled={busy} onClick={tagsErgaenzen} title="Eine kleine Anfrage an den Einschätzer, höchstens 60 Vorhaben je Durchgang" style={css(btn + 'height:24px;font-size:11.5px')}>Tags ergänzen</button>
        </div>}
        <div style={css('display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--mu)')}>
          {tabs.map(([id, t, n]) => <button key={id} aria-pressed={status === id} onClick={() => setStatus(id)} style={css('border:0;cursor:pointer;padding:2px 8px;border-radius:6px;font-size:11.5px;' + (status === id ? 'background:var(--pan2,var(--pan));color:var(--tx);' : 'background:transparent;color:var(--mu);'))}>{t} {n}</button>)}
          <span style={css('flex:1 1 0')} /><span>Neueste zuerst</span>
        </div>
      </div>
      <div className="sbscroll" style={css('flex:1 1 0;min-height:0;overflow-y:auto;padding:8px 12px ' + (wahl.length ? '64px' : '12px') + ';display:flex;flex-direction:column;gap:6px')}>
        {pakete.length > 0 && !q && !tag && status !== 'erledigt' && <>
          <div style={css(kopf)}>PAKETE {pakete.length}</div>
          {pakete.map((k) => (
            <button key={k.id} onClick={() => setPaketId(k.id)} style={css('text-align:left;cursor:pointer;color:var(--tx);padding:8px 10px;border-radius:10px;border:1px solid var(--bd);border-left:3px solid ' + pkFarbe(k.id) + ';background:var(--pan);display:flex;flex-direction:column;gap:6px;font-size:12.5px')}>
              <span style={css('display:flex;align-items:center;gap:8px')}><span style={css('font-weight:600;flex:1 1 0;overflow-wrap:anywhere')}>{k.name}</span><span style={css(small)}>{k.done} von {k.total} fertig</span><span style={css('color:var(--mu)')}>▸</span></span>
              <span style={css('display:block;height:4px;border-radius:2px;background:var(--bd);overflow:hidden')}><span style={css('display:block;height:100%;background:' + pkFarbe(k.id) + ';width:' + (k.total ? Math.round(100 * k.done / k.total) : 0) + '%')} /></span>
            </button>
          ))}
        </>}
        {sichtbar.length > 1 && <div style={css(small + 'display:flex;align-items:center;gap:8px;margin-top:4px')}>
          <button onClick={() => setSel(sichtbar.map((i) => i.id))} style={css(ghost + 'padding-left:0')}>Alle {sichtbar.length} sichtbaren auswählen</button>
          <span style={css('flex:1 1 0')} />
          {wahl.length > 0 && <button onClick={() => setSel([])} style={css(ghost)}>Auswahl aufheben</button>}
        </div>}
        {gruppen.map((g) => <React.Fragment key={g.tag}><div style={css(kopf + 'margin-top:6px')}>{g.tag}</div>{g.liste.map((i) => zeile(i, { cb: true, paketPille: true }))}</React.Fragment>)}
        {sichtbar.length === 0 && <div style={css(small + 'font-size:12.5px;line-height:1.5;padding:8px 2px')}>{alle.length === 0 ? 'Noch keine Vorhaben eingegeben.' : 'Nichts gefunden. Probiere einen anderen Filter oder Suchbegriff.'}</div>}
      </div>
      {wahl.length > 0 && <>
        {menu && (
          <div role="dialog" aria-label="In welches Paket?" style={css('position:absolute;right:8px;bottom:58px;width:min(320px,calc(100% - 16px));border:1px solid var(--acc);border-radius:12px;background:var(--pan);box-shadow:0 12px 40px rgba(0,0,0,.5);padding:8px;display:flex;flex-direction:column;gap:4px;z-index:5')}>
            <div style={css(kopf + 'padding:2px 6px')}>IN WELCHES PAKET?</div>
            {pakete.map((k) => <button key={k.id} disabled={busy} onClick={() => zuordnen(k.id, wahl, wahl.length + ' Vorhaben in «' + k.name + '»')} style={css('text-align:left;cursor:pointer;color:var(--tx);border:0;background:transparent;padding:7px 8px;border-radius:7px;display:flex;align-items:center;gap:8px;font-size:12.5px')}>
              <span style={css('width:8px;height:8px;border-radius:2px;flex:0 0 auto;background:' + pkFarbe(k.id))} /><span style={css('flex:1 1 0;overflow-wrap:anywhere')}>{k.name}</span><span style={css(small)}>{k.ids.length} Vorhaben</span></button>)}
            {pakete.length > 0 && <div style={css('margin:2px 0;border-top:1px solid var(--bd)')} />}
            <div style={css('display:flex;gap:6px;padding:2px')}>
              <input value={neu} maxLength={60} onChange={(e) => setNeu(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') anlegen(); }} placeholder="Neues Paket: Name" aria-label="Name des neuen Pakets" style={css('flex:1 1 0;min-width:0;box-sizing:border-box;padding:6px 9px;border:1px solid var(--acc);border-radius:8px;background:var(--bg);color:var(--tx);font-size:12.5px')} />
              <button disabled={busy || !neu.trim()} onClick={anlegen} style={css('cursor:pointer;padding:6px 12px;border-radius:8px;border:1px solid var(--acc);background:transparent;color:var(--acc);font-weight:600;font-size:12.5px;' + (!neu.trim() ? 'opacity:.45;cursor:default;' : ''))}>Anlegen</button>
            </div>
          </div>
        )}
        <div style={css('position:absolute;left:0;right:0;bottom:0;padding:10px 12px 12px;border-top:1px solid var(--bd);background:var(--pan);display:flex;align-items:center;gap:10px')}>
          <span style={css('font-weight:600;font-size:12.5px')}>{wahl.length} ausgewählt</span>
          <button onClick={() => { setSel([]); setMenu(false); }} style={css(ghost)}>Auswahl aufheben</button>
          <span style={css('flex:1 1 0')} />
          <button onClick={() => setMenu(!menu)} aria-expanded={menu} style={css('display:inline-flex;align-items:center;gap:7px;cursor:pointer;padding:7px 14px;border-radius:9px;border:0;background:var(--acc);color:var(--onacc);font-weight:700;font-size:12.5px')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M7 3v5h8V3" /><path d="M7 21v-7h10v7" /></svg>Hinzufügen
          </button>
        </div>
      </>}
    </div>
  );
}
