// Der Verlauf eines Whiteboards: Jede Änderung kommt darauf, «Zurück» nimmt sie wieder weg.
// Ein eigener Haken, damit die Fläche (ArtefaktBoard.tsx) sich auf das Zeichnen beschränken kann.
import { useRef, useState } from 'react';
import type { Board } from './artefaktBoardDaten.ts';

export function useBoardVerlauf(board: Board, onChange: (b: Board) => void) {
  const verlauf = useRef<Board[]>([]);
  const [tiefe, setTiefe] = useState(0);

  // Vor einer Änderung den jetzigen Stand merken. Beim Ziehen wird nur einmal am Anfang gemerkt.
  const merke = () => {
    verlauf.current = [...verlauf.current, board].slice(-60);
    setTiefe(verlauf.current.length);
  };
  const aendern = (neu: Board, merken = true) => { if (merken) merke(); onChange(neu); };
  const zurueck = () => {
    const alt = verlauf.current.pop();
    setTiefe(verlauf.current.length);
    if (alt) onChange(alt);
  };
  return { merke, aendern, zurueck, tiefe };
}
