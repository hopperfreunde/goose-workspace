// Baut aus den ACP Ereignissen (live oder aus session/load) den Chatverlauf und die Aktivitaetsliste.
export type Think = { id: string; seq: number; text: string; ts?: number; te?: number };
export type Tool = { kind: 'tool'; ts?: number; te?: number; seq: number; id: string; n: number; title: string; tool: string; input: any; status: string; output: string; live: string };
// Gliederung des Arbeitsverlaufs (Schritt S7): der Lauf hängt an jede Meldung ein paar Felder.
export type VerlaufMeta = { vorhaben?: string; phase?: 'Auftrag' | 'Planung' | 'Umsetzung' | 'Prüfung' | 'Ergebnis'; paket?: string; status?: 'ok' | 'run' | 'wait' | 'fail' | 'info'; kennzahlen?: [string, string][]; roh?: string; meilenstein?: boolean };
export type Item =
  | { kind: 'user'; id: string; text: string; images?: { src: string; mime: string }[]; ts?: number; te?: number }
  | { kind: 'agent'; id: string; text: string; seq?: number; ts?: number; te?: number; tokIn?: number; tokOut?: number; meta?: VerlaufMeta }
  | Tool
  | { kind: 'think'; id: string; text: string; ts?: number; te?: number }
  | { kind: 'error'; id: string; text: string }
  // Trennlinie nach einem Schnitt: darueber der alte Verlauf (nur lesbar), darunter der neue Abschnitt.
  | { kind: 'schnitt'; id: string; text: string; protokoll: string; nummer?: number; ts?: number };

// Kleine Logs: kurze Zwischenmeldungen des Agenten, auf die direkt ein Werkzeugschritt folgt (Pfade, 'Plan', Vorpruefung usw.).
// Die letzte Textmeldung einer Antwort ist nie ein Log, leere Meldungen zaehlen dabei nicht. Sie gehoeren in die Aktivitaet und nicht in den Hauptchat.
export function kleineLogs(items: Item[]): Set<string> {
  const out = new Set<string>();
  let seg: Item[] = [];
  const flush = () => {
    // Eine Meldung ohne Text kann die Antwort nicht tragen. Sie wird zur Notiz, damit sie den echten Text nicht verdraengt.
    const ags = seg.filter((x) => x.kind === 'agent' && x.text.trim());
    const last = ags[ags.length - 1];
    seg.forEach((x, k) => {
      if (x.kind !== 'agent') return;
      const t = x.text.trim();
      if (!t) { out.add(x.id); return; }
      if (x === last) return;
      if (t.length > 240 || t.includes('```') || t.split('\n').length > 3) return;
      const nxt = seg.slice(k + 1).find((y) => y.kind !== 'think');
      if (nxt && nxt.kind === 'tool') out.add(x.id);
    });
    seg = [];
  };
  for (const it of items) { if (it.kind === 'user') flush(); else seg.push(it); }
  flush();
  return out;
}

// Zeit eines Ereignisses in ms: live vom Server gestempelt, nach dem Laden aus Goose (Sekunden), sonst 0
const evTs = (ev: any): number => ev.ts || (ev._meta?.goose?.created ? ev._meta.goose.created * 1000 : 0);

