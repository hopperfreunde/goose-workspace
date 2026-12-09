// Inhalte der Seiten Rezepte, Erweiterungen, Skills, Planer und Vorlagen, Einstellungen.
import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { Models } from './Models';
import { useLL, Roles, Accounts, Providers, GitHubBox, Speech } from './SettingsExtra';
import { Control } from './Control';
import { ChatVerhalten } from './ChatVerhalten';
import { UpdateBox } from './UpdateBox';
import { Werkstatt } from './Werkstatt';
import { VpnBox } from './VpnBox';

type Props = {
  tab: string; recipes: any[]; chatId: string | null; chatReady: boolean;
  projects?: { id: string; name: string }[]; projectId?: string | null;
  notify: (t: string) => void; pick: (description: string, start?: string) => Promise<string | null>; gooseVersion: string; onNav?: (tab: string) => void;
  stub?: string; stubZ?: number; onStubDone?: () => void;
};

const box = 'border:1px solid var(--bd);border-radius:12px;background:var(--pan);padding:14px 16px;';
const h3 = 'margin:0 0 6px;font-size:14px;font-weight:600;';
const mu = 'font-size:12.5px;color:var(--mu);';
const mono = "font-family:'JetBrains Mono',monospace;font-size:12px;overflow-wrap:anywhere;";
const btn = 'padding:7px 12px;border:1px solid var(--bd);border-radius:8px;background:transparent;color:var(--tx);cursor:pointer;font-size:13px;';
const sw = (on: boolean) => 'position:relative;flex:0 0 auto;width:36px;height:20px;padding:0;border:0;border-radius:10px;cursor:pointer;background:' + (on ? 'var(--acc)' : 'var(--bd)') + ';';
const knob = (on: boolean) => 'position:absolute;top:2px;width:16px;height:16px;border-radius:50%;background:' + (on ? 'var(--onacc)' : 'var(--mu)') + ';left:' + (on ? '18px' : '2px') + ';transition:left .12s';

function useSettings(notify: (t: string) => void) {
  const [s, setS] = useState<any>(null);
  const load = useCallback(() => api('/api/settings').then(setS).catch((e) => notify(e.message)), [notify]);
  useEffect(() => { load(); }, [load]);
  return { s, setS, load };
}

