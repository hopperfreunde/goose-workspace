// Das offene Whiteboard im Artefakt-Reiter: anlegen, ändern (mit kurzer Verzögerung sichern), sichern,
// neue Fassung anlegen und einen Auftrag an den Chat daraus bauen. Der Haken hält nur diesen Zustand,
// die Leinwand und die übrigen Werkzeuge bleiben im Panel.
import { useEffect, useRef, useState } from 'react';
import { boardNeu, boardSpeichern, boardFassung, type BoardDaten } from './artefaktBoardSpeichern';
import { alsAuftrag } from './artefaktBoardAuftrag';
import type { Board, BoardStand } from './artefaktBoardDaten';

type Lager = {
  chatId: string | null;
  projektId: string | null;
  notify: (m: string) => void;
  setDraft?: (t: string) => void;
  /** Die Bibliothek hat etwas Neues zu zeigen. */
  aufNeu: () => void;
  /** Das Schubfach der Bibliothek soll zugehen (nach dem Anlegen eines Boards). */
  aufSchliessen?: () => void;
};

export function useBoard(l: Lager) {
  const [board, setBoard] = useState<BoardDaten | null>(null);
  const [stand, setStand] = useState<BoardStand>('ruhe');
  const uhr = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sichern = async (d: BoardDaten) => {
    setStand('speichert');
    try { await boardSpeichern({ id: d.id, board: d.board }); setStand('gesichert'); l.aufNeu(); }
    catch { setStand('fehler'); }
  };
  // Jede Änderung erscheint sofort; geschrieben wird kurz nach der letzten Bewegung, nicht bei jedem Pixel.
  const aendern = (b: Board) => {
    setBoard((alt) => {
      if (!alt) return alt;
      const neu = { ...alt, board: b };
      if (uhr.current) clearTimeout(uhr.current);
      uhr.current = setTimeout(() => { void sichern(neu); }, 900);
      return neu;
    });
    setStand('speichert');
  };
  useEffect(() => () => { if (uhr.current) clearTimeout(uhr.current); }, []);

  const neues = async () => {
    try {
      const b = await boardNeu({ chatId: l.chatId, projektId: l.projektId, titel: 'Whiteboard' });
      setBoard(b); setStand('ruhe'); l.aufSchliessen?.(); l.aufNeu();
    } catch (e: any) { l.notify(e.message); }
  };
  const fassung = async () => {
    if (!board) return;
    try {
      const n = await boardFassung(board);
      setBoard(n); setStand('gesichert'); l.notify('Neue Fassung v' + n.faellung + ' angelegt');
    } catch (e: any) { setStand('fehler'); l.notify(e.message); }
  };
  const auftrag = (zusatz: string) => {
    if (!board) return;
    if (!l.setDraft) { l.notify('Bitte im Chat darum bitten, dann erscheint die Vorschau hier.'); return; }
    l.setDraft(alsAuftrag(board.board, zusatz)); l.notify('Der Auftrag liegt in der Eingabe, du kannst ihn losschicken');
  };

  return { board, setBoard, stand, setStand, sichern, aendern, neues, fassung, auftrag };
}
