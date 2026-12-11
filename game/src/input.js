// Keyboard turn bindings and canvas click handlers for encounter tactics.

import { getEncounterChoiceRects } from './render.js';

export function bindInput(canvas, handlers) {
  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key;
    let action = null;

    if (key === 'ArrowUp' || key === 'w' || key === 'W' || key === 'k' || key === 'K') {
      action = { type: 'MOVE', dx: 0, dy: -1 };
    } else if (key === 'ArrowDown' || key === 's' || key === 'S' || key === 'j' || key === 'J') {
      action = { type: 'MOVE', dx: 0, dy: 1 };
    } else if (key === 'ArrowLeft' || key === 'a' || key === 'A' || key === 'h' || key === 'H') {
      action = { type: 'MOVE', dx: -1, dy: 0 };
    } else if (key === 'ArrowRight' || key === 'd' || key === 'D' || key === 'l' || key === 'L') {
      action = { type: 'MOVE', dx: 1, dy: 0 };
    } else if (key === '1' || key === '2' || key === '3' || key === '4') {
      action = { type: 'CHOICE', slot: Number(key) };
    } else if (key === 'e' || key === 'E' || key === '.' || key === ' ') {
      action = { type: 'WAIT' };
    } else if (key === 'r' || key === 'R') {
      e.preventDefault();
      handlers.onRestartSameSeed();
      return;
    } else if (key === 'n' || key === 'N') {
      e.preventDefault();
      handlers.onNextSeed();
      return;
    }

    if (action) {
      e.preventDefault();
      handlers.onAction(action);
    }
  }

  function onClick(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const cx = (e.clientX - rect.left) * scaleX;
    const cy = (e.clientY - rect.top) * scaleY;

    for (const box of getEncounterChoiceRects()) {
      if (cx >= box.x && cx <= box.x + box.w && cy >= box.y && cy <= box.y + box.h) {
        handlers.onAction({ type: 'CHOICE', slot: box.slot });
        return;
      }
    }
  }

  window.addEventListener('keydown', onKeyDown);
  canvas.addEventListener('click', onClick);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    canvas.removeEventListener('click', onClick);
  };
}