function General(p: Props & { part: 'general' | 'git' }) {
  const { s, setS } = useSettings(p.notify);
  if (!s) return <div style={css(mu)}>Wird geladen …</div>;
  const put = (body: any) => api('/api/settings', { method: 'PUT', body }).then(setS).catch((e) => p.notify(e.message));
  const save = (baseFolder: string) => put({ baseFolder });
  return (
    <div style={css('display:flex;flex-direction:column;gap:14px')}>
      {p.part === 'general' && <>
      <section style={css(box)}>
        <h3 style={css(h3)}>Basisordner für neue Projekte</h3>
        <div style={css(mu + 'margin-bottom:8px')}>Neue Projekte ohne eigenen Ordner entstehen hier. Die Umstellung gilt nur für neue Projekte, bestehende behalten ihren Ordner. Die zentrale Vorlage für .goose-agents liegt standardmäßig darin.</div>
        <div style={css(mono + 'padding:8px 10px;border:1px solid var(--bd);border-radius:8px;background:var(--bg)')}>{s.baseFolder}</div>
        <div style={css('display:flex;gap:8px;margin-top:8px')}>
          <button style={css(btn)} onClick={() => p.pick('Basisordner für neue Projekte wählen', s.baseFolder).then((f) => { if (f) save(f); })}>Ordner wählen</button>
          {s.baseFolder !== s.defaultBase && <button style={css(btn)} onClick={() => save('')}>Standard wiederherstellen</button>}
        </div>
      </section>
      </>}
      {p.part === 'git' && <>
      <section style={css(box)}>
        <h3 style={css(h3)}>Merge und Push</h3>
        <div style={css(mu + 'margin-bottom:10px')}>Nach jedem Lauf des Orchestrators prüft die App selbst: alle Pakete erledigt, keine Konflikte, keine verdächtigen Dateien, sauberer Projektordner. Bestehen alle Prüfungen, wird der Arbeitszweig lokal in den Basiszweig gemergt. Andernfalls bleibt es bei der manuellen Freigabe im Auftrag. Ein misslungener Merge wird zurückgenommen.</div>
        <label style={css('display:flex;align-items:center;gap:10px;font-size:13px;margin-bottom:8px')}><button role="switch" aria-checked={s.autoMerge} onClick={() => put({ autoMerge: !s.autoMerge })} style={css(sw(s.autoMerge))}><span style={css(knob(s.autoMerge))} /></button>Lokal automatisch mergen</label>
        <label style={css('display:flex;align-items:center;gap:10px;font-size:13px')}><button role="switch" aria-checked={s.autoPush} onClick={() => put({ autoPush: !s.autoPush })} style={css(sw(s.autoPush))}><span style={css(knob(s.autoPush))} /></button>Nach dem Merge automatisch zum Remote pushen (nur wenn eines eingerichtet ist)</label>
      </section>
      </>}
      {p.part === 'general' && <>
      <section style={css(box)}>
        <h3 style={css(h3)}>Ordner für lose Chats</h3>
        <div style={css(mu + 'margin-bottom:8px')}>Lose Chats ohne Projekt arbeiten in diesem Ordner. Die Umstellung gilt für neue lose Chats, bestehende behalten ihren Ordner.</div>
        <div style={css(mono + 'padding:8px 10px;border:1px solid var(--bd);border-radius:8px;background:var(--bg)')}>{s.looseFolder}</div>
        <div style={css('display:flex;gap:8px;margin-top:8px')}>
          <button style={css(btn)} onClick={() => p.pick('Ordner für lose Chats wählen', s.looseFolder).then((f) => { if (f) put({ looseFolder: f }); })}>Ordner wählen</button>
          {s.looseFolder !== s.defaultLoose && <button style={css(btn)} onClick={() => put({ looseFolder: '' })}>Standard wiederherstellen</button>}
        </div>
      </section>
      <section style={css(box)}>
        <h3 style={css(h3)}>Goose</h3>
        <div style={css(mono)}>{s.gooseBin}</div>
        <div style={css(mu + 'margin-top:6px')}>{p.gooseVersion}</div>
        <div style={css('margin-top:14px;padding-top:12px;border-top:1px solid var(--bd)')}>
          <label style={css('display:flex;align-items:center;gap:10px;font-size:13px')}><button role="switch" aria-checked={s.werkzeugpaar} onClick={() => put({ werkzeugpaar: !s.werkzeugpaar })} style={css(sw(s.werkzeugpaar))}><span style={css(knob(s.werkzeugpaar))} /></button>Werkzeugpaar-Zusammenfassung</label>
          <div style={css(mu + 'margin-top:6px')}>An: Goose fasst einzelne Werkzeugaufrufe samt Antwort zusammen, sobald sie alt sind. Das spart Platz nach und nach und ersetzt den großen Schnitt, nach dem ein Agent seinen ursprünglichen Auftrag erneut vorgesetzt bekommt und von vorn beginnt. Aus: Goose fasst erst zusammen, wenn das Kontextfenster fast voll ist, und zwar den ganzen Verlauf.</div>
          {s.werkzeugpaarWartet && <div style={css('margin-top:6px;font-size:12.5px;color:var(--warn)')}>Noch nicht übernommen: Die Einstellung greift, sobald Goose neu startet. Das passiert von selbst, sobald kein Chat mehr läuft.</div>}
        </div>
      </section>
      </>}
    </div>
  );
}


