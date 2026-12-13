// Erkennt an der Endung, was für eine Datei vorliegt: Bild, Film, Ton, PDF, Markdown, Code, Daten, Archiv.
// Die Farbe kommt aus einer kleinen Palette, die in hellem und dunklem Thema lesbar bleibt.
export type Form = 'ordner' | 'bild' | 'video' | 'audio' | 'pdf' | 'md' | 'code' | 'daten' | 'archiv' | 'text';

const BILD = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'svg', 'tif', 'tiff'];
const VIDEO = ['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv', 'avi'];
const AUDIO = ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'opus', 'aac'];
const CODE = ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'go', 'rs', 'java', 'kt', 'c', 'h', 'cpp', 'cs', 'rb', 'php', 'sh', 'bash', 'css', 'scss', 'html', 'xml', 'sql', 'swift', 'lua', 'pl', 'ex', 'exs', 'dart', 'vue', 'svelte'];
const DATEN = ['json', 'yaml', 'yml', 'toml', 'ini', 'csv', 'tsv', 'lock', 'conf', 'cfg', 'properties'];
const ARCHIV = ['zip', 'tar', 'gz', 'tgz', '7z', 'rar', 'xz', 'bz2', 'jar'];

export const FARBE: Record<Form, string> = {
  ordner: '#c9a227', bild: '#4bb5c4', video: '#c561c9', audio: '#d9b23f', pdf: '#e0607a',
  md: '#5b8def', code: '#3fb27f', daten: '#8f8fd6', archiv: '#b08060', text: '#9aa4b2',
};

export const NAME: Record<Form, string> = {
  ordner: 'Ordner', bild: 'Bild', video: 'Film', audio: 'Ton', pdf: 'PDF',
  md: 'Markdown', code: 'Code', daten: 'Daten', archiv: 'Archiv', text: 'Text',
};

// Form aus dem Dateinamen. Endungslose Dateien wie Dockerfile oder Makefile gelten als Text.
export function form(name: string): Form {
  const datei = (name.split('/').pop() || name).toLowerCase();
  if (!datei.includes('.') || datei.startsWith('.')) return 'text';
  const ext = datei.split('.').pop() || '';
  if (BILD.includes(ext)) return 'bild';
  if (VIDEO.includes(ext)) return 'video';
  if (AUDIO.includes(ext)) return 'audio';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'md' || ext === 'markdown' || ext === 'mdx') return 'md';
  if (ARCHIV.includes(ext)) return 'archiv';
  if (CODE.includes(ext)) return 'code';
  if (DATEN.includes(ext)) return 'daten';
  return 'text';
}

// Bilder, Filme, Ton und PDF zeigt der Reiter als Vorschau an, alles andere als Text
export function istMedien(name: string): boolean {
  const f = form(name);
  return f === 'bild' || f === 'video' || f === 'audio' || f === 'pdf';
}

// Menschenlesbare Groesse, etwa «12,4 kB»
export function groesseText(n: number): string {
  if (!n || n < 0) return '';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace('.', ',') + ' kB';
  return (n / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
}
