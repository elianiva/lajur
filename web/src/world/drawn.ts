/** A cell ready to draw, as `blood/draw/cell.blood` makes it. */
import { model, words, type Words } from "../model/wasm.ts";
import { COURT_USES, SPECIES, USES, type Pt } from "./cells.ts";

/** The ground's materials, by their names in the kit. */
const MATERIALS = [
  "asphalt",
  "lane",
  "paint",
  "walk",
  "paving",
  "ground",
  "grass",
  "field",
  "water",
  "concrete",
  "kerb",
] as const;

/** Triangles facing up, three numbers a corner, in metres from the cell's corner. */
export interface GroundMesh {
  material: (typeof MATERIALS)[number];
  at: Float32Array<ArrayBuffer>;
}

/** A footprint, in world metres; (ux, uz) points at its street. */
export interface Building {
  kind: string;
  variant: number;
  x: number;
  z: number;
  ux: number;
  uz: number;
  width: number;
  depth: number;
}

/** A canopy and its radius, in world metres. */
export interface Canopy {
  kind: string;
  variant: number;
  x: number;
  z: number;
  r: number;
  turn: number;
}

/** Plain data, so a worker can make it and post it. */
export interface Drawn {
  corner: Pt;
  ground: GroundMesh[];
  buildings: Building[];
  trees: Canopy[];
}

export function drawn(seed: number, i: number, j: number): Drawn {
  const w = words((...out) => model.world_drawn(seed, i, j, ...out));
  const corner = { x: w.i() / 100, z: w.i() / 100 };
  const building = (names: readonly string[]) => (): Building => ({
    kind: w.name(names),
    variant: w.u(),
    ...place(w, corner),
    ux: w.f(),
    uz: w.f(),
    width: w.f(),
    depth: w.f(),
  });
  return {
    corner,
    ground: w.list(() => ({ material: w.name(MATERIALS), at: w.floats(w.u() * 3) })),
    buildings: [...w.list(building(USES)), ...w.list(building(COURT_USES))],
    trees: w.list(() => ({
      kind: w.name(SPECIES),
      variant: w.u(),
      ...place(w, corner),
      r: w.f(),
      turn: w.f(),
    })),
  };
}

const place = (w: Words, corner: Pt): Pt => ({ x: corner.x + w.f(), z: corner.z + w.f() });
