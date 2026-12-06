/** Let the user click a point within `maxFt` of the token (right-click or Esc cancels; gives up after 30 s). */
import { gridDist } from "./context.js";

export function pickPoint(token, maxFt, label) {
  return new Promise(resolve => {
    const px = maxFt / gridDist() * canvas.grid.size;
    const ring = new PIXI.Graphics();
    ring.lineStyle(3, 0xc9b6ff, 0.9).beginFill(0xb48cff, 0.07).drawCircle(token.center.x, token.center.y, px + token.w / 2).endFill();
    (canvas.controls ?? canvas.interface).addChild(ring);
    const note = ui.notifications.info(label, { permanent: true });
    const done = p => {
      canvas.stage.off("pointerdown", down); window.removeEventListener("keydown", key); clearTimeout(timer);
      ring.destroy(); if (note) ui.notifications.remove?.(note);
      resolve(p);
    };
    const down = ev => {
      if (ev.button === 2) return done(null);
      if (ev.button !== 0) return;
      const p = ev.getLocalPosition(canvas.stage);
      if (Math.hypot(p.x - token.center.x, p.y - token.center.y) > px + token.w / 2) return ui.notifications.warn(`Too far: that's beyond ${maxFt} ft.`);
      done(p);
    };
    const key = ev => { if (ev.key === "Escape") done(null); };
    const timer = setTimeout(() => done(null), 30000);
    canvas.stage.on("pointerdown", down);
    window.addEventListener("keydown", key);
  });
}

/** Move `token` so it is centred on `pos`, snapped to the grid, without the walk animation. Returns the new centre. */
export function snappedCentre(token, pos) {
  const g = canvas.grid.size, w = token.document.width * g, h = token.document.height * g;
  const dest = canvas.grid.getSnappedPoint({ x: pos.x - w / 2, y: pos.y - h / 2 }, { mode: CONST.GRID_SNAPPING_MODES.TOP_LEFT_CORNER });
  return { dest, centre: { x: dest.x + w / 2, y: dest.y + h / 2 } };
}
