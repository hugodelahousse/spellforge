/** The 3D ground markings (cracks, scorch, frost, sunbursts…) drawn into the scene as a sprite just under the tokens. */
import { setGroundHost } from "../engine/engine.js";
import { MODULE } from "./context.js";

setGroundHost(el => {
  const texture = PIXI.Texture.from(el);
  let sprite = null;
  const place = () => {
    if (!canvas.ready || !canvas.primary) return null;
    if (!sprite || sprite.destroyed || sprite.parent !== canvas.primary) {
      sprite = new PIXI.Sprite(texture);
      sprite.name = `${MODULE}-ground`;
      const L = canvas.primary.constructor.SORT_LAYERS ?? {};
      sprite.elevation = 0;
      sprite.sortLayer = (L.TOKENS ?? 700) - 1;   // above tiles and the map, just under tokens at the same elevation
      sprite.sort = 0;
      sprite.eventMode = "none";
      canvas.primary.addChild(sprite);
      canvas.primary.sortDirty = true;
    }
    return sprite;
  };
  return {
    update() {
      const s = place();
      if (!s) return;
      const k = canvas.stage.scale.x, { x, y } = canvas.stage.pivot, w = window.innerWidth, h = window.innerHeight;
      s.position.set(x - w / 2 / k, y - h / 2 / k);
      s.width = w / k; s.height = h / k;
      const bt = texture.baseTexture;   // PIXI doesn't notice the canvas resizing: size it to the canvas, then re-upload
      if (bt.realWidth !== el.width || bt.realHeight !== el.height) bt.resource.resize(el.width, el.height);
      bt.update();
    }
  };
});
