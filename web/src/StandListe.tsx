// Die Liste des Reiters Stand: drei offene Gruppen, der Eingang und «Alles andere» mit Filter.
// Zeilen lassen sich ziehen: in eine andere Gruppe oder innerhalb von «Als Nächstes» an eine Stelle.
import React, { useState } from 'react';
import { css } from './css';
import { alterText, GEWICHT, istFertig, knoepfe, passt, REST, unterzeile, zeichenVon, zustandVon, type Filter, type Knopf, type StandEintrag } from './standModel';
import type { Eingang } from './standDaten';

type Props = {
  g: { wartet: StandEintrag[]; laeuft: StandEintrag[]; naechstes: StandEintrag[]; eingeklappt: StandEintrag[] };
  themen: string[]; wellen: string[]; eingang: Eingang[];
  gewaehlt: string | null;
  aufEintrag: (id: string) => void;
  aktion: (id: string, a: Knopf) => void;
  zustand: (id: string, z: string) => void;
  ordnen: (ids: string[], vor?: string) => void;
  eingangZu: (id: string, thema: string) => void;
  eingangWeg: (id: string) => void;
};

const klein = 'font-size:12px;color:var(--mu);line-height:1.5;';
const kopfZeile = 'font-size:10.5px;letter-spacing:.05em;color:var(--mu);text-transform:uppercase;';
const knoepfchen = 'padding:3px 8px;font-size:11.5px;border:1px solid var(--bd);border-radius:7px;background:var(--pan);color:var(--mu);cursor:pointer;';
const griff = 'flex:0 0 auto;padding:4px 5px;color:var(--mu);cursor:grab;user-select:none;touch-action:none;';

// Was gerade gezogen wird, merken wir uns außerhalb von React: beim Ziehen über eine Zeile
// darf der Browser seine Daten noch nicht herausgeben.
let gezogen = '';

function Zeile({ e, an, auf, aktion, vor, setzeVor, ablegen }: {
  e: StandEintrag; an: boolean; auf: () => void; aktion: (id: string, a: Knopf) => void;
  vor?: () => void; setzeVor?: (id: string) => void; ablegen?: (id: string, vor: string) => void;
}) {
  const z = zustandVon(e);
  const kn = knoepfe(e);
  const zieh = !istFertig(e) && e.zustand !== 'wartet';
  return (
    <div
      role="button" tabIndex={0}
      onClick={auf}
      onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); auf(); } }}
      draggable={zieh}
      onDragStart={(ev) => { gezogen = e.id; ev.dataTransfer.setData('text/plain', e.id); ev.dataTransfer.effectAllowed = 'move'; }}
      onDragEnd={() => { gezogen = ''; }}
      onDragOver={(ev) => { if (gezogen && setzeVor && gezogen !== e.id) { ev.preventDefault(); setzeVor(e.id); } }}
      onDrop={(ev) => { if (!ablegen) return; ev.preventDefault(); ev.stopPropagation(); const id = gezogen || ev.dataTransfer.getData('text/plain'); if (id) ablegen(id, e.id); }}
      style={css('display:flex;align-items:center;gap:8px;padding:7px 9px;border:1px solid ' + (an ? 'var(--acc)' : 'var(--bd)') + ';border-top-color:' + (vor ? 'var(--acc)' : an ? 'var(--acc)' : 'var(--bd)') + ';border-radius:9px;background:' + (an ? 'color-mix(in srgb,var(--acc) 9%,var(--pan2))' : 'var(--pan2)') + ';color:var(--tx);cursor:pointer;font-size:13px')}
    >
      {zieh
        ? <span style={css(griff)} title="Ziehen" aria-hidden>⠿</span>
        : <span style={css('flex:0 0 11px')} />}
      <span style={css('flex:0 0 14px;text-align:center;color:' + z.c)} title={z.t} aria-label={z.t}>{zeichenVon(e)}</span>
      <span style={css('flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:1px')}>
        <span style={css('font-weight:600;overflow-wrap:anywhere')}>{e.titel}</span>
        <span style={css('font-size:11px;color:var(--mu);overflow-wrap:anywhere')}>{unterzeile(e)}{e.welle ? ' · Welle ' + e.welle : ''}</span>
      </span>
      <span style={css('flex:0 0 auto;font-size:10.5px;color:var(--mu)')}>{GEWICHT[e.gewicht] || ''}</span>
      {kn.length > 0 && (
        <span style={css('flex:0 0 auto;display:flex;gap:4px')}>
          {kn.map((k) => (
            <button key={k.a} onClick={(ev) => { ev.stopPropagation(); aktion(e.id, k.a); }} style={css(knoepfchen)}>{k.t}</button>
          ))}
        </span>
      )}
    </div>
  );
}

