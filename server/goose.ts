// Adapter zu Goose. Einzige Stelle, die das Goose Protokoll kennt.
// Startet `goose acp` als Kindprozess und spricht JSON-RPC zeilenweise ueber stdin/stdout.
import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';

export const TESTED_GOOSE_VERSION = '1.60.1';
const G = '_goose/unstable/';

type Pending = { resolve: (v: any) => void; reject: (e: any) => void; timer?: ReturnType<typeof setTimeout> };
export type AgentRequest = { rid: string; method: string; params: any };
export type GooseStatus = 'starting' | 'ready' | 'down';

export class GooseError extends Error {
  code?: number;
  data?: unknown;
  constructor(message: string, code?: number, data?: unknown) { super(message); this.code = code; this.data = data; }
}

export class GooseAdapter extends EventEmitter {
  bin: string;
  cwd: string;
  clientName: string;
  status: GooseStatus = 'down';
  version = '';
  lastError = '';
  private proc: ChildProcess | null = null;
  private nextId = 0;
  private pending = new Map<number, Pending>();
  private agentReqs = new Map<string, number | string>();
  private nextRid = 0;
  private restarts = 0;
  private stopping = false;
  private stderrTail: string[] = [];

  constructor(opts: { bin: string; cwd: string; clientName: string }) {
    super();
    this.bin = opts.bin;
    this.cwd = opts.cwd;
    this.clientName = opts.clientName;
  }

  private setStatus(s: GooseStatus) { this.status = s; this.emit('status', s); }

