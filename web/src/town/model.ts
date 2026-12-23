import { model, words, type Words } from "../model/wasm.ts";

/**
 * The town, read out of the model.
 *
 * `blood/game/town/` decides everything: where a junction sits, how its street
 * bends, what each approach carries, and which lot holds which building. This
 * file only reads the answers. It decides nothing, and it must not: a rule
 * that lives here has no law.
 */

const constants = words((...out) => model.town_constants(...out));

/** The seed the game ships. */
export const SEED = constants.u();
export const COLS = constants.u();
export const ROWS = constants.u();
export const PITCH_CM = constants.u();
export const MARGIN_CM = constants.u();
export const PAVEMENT_CM = constants.u();
const RIVER_GAP = constants.u();
/** The steps a cut's line is drawn in. */
export const CUT_STEPS = constants.u();

export const DIRS = ["North", "East", "South", "West"] as const;
export type DirName = (typeof DIRS)[number];

const dir = (d: DirName) => DIRS.indexOf(d);

export interface Pt {
  x: number;
  z: number;
}

export interface Sample extends Pt {
  /** Where the street is heading, a step of 1024. */
  dx: number;
  dz: number;
}

const MARKS = ["StopLine", "GiveWayLine", "NoLine"] as const;
const POSTS = ["PriorityWarning", "GiveWaySign", "StopSign", "NoSign"] as const;
const CONTROLS = ["Signal", "Roundabout", "Uncontrolled"] as const;
const SHAPES = ["FourEqual", "FourMajor", "StraightT", "SkewT", "Bend"] as const;
const LOT_KINDS = [
  "Ruko",
  "Warung",
  "House",
  "Kos",
  "Petak",
  "Filler",
  "Minimarket",
  "Bengkel",
  "Gudang",
] as const;
const PROP_KINDS = ["Mangga", "Palm", "Kamboja", "Semak", "Pole", "Pot"] as const;

export type Mark = (typeof MARKS)[number];
export type Post = (typeof POSTS)[number];
export type Control = (typeof CONTROLS)[number];
export type Shape = (typeof SHAPES)[number];
export type LotKind = (typeof LOT_KINDS)[number];
export type PropKind = (typeof PROP_KINDS)[number];

export interface Approach {
  d: DirName;
  present: boolean;
  /** Half the carriageway, in centimetres. */
  half: number;
  mark: Mark;
  line: number;
  zebra: number;
  head: boolean;
  post: Post;
}

export interface Prop extends Pt {
  /** The ground it takes, in centimetres: half a crown for a tree. */
  r: number;
  kind: PropKind;
}

export interface Lot extends Pt {
  /** The way the front looks, a step of 1024. */
  fx: number;
  fz: number;
  w: number;
  d: number;
  kind: LotKind;
  /**
   * The footprint, in centimetres, clockwise from the street side: `a` and `b`
   * are the two front corners on the frontage line, `c` and `d` the two back
   * corners. A cell of a band, so the back edge may be shorter than the front.
   */
  ax: number;
  az: number;
  bx: number;
  bz: number;
  cx: number;
  cz: number;
  dx: number;
  dz: number;
}

const point = (w: Words): Pt => ({ x: w.u(), z: w.u() });

/** The river runs between this column and the next; only the bridges cross. */
export function riverGap(): number {
  return RIVER_GAP;
}

export function bridge(j: number): boolean {
  return model.town_bridge(j) !== 0;
}

export function site(i: number, j: number): Pt {
  return point(words((...out) => model.town_site(i, j, SEED, ...out)));
}

export function has(i: number, j: number, d: DirName): boolean {
  return model.town_has(i, j, dir(d)) !== 0;
}

export function samples(i: number, j: number, d: DirName, seed = SEED): Sample[] {
  const w = words((...out) => model.town_samples(i, j, dir(d), seed, ...out));
  return w.list(() => ({ x: w.u(), z: w.u(), dx: w.i(), dz: w.i() }));
}

export function control(i: number, j: number): Control {
  return CONTROLS[model.town_control(i, j)]!;
}

export function shape(i: number, j: number): Shape {
  return SHAPES[model.town_shape(i, j, SEED)]!;
}

export function approaches(i: number, j: number): Approach[] {
  const w = words((...out) => model.town_approaches(i, j, SEED, ...out));
  return w.list(() => ({
    d: w.name(DIRS),
    present: w.bool(),
    half: w.u(),
    mark: w.name(MARKS),
    line: w.u(),
    zebra: w.u(),
    head: w.bool(),
    post: w.name(POSTS),
  }));
}

/** A block exists where both of its bounding streets do. */
export function blockExists(i: number, j: number): boolean {
  return model.town_block_exists(i, j) !== 0;
}

/** How many rings of lots a block holds, counting the frontage as ring 0. */
export function ringsIn(i: number, j: number): number {
  return model.town_rings_in(i, j, SEED);
}

/** Lots on one of a block's four frontages, at one ring in from it. */
export function lotsOn(i: number, j: number, side: number, ring: number): number {
  return model.town_lots_on(i, j, side, ring, SEED);
}

/** How far from the node an approach's kerb stops, in centimetres. */
export function mouthCm(i: number, j: number, d: DirName): number {
  return model.town_mouth(i, j, dir(d), SEED);
}

/** One end of that mouth: `left` is the left of travel, as on the road. */
export function mouthSide(i: number, j: number, d: DirName, left: boolean): Pt {
  return point(words((...out) => model.town_mouth_side(i, j, dir(d), +left, SEED, ...out)));
}

/** The point between the two kerb ends of a mouth. */
export function mouthMid(i: number, j: number, d: DirName): Pt {
  return point(words((...out) => model.town_mouth_mid(i, j, dir(d), SEED, ...out)));
}