function Gruppe({ k, titel, zusatz, liste, hinweis, gewaehlt, auf, aktion, zustand, ordnen }: {
  k: string; titel: string; zusatz?: string; liste: StandEintrag[]; hinweis: string;
  gewaehlt: string | null; auf: (id: string) => void; aktion: (id: string, a: Knopf) => void;
  zustand: (id: string, z: string) => void; ordnen: (ids: string[], vor?: string) => void;
}) {
  const [ueber, setUeber] = useState(false);
  const [vorId, setVorId] = useState('');
  // «Als Nächstes» nimmt die Reihenfolge; die anderen beiden Gruppen den Zustand.
  const ablegen = (id: string, vor: string) => {
    if (k === 'naechstes') {
      // Die gezogene Zeile selbst mitspielen lassen: erst herausnehmen, dann vor der Zielzeile einsetzen
      // (oder ans Ende stellen, wenn auf die leere Gruppe gezogen wurde).
      const ids = liste.map((e) => e.id).filter((x) => x !== id);
      const i = vor ? ids.indexOf(vor) : -1;
      if (i >= 0) ids.splice(i, 0, id); else ids.push(id);
      ordnen(ids, id);
      setVorId('');
      return;
    }
    zustand(id, k === 'laeuft' ? 'inArbeit' : 'wartet');
    setVorId('');
  };
  return (
    <div
      data-gruppe={k}
      onDragOver={(ev) => { if (gezogen) { ev.preventDefault(); setUeber(true); } }}
      onDragLeave={() => setUeber(false)}
      onDrop={(ev) => {
        ev.preventDefault(); setUeber(false);
        const id = gezogen || ev.dataTransfer.getData('text/plain');
        if (id) ablegen(id, '');
      }}
      style={css('display:flex;flex-direction:column;gap:6px;border-radius:12px;padding:4px;' + (ueber ? 'outline:2px solid var(--acc);outline-offset:2px;background:color-mix(in srgb,var(--acc) 6%,transparent);' : ''))}
    >
      <div style={css(kopfZeile)}>{titel} <span style={css('color:var(--mu);text-transform:none;letter-spacing:0')}>{liste.length ? '· ' + liste.length : ''}{zusatz ? ' · ' + zusatz : ''}</span></div>
      {liste.length === 0 && <div style={css(klein)}>{hinweis}</div>}
      {liste.map((e) => (
        <Zeile key={e.id} e={e} an={gewaehlt === e.id} auf={() => auf(e.id)} aktion={aktion}
          vor={k === 'naechstes' && vorId === e.id ? (() => null) : undefined}
          setzeVor={k === 'naechstes' ? setVorId : undefined}
          ablegen={ablegen} />
      ))}
    </div>
  );
}