export function buildTranscript(events: any[]): { items: Item[]; tools: Tool[]; thoughts: Think[] } {
  const thoughts: Think[] = [];
  let lastThink: Think | null = null;
  const items: Item[] = [];
  const byKey = new Map<string, Item>();
  const tools = new Map<string, Tool>();
  let lastTextKey = '';
  let n = 0;
  events.forEach((ev, i) => {
    const T = evTs(ev);
    if (ev.sessionUpdate !== 'agent_thought_chunk') lastThink = null;
    switch (ev.sessionUpdate) {
      case 'agent_thought_chunk': {
        const text = ev.content?.type === 'text' ? ev.content.text : '';
        if (!text) break;
        if (!lastThink) { lastThink = { id: 'th' + i, seq: i, text: '', ts: T }; thoughts.push(lastThink); items.push({ kind: 'think', id: lastThink.id, text: '', ts: T }); }
        lastThink.text += text; lastThink.te = T || lastThink.te;
        (items[items.length - 1] as any).text = lastThink.text; (items[items.length - 1] as any).te = lastThink.te;
        break;
      }
      case 'user_message_chunk':
      case 'agent_message_chunk': {
        const kind = ev.sessionUpdate === 'user_message_chunk' ? 'user' : 'agent';
        const text = ev.content?.type === 'text' ? ev.content.text : '';
        const img = kind === 'user' && ev.content?.type === 'image' && (ev.content.url || ev.content.data) ? { src: ev.content.url ? String(ev.content.url) : 'data:' + (ev.content.mimeType || 'image/png') + ';base64,' + ev.content.data, mime: String(ev.content.mimeType || 'image/png') } : null;
        // Ohne messageId haengen Stuecke an das letzte Textstueck derselben Art an
        const key = kind + ':' + (ev.messageId || (lastTextKey.startsWith(kind + ':') ? lastTextKey.slice(kind.length + 1) : 'x' + i));
        let it = byKey.get(key) as { text: string } | undefined;
        if (!it) { const created = { kind, id: key, text: '', ts: T, seq: i } as Item; byKey.set(key, created); items.push(created); it = created as { text: string }; }
        if (ev.meta) (it as any).meta = ev.meta;
        it.text += text; (it as any).te = T || (it as any).te;
        // Der Stilhinweis besteht aus zwei Bloecken (Stil und Umgang), beide entfernen; ein offener Block laeuft bis zum Ende.
        if (kind === 'user' && it.text.includes('<chatstil>')) it.text = it.text.replace(/\s*<chatstil>[\s\S]*?(<\/chatstil>|$)/g, '');
        if (ev.tokIn || ev.tokOut) { (it as any).tokIn = Number(ev.tokIn) || 0; (it as any).tokOut = Number(ev.tokOut) || 0; }
        if (img) { const u = it as any; (u.images = u.images || []).push(img); }
        lastTextKey = key;
        break;
      }
      case '_usage': {
        // Die Tokenzahlen meldet der Anbieter erst nach der Antwort, deshalb kommen sie als eigenes Ereignis nachgereicht
        const it = byKey.get('agent:' + ev.messageId) as any;
        if (it && (ev.tokIn || ev.tokOut)) { it.tokIn = Number(ev.tokIn) || 0; it.tokOut = Number(ev.tokOut) || 0; }
        break;
      }
      case 'tool_call': {
        const t: Tool = { kind: 'tool', ts: T, te: T, seq: i, id: ev.toolCallId, n: ++n, title: ev.title || 'Werkzeug', tool: ev._meta?.goose?.toolCall?.toolName || '', input: ev.rawInput, status: ev.status || 'pending', output: '', live: '' };
        tools.set(ev.toolCallId, t);
        items.push(t);
        lastTextKey = '';
        break;
      }
      case 'tool_call_update': {
        const t = tools.get(ev.toolCallId);
        if (!t) break;
        if (T) t.te = T;
        if (ev.status) t.status = ev.status;
        const chunks = ev._meta?.toolNotification?.params?.chunks;
        if (Array.isArray(chunks)) t.live += chunks.map((c: any) => c.output || '').join('');
        if (Array.isArray(ev.content)) {
          const txt = ev.content.map((c: any) => c?.content?.text || '').filter(Boolean).join('\n');
          if (txt) t.output = txt;
        }
        break;
      }
      case '_error':
        items.push({ kind: 'error', id: 'e' + i, text: ev.text });
        lastTextKey = '';
        break;
      case '_schnitt':
        items.push({ kind: 'schnitt', id: 's' + i, text: String(ev.text || 'Schnitt'), protokoll: String(ev.protokoll || ''), nummer: Number(ev.nummer) || undefined, ts: T || undefined });
        lastTextKey = '';
        break;
    }
  });
  return { items, tools: [...tools.values()], thoughts };
}

// Sehr kleines, sicheres Markdown: nur Codebloecke, Inline Code, Fett. Alles andere bleibt Text.
export function renderMarkdown(src: string): { type: 'code' | 'text'; value: string }[] {
  const out: { type: 'code' | 'text'; value: string }[] = [];
  const re = /```[^\n]*\n([\s\S]*?)```/g;
  let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(src))) { if (m.index > last) out.push({ type: 'text', value: src.slice(last, m.index) }); out.push({ type: 'code', value: m[1] }); last = m.index + m[0].length; }
  if (last < src.length) out.push({ type: 'text', value: src.slice(last) });
  return out;
}