const STABS: [string, string][] = [['allgemein', 'Allgemein'], ['rollen', 'Rollen'], ['modelle', 'Modelle'], ['konten', 'Schlüssel und Konten'], ['kosten', 'Limits und Kosten'], ['anmeldungen', 'Anmeldungen'], ['vpn', 'TU VPN'], ['git', 'Git und Merge'], ['sprache', 'Sprache'], ['chatverhalten', 'Chatverhalten'], ['updates', 'Updates']];
function Settings(p: Props) {
  const [t, setT] = useState(p.stub || 'allgemein'); const [target, setTarget] = useState('');
  // Kommt der Wunsch von aussen (Hinweis in der Kopfleiste), springt die Seite auf diesen Stab und meldet ihn als erledigt.
  useEffect(() => { if (p.stub) { setT(p.stub); if (p.onStubDone) p.onStubDone(); } }, [p.stub, p.stubZ]);
  const ll = useLL(p.notify);
  const body = t === 'allgemein' ? <General {...p} part="general" /> : t === 'git' ? <General {...p} part="git" /> : t === 'rollen' ? <Roles ll={ll} notify={p.notify} goModels={(role) => { setTarget(role); setT('modelle'); }} /> : t === 'modelle' ? <Models ll={ll} notify={p.notify} target={target} onBack={() => { setTarget(''); setT('rollen'); }} />
    : t === 'konten' ? <Accounts ll={ll} notify={p.notify} /> : t === 'kosten' ? <Control ll={ll} notify={p.notify} /> : t === 'anmeldungen' ? <div style={css('display:flex;flex-direction:column;gap:14px')}><GitHubBox notify={p.notify} /><Providers notify={p.notify} /></div> : t === 'vpn' ? <VpnBox notify={p.notify} /> : t === 'chatverhalten' ? <ChatVerhalten notify={p.notify} /> : t === 'updates' ? <UpdateBox notify={p.notify} /> : <Speech notify={p.notify} />;
  return (
    <div style={css('display:flex;gap:18px;align-items:flex-start;width:100%')}>
      <nav style={css('flex:0 0 170px;display:flex;flex-direction:column;gap:2px;position:sticky;top:0')}>
        {STABS.map(([k, n]) => <button key={k} onClick={() => setT(k)} style={css('text-align:left;padding:7px 10px;border:0;border-radius:8px;font-size:13px;cursor:pointer;color:var(--tx);background:' + (t === k ? 'var(--bd)' : 'transparent') + ';font-weight:' + (t === k ? 600 : 400))}>{n}{(k === 'rollen' || k === 'modelle') && ll.ops.length ? ' •' : ''}</button>)}
      </nav>
      <div style={css('flex:1;min-width:0;max-width:1100px')}>{body}</div>
    </div>
  );
}

function Planner(p: Props) {
  const { s, setS } = useSettings(p.notify);
  if (!s) return <div style={css(mu)}>Wird geladen …</div>;
  const t = s.template;
  const imp = async (replace: boolean, from?: string) => {
    const f = from || await p.pick('Ordner .goose-agents oder ein Projekt mit .goose-agents wählen');
    if (!f) return;
    try { setS(await api('/api/template/import', { body: { from: f, replace } })); p.notify('Vorlage übernommen'); }
    catch (e: any) {
      if (/Ersetzen/.test(e.message) && window.confirm('Es gibt schon eine Vorlage. Die alte wird als Sicherung umbenannt und durch die neue ersetzt. Fortfahren?')) imp(true, f);
      else p.notify(e.message);
    }
  };
  return (
    <div style={css('display:flex;flex-direction:column;gap:14px;max-width:720px')}>
      <section style={css(box)}>
        <h3 style={css(h3)}>Vorlage für .goose-agents</h3>
        <div style={css(mu + 'margin-bottom:8px')}>Diese Vorlage wird bei neuen Projekten in den Projektordner kopiert, wenn die Option Agenten einrichten gewählt ist.</div>
        <div style={css(mono + 'padding:8px 10px;border:1px solid var(--bd);border-radius:8px;background:var(--bg)')}>{t.path}</div>
        <div style={css('margin-top:8px;font-size:13px;color:' + (t.exists ? 'var(--ok)' : 'var(--warn)'))}>{t.exists ? t.files.length + ' Dateien' : 'Noch keine Vorlage vorhanden. Neue Projekte werden ohne Agenten eingerichtet.'}</div>
        {t.exists && <div style={css(mono + 'margin-top:6px;color:var(--mu)')}>{t.files.map((f: string) => <div key={f}>{f}</div>)}</div>}
        <div style={css('display:flex;gap:8px;margin-top:10px')}>
          <button style={css(btn)} onClick={() => imp(false)}>{t.exists ? 'Aus Ordner ersetzen' : 'Aus Ordner übernehmen'}</button>
        </div>
        <div style={css(mu + 'margin-top:8px')}>Gewählt wird der Ordner .goose-agents selbst oder ein Projekt, das ihn enthält. Die Vorlage ist eine Kopie, spätere Änderungen am Original wirken nicht automatisch.</div>
      </section>
    </div>
  );
}

