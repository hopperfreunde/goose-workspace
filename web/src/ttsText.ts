// Zentrale Bereinigung fürs Vorlesen: nur sichtbarer Fließtext, keine Codeblöcke, Knöpfe, Metadaten oder Gedanken.
// Bewusst ohne DOM-Zugriff auf Modulebene, damit die Datei auch unter `node --test` importierbar bleibt.
const WEG = 'pre,button,svg,script,style,details,[data-tts-meta],[data-tts-think]';

// Weißraum vereinheitlichen: Zeilenumbrüche und Mehrfachleerzeichen werden zu einem Leerzeichen
export function cleanSpeechText(text: string): string {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

// Klont den Knoten (Element, Fragment oder Textknoten), entfernt die stummen Bereiche und gibt reinen Text zurück
export function extractReadableText(node: Node | null | undefined): string {
  if (!node) return '';
  const klon = node.cloneNode(true) as Node & { querySelectorAll?: (s: string) => NodeListOf<Element> };
  if (typeof klon.querySelectorAll === 'function') klon.querySelectorAll(WEG).forEach((n) => n.remove());
  return cleanSpeechText(klon.textContent || '');
}
