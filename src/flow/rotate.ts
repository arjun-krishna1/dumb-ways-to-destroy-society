/**
 * Portrait phones: the 16:9 stage sits centred with tall bars above and below. A small,
 * non-blocking "rotate for a bigger view" hint lives in the bottom bar (outside the stage, so
 * it never covers play) and fades after a while.
 */
import type { Stage } from '../engine/stage';
import { FONT_BODY } from '../kit/palette';

export function drawRotateHint(stage: Stage, shownFor: number, reduced: boolean): void {
  const fade = Math.min(1, shownFor / 0.4) * (shownFor > 9 ? Math.max(0, 1 - (shownFor - 9) / 0.8) : 1);
  if (fade <= 0) return;
  const g = stage.g;
  const dpr = stage.dpr;
  const barH = stage.offsetY;
  if (barH < 60) return;
  g.save();
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.globalAlpha = fade * 0.9;
  const cx = stage.cssW / 2;
  const cy = stage.offsetY + 720 * stage.scale + Math.min(barH / 2, 70);
  const s = Math.min(1, stage.cssW / 390);
  // a little phone turning sideways
  const turn = reduced ? 0.5 : (Math.sin(shownFor * 2.2) + 1) / 2;
  g.translate(cx - 108 * s, cy);
  g.rotate(-turn * Math.PI / 2);
  g.strokeStyle = '#FFF7DB';
  g.lineWidth = 3 * s;
  g.beginPath();
  g.roundRect(-10 * s, -17 * s, 20 * s, 34 * s, 4 * s);
  g.stroke();
  g.beginPath();
  g.arc(0, 11 * s, 1.8 * s, 0, Math.PI * 2);
  g.fillStyle = '#FFF7DB';
  g.fill();
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.font = `700 ${Math.round(17 * s)}px ${FONT_BODY}`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = '#FFF7DB';
  g.fillText('Rotate for a bigger view', cx - 84 * s, cy);
  g.restore();
}