function Recipes(p: Props) {
  // Rezepte gelten für alle Projekte. Deshalb steht hier keine Hüterkarte mehr je Projekt: der Hüter, seine Fassungen
  // und der Prüfstand stehen zusammen auf der eigenen Seite «Werkstatt». Hier bleibt nur der Weg dorthin und die Liste.
  return (
    <div style={css('display:flex;flex-direction:column;gap:10px;max-width:720px')}>
      <section style={css(box + 'display:flex;flex-direction:column;gap:8px')}>
        <h3 style={css(h3)}>Werkstatt</h3>
        <div style={css(mu)}>Die Rezepte, mit denen alle Projekte laufen, liegen als lebende Dateien in der Werkstatt: mit Fassungen, Zeilenbilanz, Wirkung und dem Knopf zurück auf eine alte Fassung. Dort stehen auch der Hüter der Architektur und der Prüfstand, der im Leerlauf misst.</div>
        {p.onNav && <div><button onClick={() => p.onNav && p.onNav('werkstatt')} style={css(btn + 'border-color:var(--acc);color:var(--acc)')}>Werkstatt öffnen →</button></div>}
      </section>
      {p.recipes.length
        ? <>{p.recipes.map((r) => (
          <section key={r.id} style={css(box)}>
            <h3 style={css(h3)}>{r.title || r.id}</h3>
            <div style={css(mu)}>{r.description}</div>
            <div style={css(mono + 'margin-top:8px;color:var(--mu)')}>{r.id}{r.parameters && r.parameters.length ? ' · Parameter: ' + r.parameters.map((x: any) => x.key).join(', ') : ''}</div>
          </section>
        ))}
        <div style={css(mu)}>Nur lesend. Import und Export folgen.</div></>
        : <div style={css(mu)}>Goose meldet keine Rezepte.</div>}
    </div>
  );
}

function Extensions(p: Props) {
  const [list, setList] = useState<any[] | null>(null);
  const [busy, setBusy] = useState('');
  const load = useCallback(() => {
    if (!p.chatId || !p.chatReady) { setList(null); return; }
    api('/api/chats/' + p.chatId + '/extensions').then((r) => setList(r.extensions)).catch((e) => p.notify(e.message));
  }, [p.chatId, p.chatReady]);
  useEffect(() => { load(); }, [load]);
  if (!p.chatId) return <div style={css(mu)}>Kein Chat geöffnet.</div>;
  if (!list) return <div style={css(mu)}>{p.chatReady ? 'Wird geladen …' : 'Der Chat wird noch angelegt.'}</div>;
  const toggle = async (key: string, active: boolean) => {
    setBusy(key);
    try { await api('/api/chats/' + p.chatId + '/extensions', { body: { key, active } }); load(); } catch (e: any) { p.notify(e.message); } finally { setBusy(''); }
  };
  return (
    <div style={css('display:flex;flex-direction:column;gap:8px;max-width:720px')}>
      <div style={css(mu)}>Gilt für den geöffneten Chat. Änderungen betreffen nur diese Sitzung, nicht die globale Einstellung von Goose.</div>
      {list.map((e) => (
        <section key={e.key} style={css(box + 'display:flex;align-items:center;gap:12px')}>
          <div style={css('flex:1 1 0;min-width:0')}>
            <div style={css('font-size:13.5px;font-weight:500')}>{e.name}</div>
            {e.description && <div style={css(mu)}>{e.description}</div>}
          </div>
          <button role="switch" aria-checked={e.active} aria-label={e.name} disabled={busy === e.key} onClick={() => toggle(e.key, !e.active)} style={css(sw(e.active) + (busy === e.key ? 'opacity:.5;' : ''))}><span style={css(knob(e.active))}></span></button>
        </section>
      ))}
    </div>
  );
}

export function Pages(p: Props) {
  if (p.tab === 'werkstatt') return <Werkstatt notify={p.notify} />;
  if (p.tab === 'settings') return <Settings {...p} />;
  if (p.tab === 'planner') return <Planner {...p} />;
  if (p.tab === 'recipes') return <Recipes {...p} />;
  if (p.tab === 'mcp') return <Extensions {...p} />;
  if (p.tab === 'skills') return <div style={css(mu)}>Noch nicht angeschlossen. Goose bietet über die Schnittstelle bisher keine Skillliste, die ich geprüft hätte.</div>;
  return null;
}
