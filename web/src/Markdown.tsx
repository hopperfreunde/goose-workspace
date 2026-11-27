// Darstellung von Modellantworten: kleines, sicheres Markdown ohne Fremdbibliothek und ohne HTML.
// Unterstützt: Codeblöcke (mit Sprache), Überschriften, Listen, Tabellen, Absätze, Fett und Inline Code.
// Alles andere bleibt Text. Der Text bleibt in Textknoten erhalten, damit die Sprungmarken im Arbeitsverlauf ihn finden.
import React from 'react';
import { css } from './css';
import { mitVerweisen } from './verweise';

type Blk =
  | { t: 'code'; lang: string; v: string }
  | { t: 'h'; n: number; v: string }
  | { t: 'ul'; items: string[] }
  | { t: 'ol'; items: string[] }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'p'; v: string };

const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);

export function parseBlocks(src: string): Blk[] {
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const out: Blk[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    const fence = /^\s*```\s*([\w+#.-]*)[^\n]*$/.exec(l);
    if (fence) {
      const buf: string[] = []; i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) { buf.push(lines[i]); i++; }
      i++; // schließende Zeile, fehlt sie noch (Antwort läuft), ist der Rest Code
      out.push({ t: 'code', lang: fence[1] || '', v: buf.join('\n') });
      continue;
    }
    if (!l.trim()) { i++; continue; }
    const h = /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(l);
    if (h) { out.push({ t: 'h', n: h[1].length, v: h[2] }); i++; continue; }
    if (/^\s*[-*•]\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*[-*•]\s+/, '')); i++; }
      out.push({ t: 'ul', items }); continue;
    }
    if (/^\s*\d+[.)]\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*\d+[.)]\s+/, '')); i++; }
      out.push({ t: 'ol', items }); continue;
    }
    if (l.trim().startsWith('|') && i + 1 < lines.length && isSep(lines[i + 1])) {
      const head = cells(l); i += 2; const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) { rows.push(cells(lines[i])); i++; }
      out.push({ t: 'table', head, rows }); continue;
    }
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^\s*```/.test(lines[i]) && !/^(#{1,4})\s+/.test(lines[i]) && !/^\s*[-*•]\s+/.test(lines[i]) && !/^\s*\d+[.)]\s+/.test(lines[i])) { buf.push(lines[i]); i++; }
    out.push({ t: 'p', v: buf.join('\n') });
  }
  return out;
}

const mono = "font-family:'JetBrains Mono',monospace;";

function inline(s: string): React.ReactNode[] {
  return s.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).filter((x) => x !== '').map((part, k) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={k} style={css(mono + 'font-size:12.5px;background:var(--pan2);border-radius:5px;padding:1px 5px')}>{part.slice(1, -1)}</code>;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={k} style={css('font-weight:600')}>{part.slice(2, -2)}</strong>;
    const verweise = mitVerweisen(part); if (verweise) return <React.Fragment key={k}>{verweise}</React.Fragment>;
    return <React.Fragment key={k}>{part}</React.Fragment>;
  });
}

const EXT: Record<string, string> = { bash: 'sh', sh: 'sh', shell: 'sh', powershell: 'ps1', ps1: 'ps1', typescript: 'ts', ts: 'ts', tsx: 'tsx', javascript: 'js', js: 'js', jsx: 'jsx', json: 'json', python: 'py', py: 'py', html: 'html', css: 'css', yaml: 'yml', yml: 'yml', md: 'md', markdown: 'md', sql: 'sql', diff: 'diff' };
const LABEL = (l: string) => (l ? l.charAt(0).toUpperCase() + l.slice(1) : 'Code');

const Ico = ({ d, s = 15 }: { d: string; s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;

export function CodeBlock({ lang, value, onCopy }: { lang: string; value: string; onCopy?: (t: string) => void }) {
  const [ok, setOk] = React.useState(false);
  const copy = () => {
    if (onCopy) onCopy(value); else { try { navigator.clipboard.writeText(value); } catch { /* */ } }
    setOk(true); setTimeout(() => setOk(false), 1500);
  };
  const save = () => {
    const ext = EXT[lang.toLowerCase()] || 'txt';
    const url = URL.createObjectURL(new Blob([value], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'code.' + ext; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const ib = 'display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 7px;border:0;border-radius:7px;background:transparent;color:var(--mu);cursor:pointer;font-size:12px;';
  return (
    <div style={css('margin:8px 0;border:1px solid var(--bd);border-radius:12px;overflow:hidden;background:var(--bg)')}>
      <div style={css('display:flex;align-items:center;gap:4px;padding:3px 6px 3px 14px;background:var(--pan);border-bottom:1px solid var(--bd)')}>
        <span style={css('flex:1 1 0;font-size:12px;color:var(--mu)')}>{LABEL(lang)}</span>
        <button className="ib" onClick={save} title="Als Datei speichern" aria-label="Als Datei speichern" style={css(ib)}><Ico d='<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>' /></button>
        <button className="ib" onClick={copy} title="Code kopieren" aria-label="Code kopieren" style={css(ib + (ok ? 'color:var(--acc);' : ''))}>
          {ok ? <Ico d='<path d="M5 12l5 5 9-10"/>' /> : <Ico d='<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>' />}
          {ok ? 'Kopiert' : null}
        </button>
      </div>
      <pre style={css(mono + 'margin:0;padding:12px 14px;font-size:12.5px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--tx)')}>{value}</pre>
    </div>
  );
}

export function Markdown({ text, onCopy, skipLang }: { text: string; onCopy?: (t: string) => void; skipLang?: string[] }) {
  const blocks = parseBlocks(text).filter((b) => !(b.t === 'code' && skipLang && skipLang.includes(b.lang.toLowerCase())));
  return (
    <>
      {blocks.map((b, k) => {
        if (b.t === 'code') return <CodeBlock key={k} lang={b.lang} value={b.v} onCopy={onCopy} />;
        if (b.t === 'h') return <div key={k} role="heading" aria-level={b.n} style={css('font-weight:600;line-height:1.35;margin:' + (k === 0 ? '0' : '14px') + ' 0 4px;font-size:' + (b.n <= 2 ? '17px' : b.n === 3 ? '15.5px' : '15px') + (b.n === 4 ? ';color:var(--mu)' : ''))}>{inline(b.v)}</div>;
        if (b.t === 'ul') return <ul key={k} style={css('margin:4px 0;padding-left:22px;line-height:1.55')}>{b.items.map((x, j) => <li key={j} style={css('margin:2px 0')}>{inline(x)}</li>)}</ul>;
        if (b.t === 'ol') return <ol key={k} style={css('margin:4px 0;padding-left:24px;line-height:1.55')}>{b.items.map((x, j) => <li key={j} style={css('margin:2px 0')}>{inline(x)}</li>)}</ol>;
        if (b.t === 'table') return (
          <div key={k} style={css('margin:8px 0;overflow-x:auto')}>
            <table style={css('border-collapse:collapse;font-size:13.5px')}>
              <thead><tr>{b.head.map((c, j) => <th key={j} style={css('text-align:left;padding:5px 12px;border:1px solid var(--bd);background:var(--pan);font-weight:600')}>{inline(c)}</th>)}</tr></thead>
              <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, m) => <td key={m} style={css('padding:5px 12px;border:1px solid var(--bd);vertical-align:top')}>{inline(c)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        );
        return <div key={k} style={css('white-space:pre-wrap;margin:' + (k === 0 ? '0' : '8px') + ' 0 0;line-height:1.55')}>{inline(b.v)}</div>;
      })}
    </>
  );
}