export function StandListe({ g, themen, wellen, eingang, gewaehlt, aufEintrag, aktion, zustand, ordnen, eingangZu, eingangWeg }: Props) {
  const [restAuf, setRestAuf] = useState(false);
  const [ansicht, setAnsicht] = useState<'zustand' | 'thema'>('zustand');
  const [filter, setFilter] = useState<Filter>({ thema: '', welle: '' });
  const [erledigtZeigen, setErledigtZeigen] = useState(false);
  const alle = [...g.wartet, ...g.laeuft, ...g.naechstes, ...g.eingeklappt];
  const offenIds = new Set([...g.wartet, ...g.laeuft, ...g.naechstes].map((e) => e.id));

  const gefiltert = (liste: StandEintrag[]) => liste.filter((e) => passt(e, filter));
  const restListe = alle.filter((e) => !offenIds.has(e.id));
  const nachThema = themen.length ? themen : [...new Set(alle.map((e) => e.thema))];

  return (
    <div style={css('display:flex;flex-direction:column;gap:14px')}>
      <Gruppe k="wartet" titel="Wartet auf dich" liste={gefiltert(g.wartet)} hinweis="Nichts wartet auf deine Abnahme." gewaehlt={gewaehlt} auf={aufEintrag} aktion={aktion} zustand={zustand} ordnen={ordnen} />
      <Gruppe k="laeuft" titel="Läuft" liste={gefiltert(g.laeuft)} hinweis="Gerade läuft nichts." gewaehlt={gewaehlt} auf={aufEintrag} aktion={aktion} zustand={zustand} ordnen={ordnen} />
      <Gruppe k="naechstes" titel="Als Nächstes" zusatz="Vorhaben, der Reihe nach" liste={gefiltert(g.naechstes)} hinweis="Zieh einen Eintrag hierher." gewaehlt={gewaehlt} auf={aufEintrag} aktion={aktion} zustand={zustand} ordnen={ordnen} />

      {eingang.length > 0 && (
        <div style={css('display:flex;flex-direction:column;gap:6px')}>
          <div style={css(kopfZeile)}>Neu im Eingang <span style={css('color:var(--mu);text-transform:none;letter-spacing:0')}>· {eingang.length}</span></div>
          {eingang.map((x) => (
            <div key={x.id} style={css('display:flex;align-items:center;gap:8px;padding:7px 9px;border:1px dashed var(--bd);border-radius:9px;background:var(--pan);font-size:12.5px')}>
              <span style={css('flex:1 1 0;min-width:0;overflow-wrap:anywhere')}>{x.text}</span>
              <button onClick={() => eingangZu(x.id, x.thema || 'Allgemein')} style={css(knoepfchen)}>Zu {x.thema || 'Allgemein'}</button>
              <button onClick={() => eingangWeg(x.id)} style={css(knoepfchen)}>Ignorieren</button>
            </div>
          ))}
        </div>
      )}

      <div style={css('display:flex;flex-direction:column;gap:8px;margin-top:6px')}>
        <button onClick={() => setRestAuf((a) => !a)} aria-expanded={restAuf}
          style={css('align-self:flex-start;display:flex;align-items:center;gap:6px;border:0;background:none;color:var(--mu);cursor:pointer;padding:6px 2px;font-size:12.5px')}>
          <span style={css('transition:transform .2s;transform:rotate(' + (restAuf ? '90deg' : '0deg') + ')')}>▸</span>
          Alles andere ({restListe.filter((e) => !istFertig(e)).length} offen, dazu Erledigtes)
        </button>

        {restAuf && (
          <div style={css('display:flex;flex-direction:column;gap:10px;padding-left:2px')}>
            <div style={css('display:flex;gap:6px;flex-wrap:wrap;align-items:center')}>
              <button onClick={() => setAnsicht('zustand')} style={css(knoepfchen + (ansicht === 'zustand' ? 'border-color:var(--acc);color:var(--acc)' : ''))}>Nach Zustand</button>
              <button onClick={() => setAnsicht('thema')} style={css(knoepfchen + (ansicht === 'thema' ? 'border-color:var(--acc);color:var(--acc)' : ''))}>Nach Thema</button>
              <select aria-label="Thema" value={filter.thema} onChange={(ev) => setFilter((f) => ({ ...f, thema: ev.target.value }))}
                style={css('background:var(--bg);border:1px solid var(--bd);border-radius:8px;padding:3px 7px;font-size:12px;color:var(--tx)')}>
                <option value="">alle Themen</option>
                {nachThema.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <select aria-label="Welle" value={filter.welle} onChange={(ev) => setFilter((f) => ({ ...f, welle: ev.target.value }))}
                style={css('background:var(--bg);border:1px solid var(--bd);border-radius:8px;padding:3px 7px;font-size:12px;color:var(--tx)')}>
                <option value="">alle Wellen</option>
                {wellen.map((w) => <option key={w} value={w}>Welle {w}</option>)}
              </select>
              {(filter.thema || filter.welle) && <button onClick={() => setFilter({ thema: '', welle: '' })} style={css(knoepfchen)}>Filter löschen</button>}
            </div>

            {ansicht === 'zustand' && REST.map((r) => {
              const liste = gefiltert(restListe.filter(r.passt));
              if (!liste.length) return null;
              return (
                <div key={r.k} style={css('display:flex;flex-direction:column;gap:5px')}>
                  <div style={css(kopfZeile)}>{r.t} <span style={css('color:var(--mu);text-transform:none;letter-spacing:0')}>· {liste.length}</span></div>
                  {liste.map((e) => (
                    <button key={e.id} onClick={() => aufEintrag(e.id)} style={css('display:flex;align-items:center;gap:8px;padding:6px 9px;border:1px solid var(--bd);border-radius:9px;background:var(--pan);color:var(--tx);cursor:pointer;text-align:left;font-size:12.5px')}>
                      <span style={css('flex:0 0 14px;text-align:center;color:' + zustandVon(e).c)}>{zeichenVon(e)}</span>
                      <span style={css('flex:1 1 0;min-width:0;overflow-wrap:anywhere')}>{e.titel}</span>
                      <span style={css('font-size:10.5px;color:var(--mu);white-space:nowrap')}>{e.thema}{e.welle ? ' · W' + e.welle : ''} · {alterText(e)}</span>
                    </button>
                  ))}
                </div>
              );
            })}

            {ansicht === 'thema' && (
              <div style={css('display:flex;flex-direction:column;gap:10px')}>
                {nachThema.map((th) => {
                  const liste = alle.filter((e) => e.thema === th && passt(e, filter));
                  if (!liste.length) return null;
                  const vorn = liste.filter((e) => !istFertig(e)); const alt = liste.filter(istFertig);
                  return (
                    <div key={th} style={css('display:flex;flex-direction:column;gap:5px')}>
                      <div style={css(kopfZeile)}>{th} <span style={css('color:var(--mu);text-transform:none;letter-spacing:0')}>· {vorn.length} offen</span></div>
                      {vorn.map((e) => (
                        <button key={e.id} onClick={() => aufEintrag(e.id)} style={css('display:flex;align-items:center;gap:8px;padding:6px 9px;border:1px solid var(--bd);border-radius:9px;background:var(--pan);color:var(--tx);cursor:pointer;text-align:left;font-size:12.5px')}>
                          <span style={css('color:' + zustandVon(e).c)}>{zeichenVon(e)}</span>
                          <span style={css('flex:1 1 0;min-width:0;overflow-wrap:anywhere')}>{e.titel}</span>
                          <span style={css('font-size:10.5px;color:var(--mu);white-space:nowrap')}>{GEWICHT[e.gewicht] || ''}</span>
                        </button>
                      ))}
                      {alt.length > 0 && (
                        <button onClick={() => setErledigtZeigen((x) => !x)} style={css('align-self:flex-start;border:0;background:none;color:var(--mu);text-decoration:underline;cursor:pointer;font-size:11.5px;padding:2px 0')}>
                          {erledigtZeigen ? 'Erledigtes ausblenden' : alt.length + ' erledigt oder verworfen zeigen'}
                        </button>
                      )}
                      {erledigtZeigen && alt.map((e) => (
                        <button key={e.id} onClick={() => aufEintrag(e.id)} style={css('display:flex;align-items:center;gap:8px;padding:5px 9px;border:1px dashed var(--bd);border-radius:9px;background:transparent;color:var(--mu);cursor:pointer;text-align:left;font-size:12px')}>
                          <span>{zeichenVon(e)}</span><span style={css('flex:1 1 0;min-width:0;overflow-wrap:anywhere')}>{e.titel}</span>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
