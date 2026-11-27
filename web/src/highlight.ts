// Einfache Syntaxfarben ohne Fremdbibliothek: Kommentare, Zeichenketten, Zahlen, Schlüsselwörter.
// Bewusst grob (kein echter Parser), reicht zum Lesen. Unbekannte Dateitypen bleiben unbunt.
export type Tok = { c: string; t: string };

const KW = 'abstract|as|async|await|break|case|catch|chan|class|const|continue|def|default|defer|delete|do|elif|else|enum|except|export|extends|false|final|finally|fn|for|from|func|function|go|if|impl|implements|import|in|instanceof|interface|is|lambda|let|mod|mut|new|None|not|null|of|or|package|pass|private|protected|pub|public|raise|return|select|self|static|struct|super|switch|this|throw|True|true|try|type|typeof|undefined|use|var|void|while|with|yield|and|elseif|fi|then|esac|function|param|foreach';
const C_STR = '"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`';
const NUM = '\\b\\d[\\d._]*\\b';
const KWS = '\\b(?:' + KW + ')\\b';
const FAMILY: Record<string, RegExp> = {
  c: new RegExp('(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)|(' + C_STR + ')|(' + NUM + ')|(' + KWS + ')', 'g'),
  hash: new RegExp('(#[^\\n]*)|(' + C_STR + ')|(' + NUM + ')|(' + KWS + ')', 'g'),
  html: /(<!--[\s\S]*?-->)|("[^"\n]*"|'[^'\n]*')|()(<\/?[A-Za-z][^>\n]*>?)/g,
  css: new RegExp('(\\/\\*[\\s\\S]*?\\*\\/)|(' + C_STR + ')|(\\b\\d[\\d.]*(?:px|em|rem|%|vh|vw|s|ms)?\\b|#[0-9a-fA-F]{3,8}\\b)|()', 'g')
};
const EXT: Record<string, string> = {
  ts: 'c', tsx: 'c', js: 'c', jsx: 'c', mjs: 'c', cjs: 'c', json: 'c', jsonc: 'c', java: 'c', c: 'c', h: 'c', cpp: 'c', cs: 'c', go: 'c', rs: 'c', kt: 'c', swift: 'c', php: 'c',
  py: 'hash', sh: 'hash', bash: 'hash', ps1: 'hash', yaml: 'hash', yml: 'hash', toml: 'hash', rb: 'hash', ini: 'hash', conf: 'hash', gitignore: 'hash', dockerfile: 'hash',
  html: 'html', htm: 'html', xml: 'html', svg: 'html', vue: 'html',
  css: 'css', scss: 'css'
};
const CLS = ['', 'com', 'str', 'num', 'kw'];
const COLOR: Record<string, string> = { com: 'var(--mu)', str: 'var(--ok)', num: 'var(--warn)', kw: 'var(--acc)', tag: 'var(--acc)' };
export const colorOf = (c: string) => COLOR[c] || '';

export function langOf(file: string): string {
  const base = file.split('/').pop() || '';
  const ext = base.includes('.') ? base.split('.').pop()!.toLowerCase() : base.toLowerCase();
  return EXT[ext] || '';
}

// Liefert je Zeile eine Liste von Stücken mit Farbklasse.
export function highlight(text: string, file: string): Tok[][] {
  const fam = langOf(file);
  const re = fam ? FAMILY[fam] : null;
  const toks: Tok[] = [];
  if (!re) toks.push({ c: '', t: text });
  else {
    re.lastIndex = 0; let last = 0; let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (m[0] === '') { re.lastIndex++; continue; }
      if (m.index > last) toks.push({ c: '', t: text.slice(last, m.index) });
      let c = '';
      if (fam === 'html') c = m[1] ? 'com' : m[2] ? 'str' : 'tag';
      else for (let i = 1; i <= 4; i++) if (m[i]) { c = CLS[i]; break; }
      toks.push({ c, t: m[0] }); last = m.index + m[0].length;
    }
    if (last < text.length) toks.push({ c: '', t: text.slice(last) });
  }
  const lines: Tok[][] = [[]];
  for (const k of toks) {
    const parts = k.t.split('\n');
    parts.forEach((p, i) => { if (i > 0) lines.push([]); if (p) lines[lines.length - 1].push({ c: k.c, t: p }); });
  }
  if (lines.length > 1 && lines[lines.length - 1].length === 0) lines.pop(); // letzte leere Zeile nach Zeilenumbruch am Ende
  return lines;
}
