// Kleine Ereignisse zwischen Bausteinen und dem Workspace. Ausgelagert, damit die große Datei
// workspace.ts nicht weiter wächst: das Stand-Fenster bittet hier um das Öffnen eines Chats.
// Der Rückgabewert meldet das Lauschen wieder ab.

export function hoereChatEreignisse(v: any): () => void {
  const aufChat = (e: any) => {
    const id = e && e.detail; if (!id || !v.data.chats[id]) return;
    v.select(id); v.setState({ tab: 'chat' });
  };
  window.addEventListener('webui-chat', aufChat);
  return () => window.removeEventListener('webui-chat', aufChat);
}
