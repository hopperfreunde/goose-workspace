// Zugriff auf das Backend. Das Token steht in der vom Backend ausgelieferten index.html.
const token = (document.querySelector('meta[name="app-token"]') as HTMLMetaElement | null)?.content || '';

// Meldet einmal ruhig, dass die Seite veraltet ist (zum Beispiel nach einem Neustart der App mit anderem Token), statt endlos neu zu verbinden.
let stale = false;
function showStale() {
  if (stale) return; stale = true;
  const bar = document.createElement('div');
  bar.setAttribute('role', 'alert');
  bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:100;display:flex;gap:12px;align-items:center;justify-content:center;padding:10px 16px;background:#8a5a00;color:#fff;font:14px system-ui';
  bar.textContent = 'Die App wurde neu gestartet oder die Sitzung ist abgelaufen. Bitte die Seite neu laden.';
  const b = document.createElement('button'); b.textContent = 'Neu laden'; b.style.cssText = 'padding:4px 12px;border:1px solid #fff;border-radius:8px;background:transparent;color:#fff;cursor:pointer';
  b.onclick = () => location.reload(); bar.appendChild(b); document.body.appendChild(bar);
}
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const r = await fetch(path, {
    method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', 'x-token': token },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: opts.signal
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) showStale();
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j as T;
}

export function subscribe(onMsg: (m: any) => void, onState: (connected: boolean) => void): () => void {
  let es: EventSource | null = null;
  let closed = false;
  const open = () => {
    es = new EventSource('/api/events?token=' + encodeURIComponent(token));
    es.onopen = () => onState(true);
    es.onmessage = (e) => { try { onMsg(JSON.parse(e.data)); } catch { /* ignorieren */ } };
    es.onerror = () => {
      onState(false); es?.close();
      if (closed || stale) return;
      // Erst prüfen, ob das Token noch gilt. Bei 401 hilft kein Wiederholen, nur ein Neuladen der Seite.
      fetch('/api/ping', { headers: { 'x-token': token } }).then((r) => { if (r.status === 401) showStale(); else setTimeout(open, 2000); }).catch(() => setTimeout(open, 2000));
    };
  };
  open();
  return () => { closed = true; es?.close(); };
}

export type Chat = {
  id: string; project_id: string | null; session_id: string | null; title: string; recipe: number; folder: string;
  sort: number; pinned: number; status: 'run' | 'approval' | 'error' | 'done' | 'idle'; running: boolean; creating: boolean;
  tok_in: number; tok_out: number; run_ms: number;
};
export type Project = { id: string; name: string; folder: string; recipe_id: string | null; sort: number };
// Die letzte eigene Nachricht im Arbeitsverlauf (Leiste über dem Eingabefeld): Text, Zeitpunkt, Vorhaben, Status.
export type LetzteEingabe = {
  text: string; ts: number; vorhaben: string | null;
  status: 'aufgenommen' | 'notiert' | 'antwort' | 'revision' | 'wartet' | 'unterwegs' | 'unbekannt';
  hinweis: string;
};
export type Live = {
  letzteEingabe?: LetzteEingabe | null;
  rueckfrage?: import('./Rueckfrage').Rueckfrage | null;
  permission: { rid: string; toolCall: any; options: { optionId: string; name: string; kind: string }[] } | null;
  recipeParams: { rid: string; parameters: { key: string; description?: string; requirement?: string; default?: string }[] } | null;
  configOptions: { id: string; name: string; currentValue: string; options: { value: string; name: string }[] }[];
  modes: { currentModeId: string; availableModes: { id: string; name: string; description: string }[] } | null;
  usage: { used: number; size: number } | null;
  error: string | null;
  promptStart: number;
};
export type Goose = { status: 'starting' | 'ready' | 'down'; version: string; tested: string; mismatch: boolean; error: string; bin: string };

// Adresse mit Token für Verbindungen, die keine eigenen Header setzen können (EventSource).
export function withToken(path: string): string { return path + (path.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(token); }
