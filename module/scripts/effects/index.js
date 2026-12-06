/**
 * Every effect, loaded for its defineEffect() side effects. A new effect file goes here (and gets a binding in
 * foundry/moves.js to fire from a sheet). Order sets the lab's group order.
 */
import "./impacts.js";
import "./weapons.js";
import "./fireworks.js";
import "./fireball.js";
import "./wall-of-force.js";
import "./dispel-magic.js";
import "./eldritch-blast.js";
import "./hex.js";
import "./storm-of-radiance.js";
import "./misty-step.js";
import "./suggestion.js";
import "./unarmed.js";
import "./smites.js";
import "./paladin-auras.js";
import "./yashid.js";
import "./flame-strike.js";

export { EFFECTS, IMPACTS, defineEffect, defineImpact, impact } from "./registry.js";