  async start(): Promise<void> {
    this.stopping = false;
    this.setStatus('starting');
    let p: ChildProcess;
    try {
      p = spawn(this.bin, ['acp'], { cwd: this.cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) {
      this.lastError = String(e);
      this.setStatus('down');
      this.scheduleRestart();
      throw e;
    }
    this.proc = p;
    let buf = '';
    p.stdout!.setEncoding('utf8');
    p.stdout!.on('data', (d: string) => {
      buf += d;
      let i: number;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line) this.onLine(line);
      }
    });
    p.stderr!.setEncoding('utf8');
    p.stderr!.on('data', (d: string) => { this.emit('stderr', d); this.stderrTail.push(d); if (this.stderrTail.length > 40) this.stderrTail.shift(); });
    p.on('error', (e) => { this.lastError = String(e); this.onExit(p); });
    p.on('exit', (code) => { if (code) this.lastError = `goose beendet mit Code ${code}. ${this.stderrTail.slice(-3).join('').slice(-400)}`; this.onExit(p); });

    const init = await this.request('initialize', {
      protocolVersion: 1,
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
        // Ohne diese Ankuendigung lassen sich Rezepte mit Parametern nicht starten (Spike 4).
        _meta: { goose: { recipeParameterRequests: true } }
      },
      clientInfo: { name: this.clientName, version: '0.1.0' }
    }, 60000);
    this.version = init?.agentInfo?.version || '';
    this.restarts = 0;
    this.lastError = '';
    this.setStatus('ready');
    this.emit('ready');
  }

  stop() {
    this.stopping = true;
    const p = this.proc;
    if (p) { try { p.stdin?.end(); } catch { /* egal */ } setTimeout(() => { try { p.kill(); } catch { /* egal */ } }, 1000); }
  }

  // Neustart ohne Abschaltabsicht: der Kindprozess wird ersetzt, die Sitzungen laedt die App bei Bedarf neu.
  // Gedacht fuer geaenderte Umgebungsvariablen, die Goose nur beim Start liest.
  async neustart(): Promise<void> {
    const p = this.proc;
    this.proc = null;
    if (p) { try { p.stdin?.end(); } catch { /* egal */ } setTimeout(() => { try { p.kill(); } catch { /* egal */ } }, 500); }
    for (const [, r] of this.pending) { if (r.timer) clearTimeout(r.timer); r.reject(new GooseError('Goose wird neu gestartet')); }
    this.pending.clear();
    this.agentReqs.clear();
    this.restarts = 0;
    this.setStatus('down');
    this.emit('down');
    await this.start();
  }

  get versionMismatch() { return !!this.version && this.version !== TESTED_GOOSE_VERSION; }

  private onExit(p: ChildProcess) {
    if (this.proc !== p) return;
    this.proc = null;
    for (const [, r] of this.pending) { if (r.timer) clearTimeout(r.timer); r.reject(new GooseError('Goose Prozess beendet')); }
    this.pending.clear();
    this.agentReqs.clear();
    this.setStatus('down');
    this.emit('down');
    if (!this.stopping) this.scheduleRestart();
  }

  private scheduleRestart() {
    const delay = Math.min(30000, 1000 * 2 ** this.restarts++);
    setTimeout(() => { if (!this.stopping && !this.proc) this.start().catch(() => { /* Neustart plant sich selbst */ }); }, delay);
  }

  private onLine(line: string) {
    let m: any;
    try { m = JSON.parse(line); } catch { return; }
    if (m.id !== undefined && m.id !== null && !m.method) {
      const r = this.pending.get(m.id);
      if (!r) return;
      this.pending.delete(m.id);
      if (r.timer) clearTimeout(r.timer);
      if (m.error) r.reject(new GooseError(m.error.data ? `${m.error.message}: ${typeof m.error.data === 'string' ? m.error.data : JSON.stringify(m.error.data).slice(0, 600)}` : m.error.message, m.error.code, m.error.data));
      else r.resolve(m.result);
      return;
    }
    if (m.method && m.id !== undefined && m.id !== null) {
      if (m.method === 'session/request_permission' || m.method === G + 'session/recipe/request-params') {
        const rid = 'r' + ++this.nextRid;
        this.agentReqs.set(rid, m.id);
        const req: AgentRequest = { rid, method: m.method === 'session/request_permission' ? 'permission' : 'recipeParams', params: m.params };
        this.emit('agentRequest', req);
      } else {
        this.send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found' } });
      }
      return;
    }
    if (m.method === 'session/update' && m.params?.sessionId && m.params.update) {
      this.emit('update', m.params.sessionId as string, m.params.update);
    }
  }

  private send(o: unknown) {
    if (!this.proc?.stdin?.writable) throw new GooseError('Goose ist nicht verbunden');
    this.proc.stdin.write(JSON.stringify(o) + '\n');
  }

  request(method: string, params: unknown, timeoutMs = 60000): Promise<any> {
    if (!this.proc) return Promise.reject(new GooseError('Goose ist nicht verbunden'));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const entry: Pending = { resolve, reject };
      if (timeoutMs > 0) entry.timer = setTimeout(() => { this.pending.delete(id); reject(new GooseError(`Zeitüberschreitung bei ${method}`)); }, timeoutMs);
      this.pending.set(id, entry);
      try { this.send({ jsonrpc: '2.0', id, method, params }); } catch (e) { this.pending.delete(id); if (entry.timer) clearTimeout(entry.timer); reject(e); }
    });
  }

  private respond(rid: string, result: unknown) {
    const id = this.agentReqs.get(rid);
    if (id === undefined) throw new GooseError('Anfrage ist nicht mehr offen');
    this.agentReqs.delete(rid);
    this.send({ jsonrpc: '2.0', id, result });
  }

  // Sitzungen
  newSession(cwd: string, meta: Record<string, unknown>) { return this.request('session/new', { cwd, mcpServers: [], _meta: { client: this.clientName, ...meta } }, 0); }
  loadSession(sessionId: string, cwd: string) { return this.request('session/load', { sessionId, cwd, mcpServers: [] }, 120000); }
  prompt(sessionId: string, text: string, extra: any[] = []) { return this.request('session/prompt', { sessionId, prompt: [{ type: 'text', text }, ...extra] }, 0); }
  steer(sessionId: string, runId: string, text: string) { return this.request(G + 'session/steer', { sessionId, expectedRunId: runId, prompt: [{ type: 'text', text }] }, 20000); }
  cancel(sessionId: string) { this.send({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId } }); }
  setMode(sessionId: string, modeId: string) { return this.request('session/set_mode', { sessionId, modeId }, 20000); }
  setConfigOption(sessionId: string, configId: string, value: string) { return this.request('session/set_config_option', { sessionId, configId, value }, 30000); }
  info(sessionId: string) { return this.request(G + 'session/info', { sessionId }, 20000); }
  rename(sessionId: string, title: string) { return this.request(G + 'session/rename', { sessionId, title }, 20000); }
  setWorkingDir(sessionId: string, workingDir: string) { return this.request(G + 'session/working-dir/update', { sessionId, workingDir }, 30000); }
  closeSession(sessionId: string) { return this.request('session/close', { sessionId }, 30000); }
  archiveSession(sessionId: string) { return this.request(G + 'session/archive', { sessionId }, 30000); }
  truncate(sessionId: string, truncateFrom: number) { return this.request(G + 'session/conversation/truncate', { sessionId, truncateFrom }, 30000); }
  exportSession(sessionId: string) { return this.request(G + 'session/export', { sessionId }, 60000); }
  importSession(input: string) { return this.request(G + 'session/import', { input }, 60000); }
  contextReport(sessionId: string) { return this.request(G + 'context/report', { sessionId }, 20000); }

  // Erweiterungen je Sitzung (Spike 6): entfernen per extensionKey, hinzufuegen mit dem Eintrag aus der Liste
  sessionExtensions(sessionId: string) { return this.request(G + 'session/extensions/list', { sessionId }, 20000); }
  configExtensions() { return this.request(G + 'config/extensions/list', {}, 20000); }
  removeExtension(sessionId: string, extensionKey: string) { return this.request(G + 'session/extensions/remove', { sessionId, extensionKey }, 60000); }
  addExtension(sessionId: string, extension: unknown) { return this.request(G + 'session/extensions/add', { sessionId, extension }, 120000); }

  configRead(key: string) { return this.request(G + 'config/read', { key }, 20000); }
  configUpsert(key: string, value: string) { return this.request(G + 'config/upsert', { key, value }, 20000); }
  recipes() { return this.request(G + 'recipes/list', {}, 20000); }

  // Antworten auf Anfragen von Goose
  answerPermission(rid: string, optionId: string) { this.respond(rid, { outcome: { outcome: 'selected', optionId } }); }
  answerRecipeParams(rid: string, values: Record<string, string> | null) {
    this.respond(rid, values ? { action: 'submit', values } : { action: 'cancel', values: {} });
  }
}
