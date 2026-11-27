// Fehler mit HTTP Status: wird von den Routen geworfen, die Antwort wertet nur den Status aus.
export class HttpError extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status; } }

export function httpError(status: number, msg: string) { return new HttpError(status, msg); }
