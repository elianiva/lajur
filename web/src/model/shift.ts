import { model, text, words, type Words } from "./wasm.ts";

const LANES = ["Inner", "Outer"] as const;
const SIGNALS = ["Off", "ToLeft", "ToRight"] as const;
const PHASES = ["Running", "Over", "Held", "Wrecked"] as const;
const BODIES = ["Sedan", "Hatch", "Taxi", "Van", "Bus", "Truck", "Bike"] as const;

export type Body = (typeof BODIES)[number];

/** The keys held down. */
export interface Controls {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

/** The stop the car drives to, in metres, and what it pays. */
export interface OrderView {
  aboard: boolean;
  x: number;
  z: number;
  fare: number;
  /** Seconds until the drop-off is due; negative when late. */
  dueIn: number;
}

/** The light at the crossing ahead, and the crossing behind, in metres. */
export interface LightView {
  /** 0 green, 1 amber, 2 red, 3 no lights. */
  state: number;
  x: number;
  z: number;
  backX: number;
  backZ: number;
  /** Metres to the crossing along the road. */
  ahead: number;
}

/** A ticket as the slip shows it. */
export interface TicketView {
  id: number;
  tick: number;
  points: number;
}

/** One car as the renderer needs it: metres, not the model's centimetres. */
export interface CarView {
  id: number;
  lateral: number;
  z: number;
  speed: number;
  body: Body;
  colour: number;
  length: number;
}

/** The world flattened for drawing. The model stays the only source of truth. */
export interface Snapshot {
  x: number;
  /** Centimetres into the stretch the car is on. */
  along: number;
  seed: number;
  speed: number;
  limit: number;
  metres: number;
  crashed: boolean;
  signal: (typeof SIGNALS)[number];
  /** Ticks left in a lane change, and the lane it arrives in. */
  moving: number;
  lane: (typeof LANES)[number];
  target: (typeof LANES)[number];
  charges: number[];
  /** Licence points so far, and the count at which the licence is held. */
  points: number;
  heldAt: number;
  phase: (typeof PHASES)[number];
  /** Newest first. */
  tickets: TicketView[];
  /** Seconds left in the shift. */
  clock: number;
  earned: number;
  served: number;
  /** Stars, 1.0 to 5.0. */
  stars: number;
  order: OrderView;
  light: LightView;
  /** Changes whenever `plan` would. */
  planKey: number;
  traffic: CarView[];
  oncoming: CarView[];
}

/** A stretch of the route in metres, with the part driven in the model's centimetres. */
export interface Piece {
  id: number;
  pts: { x: number; z: number }[];
  length: number;
  from: number;
  to: number;
}

// The model measures lanes from the centre line; the player keeps the left half
// of the road, so their lanes sit at negative x. Oncoming cars keep the other
// half.
function car(w: Words, side: 1 | -1): CarView {
  return {
    id: w.u(),
    lateral: (side * w.i()) / 100,
    z: w.u() / 100,
    speed: w.u(),
    body: w.name(BODIES),
    colour: w.u(),
    length: w.u() / 100,
  };
}

/** One shift. The model keeps it; this holds the handle to it. */
export class Shift {
  private handle: bigint;

  constructor(seed: number) {
    this.handle = model.shift_open(seed);
  }

  close(): void {
    model.shift_close(this.handle);
  }

  advance(ms: number, keys: Controls): void {
    const held = +keys.left | (+keys.right << 1) | (+keys.up << 2) | (+keys.down << 3);
    model.shift_advance(this.handle, ms, held);
  }

  /** The stretch the car is on and the one it takes next. */
  plan(): Piece[] {
    const w = words((...out) => model.shift_plan(this.handle, ...out));
    return w.list(() => ({
      id: w.u(),
      length: w.u() / 100,
      from: w.u(),
      to: w.u(),
      pts: w.list(() => ({ x: w.i() / 100, z: w.i() / 100 })),
    }));
  }

  snapshot(): Snapshot {
    const w = words((...out) => model.shift_snapshot(this.handle, ...out));
    const lane = w.name(LANES);
    const target = w.name(LANES);
    // A manoeuvre is a count of ticks, not a jump: the car sits part way
    // between the lane it left and the one it is taking.
    const from = -w.i() / 100;
    const to = -w.i() / 100;
    const moving = w.u();
    const change = w.u();
    const done = 1 - Math.min(moving, change) / change;
    const along = w.u();
    const seed = w.u();
    const speed = w.u();
    const limit = w.u();
    const metres = w.u();
    const crashed = w.bool();
    const signal = w.name(SIGNALS);
    const points = w.u();
    const heldAt = w.u();
    const phase = w.name(PHASES);
    const clock = w.u() / 60;
    const earned = w.u();
    const served = w.u();
    const stars = w.u() / 10;
    const tick = w.i();
    const order = {
      aboard: w.bool(),
      fare: w.u(),
      dueIn: (w.i() - tick) / 60,
      x: w.i() / 100,
      z: w.i() / 100,
    };
    const light = {
      state: w.u(),
      x: w.i() / 100,
      z: w.i() / 100,
      backX: w.i() / 100,
      backZ: w.i() / 100,
      ahead: (w.u() - along) / 100,
    };
    return {
      x: from + (to - from) * done,
      along,
      seed,
      speed,
      limit,
      metres,
      crashed,
      signal,
      moving,
      lane,
      target,
      points,
      heldAt,
      phase,
      clock,
      earned,
      served,
      stars,
      order,
      light,
      planKey: w.u(),
      charges: w.list(() => w.u()),
      tickets: w.list(() => ({ id: w.u(), tick: w.u(), points: w.u() })),
      traffic: w.list(() => car(w, -1)),
      oncoming: w.list(() => car(w, 1)),
    };
  }
}

// The catalogue's numbers, asked of the catalogue itself rather than copied.
export function ruleName(id: number): string {
  return text((...out) => model.rule_name(id, ...out));
}

export function citation(id: number): string {
  return text((...out) => model.rule_citation(id, ...out));
}

export function fine(id: number): number {
  return model.rule_fine(id) >>> 0;
}

export function points(id: number): number {
  return model.rule_points(id) >>> 0;
}

/** The model's collision envelope, in metres, so meshes match it. */
export function bodyLength(body: Body): number {
  return model.body_length(BODIES.indexOf(body)) / 100;
}
