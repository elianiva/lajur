import * as THREE from "three";
import { City } from "../render/city.ts";
import { drawn } from "../world/drawn.ts";
import type { View } from "./view.ts";

/**
 * The generated world, 4×4 cells of it, drawn by the town the game drives
 * through: boxes and balls from afar, the shelf's real assets close up.
 */

const CELLS = 4;
/** Screen pixels per metre at which the real assets take over. */
const NEAR_PPM = 1.6;

export function worldView(roll: number): View {
  const seed = Math.floor(roll * 4294967296) >>> 0;
  const town = new City();
  for (let i = 0; i < CELLS; i++)
    for (let j = 0; j < CELLS; j++) town.add(`${i},${j}`, drawn(seed, i, j));

  const bounds = new THREE.Box3().setFromObject(town.group);
  bounds.min.y = 0;
  bounds.max.y = 30;
  return {
    group: town.group,
    bounds,
    maxZoom: 60,
    shadowFollows: true,
    update(_dt, camera) {
      const ppm = (window.innerHeight * camera.zoom) / (camera.top - camera.bottom);
      town.update(camera, ppm >= NEAR_PPM);
    },
  };
}
