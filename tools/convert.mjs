import fs from 'node:fs';
import { parseDocument } from 'htmlparser2';
let src = fs.readFileSync(process.argv[2], 'utf8');
// Patches: Stellen im Entwurf, die statt Beispieltext echte Werte oder einen Einschub (Slot) bekommen.
function cut(from, to, repl) { const a = src.indexOf(from); const b = src.indexOf(to, a); if (a < 0 || b < 0) throw new Error('Patch nicht gefunden: ' + from); src = src.slice(0, a) + repl + src.slice(b); }
function rep(from, to) { if (!src.includes(from)) throw new Error('Patch nicht gefunden: ' + from); src = src.split(from).join(to); }
function rx(re, to) { const n = src.replace(re, to); if (n === src) throw new Error('Patch ohne Wirkung: ' + re); src = n; }
rep('<div style="font-family:\'JetBrains Mono\',monospace;font-size:12px;overflow-wrap:anywhere"><span style="color:var(--acc)">$</span> {{a.title}}</div>', '<div style="{{a.headStyle}}"><span style="color:var(--acc)">$</span> {{a.title}}</div>');
rep('<p style="margin:0;color:var(--mu)">{{pageDesc}}</p>', '<p style="margin:0 0 16px;color:var(--mu)">{{pageDesc}}</p><sc-slot name="pageBody"></sc-slot>');
rx(/<div style="border:1px dashed var\(--bd\);border-radius:14px;padding:40px 24px;text-align:center;color:var\(--mu\);font-size:13\.5px">Platzhalter im Entwurf[^<]*<\/div>/, '');
// Reiter Browser wird zur Vorschau: Titel, Knopf Steuerung entfernen, Adressleiste und Platzhalterseite durch das echte Panel ersetzen
rep('<h2 style="margin:0;font-size:14px;font-weight:600">Browser</h2>\n<div style="font-size:12px;color:var(--mu)">{{ctlLabel}}</div>', '<h2 style="margin:0;font-size:14px;font-weight:600">Vorschau</h2>\n<div style="font-size:12px;color:var(--mu)">Entwicklungsseite des Projekts</div>');
rep('<button onClick="{{toggleCtl}}" style="{{ctlStyle}}">{{ctlBtn}}</button>\n', '');
cut('<div style="display:flex;align-items:center;gap:4px;padding:8px 12px;border-bottom:1px solid var(--bd)">\n<button class="ib" aria-label="Zurück"', '</sc-if>\n\n<!-- Dateien -->', '<sc-slot name="previewPanel"></sc-slot>\n');
rep('aria-label="Browser" title="Browser" style="{{railBrStyle}}"', 'aria-label="Vorschau" title="Vorschau" style="{{railBrStyle}}"');
// Reiter Vorhaben: Schienenknopf und Reiterkopf neu, Inhalt ist der Slot planPanel
rep('<button onClick="{{railFiles}}"', '<button onClick="{{railPlan}}" aria-pressed="{{railPlanOn}}" aria-label="Vorhaben" title="Vorhaben" style="{{railPlanStyle}}">\n<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6h11"></path><path d="M9 12h11"></path><path d="M9 18h11"></path><polyline points="3.5 6 4.8 7.3 6.8 4.8"></polyline><polyline points="3.5 12 4.8 13.3 6.8 10.8"></polyline><polyline points="3.5 18 4.8 19.3 6.8 16.8"></polyline></svg>\n</button>\n<button onClick="{{railFiles}}"');
rep('<!-- Git und GitHub -->\n<sc-if value="{{tabGit}}"', '<!-- Vorhaben -->\n<sc-if value="{{tabPlan}}" hint-placeholder-val="{{ false }}">\n<div style="display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--bd)">\n<div style="flex:1 1 0">\n<h2 style="margin:0;font-size:14px;font-weight:600">Vorhaben</h2>\n<div style="font-size:12px;color:var(--mu)">Funktionen und Fehler in Bearbeitungsreihenfolge</div>\n</div>\n<button onClick="{{closeAct}}" aria-label="Seitenbereich ausblenden" class="ib" style="width:30px;height:30px;border:0;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer;display:inline-flex;align-items:center;justify-content:center">\n<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"></line><line x1="18" y1="6" x2="6" y2="18"></line></svg>\n</button>\n</div>\n<sc-slot name="planPanel"></sc-slot>\n</sc-if>\n<!-- Git und GitHub -->\n<sc-if value="{{tabGit}}"');
// Dashboard: Fortschritt der Vorhaben je Projekt unter der Kopfzeile
rep('<span style="font-size:12px;color:var(--mu)">Quelle: plan/state.json und plan/agentlog.jsonl, Abfrage jede Sekunde</span>\n</div>\n', '<span style="font-size:12px;color:var(--mu)">Quelle: plan/state.json und plan/agentlog.jsonl, Abfrage jede Sekunde</span>\n</div>\n<sc-slot name="planSummary"></sc-slot>\n');
// Linke Leiste: Rechtsklick auf eine Zeile öffnet dasselbe Menü wie die drei Punkte
rep('onDrop="{{c.drop}}" style="{{c.rowStyle}}"', 'onDrop="{{c.drop}}" onContextMenu="{{c.ctx}}" style="{{c.rowStyle}}"');
rep('onDrop="{{p.drop}}" style="{{p.rowStyle}}"', 'onDrop="{{p.drop}}" onContextMenu="{{p.ctx}}" style="{{p.rowStyle}}"');
// Reiter Dateien: Liste aus dem Entwurf durch das echte Panel ersetzen
rx(/<div style="padding:10px 12px;display:flex;flex-direction:column;gap:2px;font-family:'JetBrains Mono',monospace;font-size:12\.5px">\s*<sc-for list="\{\{files\}\}"[^>]*>\s*<div style="\{\{f\.style\}\}">\{\{f\.name\}\}<\/div>\s*<\/sc-for>\s*<\/div>/, '<sc-slot name="filesPanel"></sc-slot>');
cut('<!-- Verlauf: Beispielchat -->', '<!-- Eingabe -->', '<sc-slot name="transcript"></sc-slot>\n\n');
rx(/<div class="sbscroll" style="flex:1 1 0;min-height:0;overflow-y:auto;padding:24px;display:flex;flex-direction:column;gap:16px;width:100%;max-width:980px;box-sizing:border-box">/, '<div class="sbscroll" style="{{pageStyle}}">');
rep('<span>goose serve verbunden</span>', '<span>{{gooseText}}</span>');
rep('padding:2px 8px;border:1px solid var(--bd);border-radius:6px">ACP bereit</span>', 'padding:2px 8px;border:1px solid var(--bd);border-radius:6px">{{gooseVer}}</span>');
rx(/(<div style="display:flex;align-items:center;gap:8px;font-size:12\.5px;color:var\(--mu\)">\s*<span) style="width:8px;height:8px;border-radius:50%;background:var\(--ok\)"/, '$1 style="{{gooseDot}}"');
// Dashboard: Texte des Entwurfs an echte Daten anpassen
rep('Abfrage jede Sekunde', 'Abfrage alle vier Sekunden, solange das Dashboard offen ist');
rep('Beispielwerte. Ein Klick auf einen Chat öffnet dessen Details, dort steht der Verbrauch je Arbeitspaket. Im Betrieb liest das Backend die Zähler pro Sitzung aus Goose. Die Laufzeit misst das Backend selbst, vom Start einer Nachricht bis zu deren Ende, und addiert sie je Chat.', 'Verbrauch und Laufzeit der Hauptsitzung je Chat, gezählt von der App. Der Verbrauch der Subagenten ist darin nicht enthalten. Ein Klick auf einen Chat öffnet dessen Details.');
rep('Beispielwerte. Der Verbrauch je Arbeitspaket steht in der Paketliste.', 'Nur die Hauptsitzung. Den Verbrauch je Arbeitspaket erfasst das Agentensystem noch nicht.');
rep('Beispielwerte. Aktion und Zeiten kämen aus plan/agentlog.jsonl, die Zeiten laufen im Browser mit. Mehrere Umsetzer erscheinen als eigene Karten, wer lange nichts meldet, wird gelb markiert.', 'Abgeleitet aus plan/agentlog.jsonl und dem Status des Chats. Jedes laufende Paket erscheint als eigene Umsetzerkarte, ohne Eintrag seit zehn Minuten wird sie gelb markiert.');
// Rechte Leiste: Agentenauswahl (Hauptchat und Subagenten) über den Filtern
rep('<div style="display:flex;flex-wrap:wrap;gap:6px;padding:10px 16px">', '<sc-if value="{{hasActAgents}}" hint-placeholder-val="{{ false }}"><div style="display:flex;flex-wrap:wrap;gap:6px;padding:10px 16px 0"><sc-for list="{{actAgents}}" as="g" hint-placeholder-count="2"><button onClick="{{g.pick}}" aria-pressed="{{g.on}}" title="{{g.hint}}" style="{{g.style}}">{{g.label}}</button></sc-for></div></sc-if><div style="display:flex;flex-wrap:wrap;gap:6px;padding:10px 16px">');
// Dashboard Chatdetails: Merge Freigabe als eigene Komponente
cut('<div style="padding:14px 16px;display:flex;flex-direction:column;gap:14px">\n<div style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">\n<div style="color:var(--mu)">Branch</div>', '</sc-if>\n</aside>', '<sc-slot name="gitPanel"></sc-slot>\n');
rep('<div style="font-size:12px;color:var(--mu)">Projekt Gooes erweiterung</div>\n</div>\n<button onClick="{{closeAct}}" aria-label="Seitenbereich ausblenden"', '<div style="font-size:12px;color:var(--mu)">{{gitProj}}</div>\n</div>\n<button onClick="{{closeAct}}" aria-label="Seitenbereich ausblenden"');
rep('<!-- Agenten und aktuelle Aktion -->', '<sc-slot name="release"></sc-slot>\n<!-- Agenten und aktuelle Aktion -->');
rep('value="C:\\Users\\dschu\\Downloads\\Cowork\\Code Projekte\\Gooes erweiterung"', 'value="{{projFolder}}"');
rx(/<button style="(flex:0 0 auto;padding:8px 12px;border:1px solid var\(--bd\);border-radius:8px;background:transparent;cursor:pointer;font-size:13px)">Ordner wählen<\/button>/, '<button onClick="{{pickProjFolder}}" style="$1">Ordner wählen</button>');
rep('</header>', '</header>\n<sc-slot name="dialogs"></sc-slot>');
rep('<span style="flex:0 0 auto;width:8px;height:8px;border-radius:50%;background:var(--ok);margin-top:7px" aria-hidden="true"></span>', '<span style="{{a.dotStyle}}" aria-hidden="true"></span>');
rep('placeholder="Nachricht an den Orchestrator. Screenshots hineinziehen oder einfügen."', 'placeholder="{{promptPh}}" value="{{draft}}" onInput="{{setDraft}}" onKeyDown="{{promptKey}}"');
rep("font-size:12px\">seit 0:42</span>", "font-size:12px\">seit {{runFor}}</span>");
rep('Die Liste kommt von LiteLLM. Die Namen hier sind Beispiele.', 'Die Liste kommt von LiteLLM.');
rx(/<span (title="Pauschal erlaubte[^"]*") style="font-size:12px;color:var\(--mu\);white-space:nowrap">Modus: Freigabe bei Bedarf, 5 Werkzeuge immer erlaubt<\/span>/, '<div style="position:relative;flex:0 0 auto"><button onClick="{{toggleExt}}" aria-haspopup="listbox" aria-expanded="{{extOpen}}" aria-label="Erweiterungen dieses Chats" title="Aktive Erweiterungen kosten bei jeder Anfrage Tokens für ihre Werkzeugbeschreibungen" style="padding:4px 8px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer;font-size:12px;white-space:nowrap">{{extText}}</button><sc-if value="{{extOpen}}" hint-placeholder-val="{{ false }}"><div role="listbox" aria-label="Erweiterungen" style="position:absolute;right:0;bottom:calc(100% + 6px);z-index:6;width:320px;max-height:320px;overflow-y:auto;box-sizing:border-box;padding:4px;background:var(--pan2);border:1px solid var(--bd);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.35)"><div style="padding:6px 10px;font-size:11.5px;color:var(--mu)">Gilt nur für diesen Chat</div><sc-for list="{{extOptions}}" as="x" hint-placeholder-count="3"><button role="option" aria-selected="{{x.on}}" onClick="{{x.pick}}" style="{{x.style}}"><span style="display:block;font-size:13px">{{x.mark}} {{x.name}}</span></button></sc-for></div></sc-if></div><div style="position:relative;flex:0 0 auto"><button onClick="{{toggleMode}}" aria-haspopup="listbox" aria-expanded="{{modeOpen}}" aria-label="Modus wählen" $1 style="padding:4px 8px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--mu);cursor:pointer;font-size:12px;white-space:nowrap">{{modeText}}</button><sc-if value="{{modeOpen}}" hint-placeholder-val="{{ false }}"><div role="listbox" aria-label="Modus" style="position:absolute;right:0;bottom:calc(100% + 6px);z-index:6;width:300px;box-sizing:border-box;padding:4px;background:var(--pan2);border:1px solid var(--bd);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.35)"><sc-for list="{{modeOptions}}" as="m" hint-placeholder-count="3"><button role="option" aria-selected="{{m.on}}" onClick="{{m.pick}}" style="{{m.style}}"><span style="display:block;font-size:13px">{{m.name}}</span><span style="display:block;font-size:11.5px;color:var(--mu)">{{m.desc}}</span></button></sc-for></div></sc-if></div>');
rx(/onClick="\{\{c\.closeMenu\}\}"((?: style="[^"]*")?)>(?:Pin lösen|Anpinnen)</g, 'onClick="{{c.pin}}"$1>{{c.pinLabel}}<');
rx(/onClick="\{\{c\.closeMenu\}\}"((?: style="[^"]*")?)>Umbenennen</g, 'onClick="{{c.rename}}"$1>Umbenennen<');
rep('onClick="{{p.closePm}}">Umbenennen<', 'onClick="{{p.rename}}">Umbenennen<');
rep('onClick="{{p.up}}">Nach oben<', 'onClick="{{p.up}}">Ganz nach oben<');
// Im Arbeitsverlauf haben Modellwahl, Erweiterungen und Modus keine Bedeutung: nur zeigen, wenn showModel
rep('<div style="position:relative;flex:0 0 auto">\n<button onClick="{{toggleModel}}"', '<sc-if value="{{showModel}}" hint-placeholder-val="{{ true }}"><div style="position:relative;flex:0 0 auto">\n<button onClick="{{toggleModel}}"');
rep('</sc-if>\n</div>\n<button class="ib" aria-label="Bild anhängen"', '</sc-if>\n</div></sc-if>\n<button class="ib" aria-label="Bild anhängen"');
rep('<div style="position:relative;flex:0 0 auto"><button onClick="{{toggleExt}}"', '<sc-if value="{{showModel}}" hint-placeholder-val="{{ true }}"><div style="position:relative;flex:0 0 auto"><button onClick="{{toggleExt}}"');
rep('{{m.desc}}</span></button></sc-for></div></sc-if></div>', '{{m.desc}}</span></button></sc-for></div></sc-if></div></sc-if>');
// Projektzeile: der Name öffnet den Arbeitsverlauf, nur der Pfeil klappt auf und zu
rep('<button class="main" onClick="{{p.toggle}}" aria-expanded="{{p.expanded}}" style="{{p.mainStyle}}">\n<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="{{p.chevStyle}}"><polyline points="9 6 15 12 9 18"></polyline></svg>', '<button class="main" onClick="{{p.openProj}}" title="{{p.openTitle}}" style="{{p.mainStyle}}">\n<span role="button" tabindex="0" aria-label="Projekt auf- oder zuklappen" aria-expanded="{{p.expanded}}" onClick="{{p.chev}}" onKeyDown="{{p.chevKey}}" style="flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;margin:-3px 0 -3px -5px;border-radius:5px;cursor:pointer"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="{{p.chevStyle}}"><polyline points="9 6 15 12 9 18"></polyline></svg></span>');
// Eingabeleiste: bei schmaler Mitte umbrechen statt über den Rahmen hinauslaufen
rep('<div style="display:flex;align-items:center;gap:6px;margin-top:4px">', '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:4px 6px;margin-top:4px;min-width:0">');
rep('<button onClick="{{doSend}}" aria-label="Senden" style="width:36px;', '<button onClick="{{doSend}}" aria-label="Senden" style="margin-left:auto;width:36px;');
// Arbeitsverlauf als angeklemmte Zeile unter dem Projekt: eingerückt wie die Chats, mit Zustandspunkt, eigener Klick
rep('</div>\n<sc-if value="{{p.expanded}}" hint-placeholder-val="{{ true }}">\n<div style="margin:2px 0 6px 18px;padding-left:8px;border-left:1px solid var(--bd)">', '</div>\n<div style="{{p.verlaufWrap}}"><button class="main" onClick="{{p.openVerlauf}}" title="{{p.verlaufTitle}}" style="{{p.verlaufStyle}}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:0 0 auto"><path d="M4 6h16M4 12h10M4 18h7"></path></svg><span style="flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{{p.verlaufText}}</span><span role="img" aria-label="{{p.verlaufTitle}}" style="{{p.verlaufDot}}"></span></button></div>\n<sc-if value="{{p.expanded}}" hint-placeholder-val="{{ true }}">\n<div style="margin:0 0 6px 18px;padding-left:8px;border-left:1px solid var(--bd)">');
rep('onClick="{{p.down}}">Nach unten<', 'onClick="{{p.down}}">Ganz nach unten<');
rep('<button role="menuitem" class="nav mi" onClick="{{p.rename}}">Umbenennen</button>', '<button role="menuitem" class="nav mi" onClick="{{p.openPlan}}">Vorhaben öffnen</button>\n<button role="menuitem" class="nav mi" onClick="{{p.rename}}">Umbenennen</button>');

// Unterchat mit eigenem Arbeitszweig: Option im Dialog Neuer Chat
rep('<sc-if value="{{noRecipeInfo}}" hint-placeholder-val="{{ false }}">', '<label style="display:flex;align-items:flex-start;gap:10px;cursor:pointer;font-size:13px;margin-top:12px" title="Der Chat arbeitet in einem eigenen Worktree auf einem eigenen Zweig und stört parallele Chats und Vorhaben nicht. Nachher lässt sich der Zweig von Hand zusammenführen."><input type="checkbox" checked="{{ncBranch}}" onChange="{{toggleBranch}}" style="width:16px;height:16px;margin-top:2px;accent-color:var(--acc)"><span>Eigenen Arbeitszweig anlegen<br><span style="color:var(--mu);font-size:12px">Für parallele Arbeit: eigener Ordner und Zweig, getrennt von Hauptchat und Vorhaben.</span></span></label>\n<sc-if value="{{noRecipeInfo}}" hint-placeholder-val="{{ false }}">');
const body = src.slice(src.indexOf('</helmet>') + 9, src.indexOf('</x-dc>'));
const style = src.slice(src.indexOf('<style>') + 7, src.indexOf('</style>'));
fs.writeFileSync(process.argv[4], style.trim() + '\n');
const doc = parseDocument(body, { lowerCaseTags: false, lowerCaseAttributeNames: false, recognizeSelfClosing: false, decodeEntities: true });
const keys = new Set();
const SVGATTR = { 'stroke-width':'strokeWidth','stroke-linecap':'strokeLinecap','stroke-linejoin':'strokeLinejoin','fill-rule':'fillRule','clip-rule':'clipRule','stroke-dasharray':'strokeDasharray','text-anchor':'textAnchor','stroke-opacity':'strokeOpacity','fill-opacity':'fillOpacity','stroke-miterlimit':'strokeMiterlimit' };
const ATTR = { class:'className', for:'htmlFor', tabindex:'tabIndex', autocomplete:'autoComplete', readonly:'readOnly', maxlength:'maxLength', spellcheck:'spellCheck', colspan:'colSpan', rowspan:'rowSpan', onInput:'onChange', autofocus:'autoFocus' };
const VOID = new Set(['br','input','hr','img','line','path','circle','rect','polyline','polygon']);
const SELFCLOSE_SVG = new Set(['line','path','circle','rect','polyline','polygon','ellipse']);
const scopeOf = (expr, scope) => { // expr is path
  const e = expr.trim();
  const root = e.split('.')[0];
  if (scope.includes(root)) return e;
  keys.add(root);
  return 'v.' + e;
};
const exprOnly = (s) => { const m = /^\s*\{\{\s*([A-Za-z_][\w.]*|true|false)\s*\}\}\s*$/.exec(s); return m ? m[1] : null; };
const lit = (s) => JSON.stringify(s);
const attrVal = (name, val, scope) => {
  const only = exprOnly(val);
  if (name === 'style') {
    if (only) { return `{css(${only==='true'||only==='false'?only:scopeOf(only, scope)})}`; }
    if (val.includes('{{')) { // mixed
      const parts = val.split(/(\{\{[^}]*\}\})/).filter(Boolean).map((p) => { const e = exprOnly(p); return e ? `\${${scopeOf(e, scope)}}` : p.replace(/`/g,'\\`').replace(/\$\{/g,'\\${'); });
      return '{css(`' + parts.join('') + '`)}';
    }
    return `{css(${lit(val)})}`;
  }
  if (only !== null) {
    if (only === 'true' || only === 'false') return `{${only}}`;
    return `{${scopeOf(only, scope)}}`;
  }
  if (val.includes('{{')) {
    const parts = val.split(/(\{\{[^}]*\}\})/).filter(Boolean).map((p) => { const e = exprOnly(p); return e ? `\${${scopeOf(e, scope)}}` : p.replace(/`/g,'\\`').replace(/\$\{/g,'\\${'); });
    return '{`' + parts.join('') + '`}';
  }
  return lit(val);
};
let uid = 0;
function nodes(list, scope, depth) {
  return list.map((n) => node(n, scope, depth)).join('');
}
function text(t, scope) {
  const collapsed = t.replace(/\s+/g, ' ');
  if (!collapsed.trim()) return collapsed.includes(' ') && !/\n/.test(t) ? '{" "}' : '';
  const parts = collapsed.split(/(\{\{[^}]*\}\})/).filter((p) => p !== '');
  return parts.map((p) => { const e = exprOnly(p); if (e) return `{${scopeOf(e, scope)}}`; return `{${lit(p.replace(/^ (?=.)/, ' '))}}`; }).join('');
}
function node(n, scope, depth) {
  if (n.type === 'comment') return '';
  if (n.type === 'text') return text(n.data, scope);
  if (n.type !== 'tag') return '';
  const name = n.name;
  const at = n.attribs || {};
  if (name === 'sc-if') {
    const e = exprOnly(at.value);
    const cond = e === 'true' || e === 'false' ? e : scopeOf(e, scope);
    return `{${cond} && (<>${nodes(n.children, scope, depth)}</>)}`;
  }
  if (name === 'sc-slot') { return `{${scopeOf(at.name, scope)}}`; }
  if (name === 'sc-for') {
    const list = scopeOf(exprOnly(at.list), scope);
    const as = at.as;
    const i = 'i' + (uid++);
    return `{(${list} || []).map((${as}: any, ${i}: number) => (<React.Fragment key={${i}}>${nodes(n.children, scope.concat(as), depth)}</React.Fragment>))}`;
  }
  const attrs = [];
  for (const [k0, val] of Object.entries(at)) {
    if (k0.startsWith('hint-')) continue;
    let k = SVGATTR[k0] || ATTR[k0] || k0;
    if (/^on[A-Z]/.test(k0) && !ATTR[k0]) k = k0;
    if (['rows','cols','tabindex','maxlength','colspan','rowspan'].includes(k0) && /^\d+$/.test(val)) { attrs.push(`${k}={${val}}`); continue; }
    if (val === '' && !k0.startsWith('aria-')) { // boolean attr
      attrs.push(k); continue;
    }
    const v = attrVal(k0, val, scope);
    attrs.push(`${k}=${v.startsWith('{') ? v : v}`);
  }
  const a = attrs.length ? ' ' + attrs.join(' ') : '';
  const kids = nodes(n.children, scope, depth);
  if (VOID.has(name) && !kids) return `<${name}${a} />`;
  return `<${name}${a}>${kids}</${name}>`;
}

const out = nodes(doc.children, [], 0);
const header = `/* GENERIERT aus Main.dc.html durch tools/convert.mjs, nicht von Hand ändern */\nimport React from 'react';\nimport { css } from './css';\n\nexport function Design({ v }: { v: any }) {\n  return (<>${out}</>);\n}\n`;
fs.writeFileSync(process.argv[3], header);
fs.writeFileSync(process.argv[3] + '.keys.json', JSON.stringify([...keys].sort(), null, 1));
console.log('keys', keys.size, 'bytes', header.length);
