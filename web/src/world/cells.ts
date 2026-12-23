/**
 * The world's roads, one cell at a time.
 *
 * Every cell is a function of (seed, i, j) alone, so cells can be generated
 * in any order, ahead of the driver, and still meet their neighbours exactly.
 *
 *   Layer 1  a jittered lattice of main roads, 650 m apart: every third line
 *            an arterial, the rest collectors. Some segments are dropped, by a
 *            rule that never leaves a crossing with fewer than two roads.
 *            Rivers run through every fourth row of cells.
 *   Layer 2  each cell has a curved frame (a Coons patch of its four roads) and
 *            is cut into blocks by up to two collectors.
 *   Layer 3  each block is filled by the density field: sawah and kebun stay
 *            open; a tree of lokal streets, a comb, a grid, or a ring lane
 *            round a civic court. Lokal streets reach a main road only at
 *            entrance slots both sides of it share.
 *
 *   Layer 4  each block's lots, courts and trees.
 *
 * Every layer is the model's: `blood/game/world.blood` and
 * `blood/game/parcels.blood`. This file reads a cell in world metres.
 */
import { model, words, type Words } from "../model/wasm.ts";

export interface Pt {
  x: number;
  z: number;
}

/** A lattice segment runs east from its node, or south. */
export type Dir = "E" | "S";

/** Road classes. A line of kind 0 is a river. */
export const ART = 1;
export const COL = 2;
export const LOK = 3;

export interface Line {
  kind: number;
  pts: Pt[];
  /** The lattice segment this road is: "i,j,E". */
  seg?: string;
  river?: boolean;
  /** Where a tree street ends in a turning circle. */
  bulb?: Pt;
  tree?: boolean;
  ring?: boolean;
  mouth?: boolean;
  cut?: "u" | "v";
  cross?: boolean;
}

const LANDS = ["sawah", "kebun", "tree", "comb", "grid", "ring", "shops"] as const;
export const USES = [
  "rumah",
  "petak",
  "kos",
  "warung",
  "ruko",
  "minimarket",
  "bengkel",
  "gudang",
  "kantor",
  "apartemen",
  "rusun",
  "mal",
  "masjid",
  "gereja",
  "klenteng",
  "sekolah",
  "puskesmas",
  "spbu",
] as const;
export const COURT_USES = [
  "alun",
  "pasar",
  "sekolah",
  "gudang",
  "lapangan",
  "masjid",
  "pendopo",
] as const;
export const SPECIES = ["mangga", "beringin", "flamboyan", "bambu"] as const;

export type BlockType = (typeof LANDS)[number];
export type Use = (typeof USES)[number];
export type CourtUse = (typeof COURT_USES)[number];
export type Species = (typeof SPECIES)[number];

export interface Block {
  type: BlockType;
  /** The density at the block's middle. */
  d: number;
  poly: Pt[];
}

/** A building's footprint. The first edge, poly[0] to poly[1], faces its street. */
export interface Lot {
  use: Use;
  poly: Pt[];
}

/**
 * A civic court, as a frame rectangle of 8 points a side. A yard is only
 * ground: the courts inside it hold the buildings.
 */
export interface CourtArea {
  use: CourtUse;
  poly: Pt[];
  yard?: true;
}

export interface Tree {
  x: number;
  z: number;
  r: number;
  sp: Species;
}

/** What stands on a cell. */
export interface Plan {
  blocks: Block[];
  lots: Lot[];
  courts: CourtArea[];
  trees: Tree[];
}

export interface Cell {
  i: number;
  j: number;
  lines: Line[];
  /** The green strips beside a river, one for each stretch between collectors. */
  banks: Pt[][];
  plan: Plan;
}

// ---- Rolls, for the renderer's own variety ------------------------------------

const mix32 = (a: number, b: number): number => {
  let h = Math.imul(a ^ Math.imul(b, 0x9e3779b1), 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
};
/** A number in [0, 1) from the seed and any integers: the model's own mix. */
export const hash = (seed: number, ...xs: number[]): number =>
  xs.reduce((h, x) => mix32(h, (x | 0) >>> 0), seed >>> 0) / 4294967296;

// ---- Reading the model --------------------------------------------------------

/** A point in the model's centimetres. */
const point = (w: Words): Pt => ({ x: w.i() / 100, z: w.i() / 100 });

/** A list of points in metres from a corner. */
const outline = (w: Words, corner: Pt): Pt[] =>
  w.list(() => ({ x: corner.x + w.f(), z: corner.z + w.f() }));

export const node = (seed: number, i: number, j: number): Pt =>
  point(words((...out) => model.world_node(seed, i, j, ...out)));

/** The lattice road from (i, j) east to (i + 1, j), or south to (i, j + 1). */
export function road(seed: number, i: number, j: number, dir: Dir): Line | undefined {
  const w = words((...out) => model.world_road(seed, i, j, dir === "E" ? 1 : 0, ...out));
  if (w.empty) return undefined;
  return { kind: w.u(), pts: w.list(() => point(w)) };
}

/** A cell's own outline, 24 points a side. */
export function cellOutline(seed: number, i: number, j: number): Pt[] {
  const w = words((...out) => model.world_outline(seed, i, j, ...out));
  return outline(w, point(w));
}

// A line's tag says what it is: 0 the lattice road east from the corner and 9
// the one south, 1 and 2 a collector across u and across v, 3 the river, 4 and
// 5 a tree street, the second ending in a turning circle, 6 a ring lane, 7 a
// mouth, 8 a cross street.
function lineOf(kind: number, tag: number, pts: Pt[], i: number, j: number): Line {
  switch (tag) {
    case 0:
      return { kind, pts, seg: `${i},${j},E` };
    case 9:
      return { kind, pts, seg: `${i},${j},S` };
    case 1:
      return { kind, pts, cut: "u" };
    case 2:
      return { kind, pts, cut: "v" };
    case 3:
      return { kind: 0, pts, river: true };
    case 4:
      return { kind, pts, tree: true };
    case 5:
      return { kind, pts, tree: true, bulb: pts[pts.length - 1]! };
    case 6:
      return { kind, pts, ring: true };
    case 7:
      return { kind, pts, mouth: true };
    default:
      return { kind, pts, cross: true };
  }
}

export function cell(seed: number, i: number, j: number): Cell {
  const w = words((...out) => model.world_cell(seed, i, j, ...out));
  const corner = point(w);
  return {
    i,
    j,
    lines: w.list(() =>
      lineOf(
        w.u(),
        w.u(),
        w.list(() => point(w)),
        i,
        j,
      ),
    ),
    ...parcels(w, corner),
  };
}

function parcels(w: Words, corner: Pt): Pick<Cell, "banks" | "plan"> {
  const blocks = w.list(() => ({
    type: w.name(LANDS),
    d: w.u() / 1024,
    poly: outline(w, corner),
  }));
  const banks = w.list(() => outline(w, corner));
  const lots = w.list(() => ({ use: w.name(USES), poly: outline(w, corner) }));
  const courts = w.list((): CourtArea => {
    const use = w.name(COURT_USES);
    const yard = w.bool();
    const poly = outline(w, corner);
    return yard ? { use, poly, yard } : { use, poly };
  });
  const trees = w.list(() => ({
    x: corner.x + w.f(),
    z: corner.z + w.f(),
    r: w.f(),
    sp: w.name(SPECIES),
  }));
  return { banks, plan: { blocks, lots, courts, trees } };
}