/** Where the two kerbs of a corner would meet if the return were square. */
export function cornerBetween(i: number, j: number, a: DirName, b: DirName): Pt {
  return point(words((...out) => model.town_corner_between(i, j, dir(a), dir(b), SEED, ...out)));
}

/** The kerb return of a junction, in centimetres. */
export function junctionRadius(i: number, j: number): number {
  return model.town_junction_radius(i, j, SEED);
}

const lot = (w: Words): Lot => ({
  x: w.u(),
  z: w.u(),
  fx: w.i(),
  fz: w.i(),
  w: w.u(),
  d: w.u(),
  kind: w.name(LOT_KINDS),
  ax: w.u(),
  az: w.u(),
  bx: w.u(),
  bz: w.u(),
  cx: w.u(),
  cz: w.u(),
  dx: w.u(),
  dz: w.u(),
});

export function lotAt(i: number, j: number, side: number, ring: number, k: number): Lot {
  return lot(words((...out) => model.town_lot_at(i, j, side, ring, k, SEED, ...out)));
}

const prop = (w: Words): Prop => ({ x: w.u(), z: w.u(), r: w.u(), kind: w.name(PROP_KINDS) });

/** The prop that stands on the pavement in front of lot `t`. */
export function propAt(i: number, j: number, side: number, t: number): Prop {
  return prop(words((...out) => model.town_prop_at(i, j, side, t, SEED, ...out)));
}

/** The grid of lots that fills a block's core. */
export function coreLots(i: number, j: number): [number, number] {
  return [model.town_core_lots_w(i, j, SEED), model.town_core_lots_d(i, j, SEED)];
}

/**
 * A point of a block's core, in thousand-and-twenty-fourths of the core
 * itself. The four corners of the block's ground are (0,0) to (1024,1024).
 */
export function coreAt(i: number, j: number, u: number, v: number): Pt {
  return point(words((...out) => model.town_core_at(i, j, u, v, SEED, ...out)));
}

/** Whether a core cell stands open: a kebun with a tree, or a yard block's square. */
export function coreOpen(i: number, j: number, a: number, b: number): boolean {
  return model.town_core_open(i, j, a, b, SEED) !== 0;
}

/** The tree of an open core cell. A kebun holds a tree, never furniture. */
export interface CoreTree extends Pt {
  /** Half the crown, in centimetres. */
  r: number;
  kind: "Mangga" | "Palm" | "Kamboja";
}

export function coreTree(i: number, j: number, a: number, b: number): CoreTree {
  return prop(words((...out) => model.town_core_tree(i, j, a, b, SEED, ...out))) as CoreTree;
}

export function coreLotAt(i: number, j: number, a: number, b: number): Lot {
  return lot(words((...out) => model.town_core_lot_at(i, j, a, b, SEED, ...out)));
}

/** A street cut inside a block: a lokal street, a gang that links, or a stub that ends. */
export interface Split {
  kind: "Through" | "Gang" | "Stub";
  /** The cut's centre line, from the end it starts at to the end it stops at. */
  line: Pt[];
  /** Half the carriageway, in centimetres. */
  half: number;
}

const SPLIT_KINDS = [undefined, "Through", "Gang", "Stub"] as const;
const SPLIT_HALF = [0, 300, 150, 150];

/** The paths a block can be cut along; node 1 is the block itself. */
export const SPLIT_PATHS = [1, 2, 3, 4, 5, 6, 7];

/** What the cut at a path is: 0 none, 1 a lokal street, 2 a gang, 3 a stub. */
export function splitCode(i: number, j: number, p: number, seed = SEED): number {
  return model.town_split_code(i, j, p, seed);
}

/** A cut's centre line. */
export function splitLine(i: number, j: number, p: number, seed = SEED): Pt[] {
  return Array.from({ length: CUT_STEPS + 1 }, (_, k) =>
    point(words((...out) => model.town_split_point(i, j, p, k, seed, ...out))),
  );
}

/** What the block's cut at a path is, if it makes one. */
export function splitAt(i: number, j: number, p: number): Split | undefined {
  const code = splitCode(i, j, p);
  const kind = SPLIT_KINDS[code];
  return kind && { kind, line: splitLine(i, j, p), half: SPLIT_HALF[code]! };
}

/** The part of a block's frame the cut at a path divides, in 1024ths. */
export interface Rect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

export function rectOf(i: number, j: number, p: number, seed = SEED): Rect {
  const w = words((...out) => model.town_rect(i, j, p, seed, ...out));
  return { u0: w.u(), u1: w.u(), v0: w.u(), v1: w.u() };
}

/** A point of a block's frame, in 1024ths, on the ground. */
export function patch(i: number, j: number, u: number, v: number, seed = SEED): Pt {
  return point(words((...out) => model.town_patch(i, j, u, v, seed, ...out)));
}

/** Whether a frontage lot is built, or left out because a cut runs through it. */
export function lotBuilt(i: number, j: number, side: number, ring: number, k: number): boolean {
  return model.town_lot_built(i, j, side, ring, k, SEED) !== 0;
}

/** Whether the prop in front of frontage lot `k` stands. */
export function propBuilt(i: number, j: number, side: number, k: number): boolean {
  return model.town_prop_built(i, j, side, k, SEED) !== 0;
}

export function coreLotBuilt(i: number, j: number, a: number, b: number): boolean {
  return model.town_core_lot_built(i, j, a, b, SEED) !== 0;
}

export function coreTreeBuilt(i: number, j: number, a: number, b: number): boolean {
  return model.town_core_tree_built(i, j, a, b, SEED) !== 0;
}
