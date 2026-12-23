// The model: `blood/` compiled to WebAssembly, by `vp dev` and `vp build`. What
// each function answers, and in what order, is in `blood/page.blood` and
// `blood/page/town.blood`.

type Buffer = [pointer: number, length: number];
type Seed = number;

interface Exports {
  memory: WebAssembly.Memory;
  blood_alloc(bytes: number, align: number): number;
  blood_free(pointer: number, bytes: number): void;

  shift_open(seed: Seed): bigint;
  shift_close(shift: bigint): number;
  shift_advance(shift: bigint, ms: number, keys: number): void;
  shift_snapshot(shift: bigint, ...out: Buffer): number;
  shift_plan(shift: bigint, ...out: Buffer): number;

  rule_name(id: number, ...out: Buffer): number;
  rule_citation(id: number, ...out: Buffer): number;
  rule_fine(id: number): number;
  rule_points(id: number): number;

  world_node(seed: Seed, i: number, j: number, ...out: Buffer): number;
  world_road(seed: Seed, i: number, j: number, east: number, ...out: Buffer): number;
  world_outline(seed: Seed, i: number, j: number, ...out: Buffer): number;
  world_cell(seed: Seed, i: number, j: number, ...out: Buffer): number;
  world_drawn(seed: Seed, i: number, j: number, ...out: Buffer): number;

  draw_shelves(...out: Buffer): number;
  draw_model(kind: number, seed: number, width: number, depth: number, ...out: Buffer): number;
  draw_car(body: number, colour: number, ...out: Buffer): number;
  draw_player(...out: Buffer): number;
  draw_flag(height: number, ...out: Buffer): number;
  draw_pennants(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    ...out: Buffer
  ): number;
  draw_palette(...out: Buffer): number;

  stage_open(look: number): bigint;
  stage_close(stage: bigint): number;
  stage_model(stage: bigint, kind: number, seed: number, x: number, z: number, turn: number): void;
  stage_corners(stage: bigint, ...out: Buffer): number;
  stage_paints(stage: bigint, ...out: Buffer): number;
  stage_boards(stage: bigint, ...out: Buffer): number;
  stage_frame(
    stage: bigint,
    eyeX: number,
    eyeY: number,
    eyeZ: number,
    x: number,
    y: number,
    z: number,
    height: number,
    aspect: number,
    ratio: number,
    reach: number,
    ...out: Buffer
  ): number;

  town_constants(...out: Buffer): number;
  town_bridge(j: number): number;
  town_site(i: number, j: number, seed: Seed, ...out: Buffer): number;
  town_has(i: number, j: number, dir: number): number;
  town_samples(i: number, j: number, dir: number, seed: Seed, ...out: Buffer): number;
  town_control(i: number, j: number): number;
  town_shape(i: number, j: number, seed: Seed): number;
  town_approaches(i: number, j: number, seed: Seed, ...out: Buffer): number;
  town_junction_radius(i: number, j: number, seed: Seed): number;
  town_mouth(i: number, j: number, dir: number, seed: Seed): number;
  town_mouth_side(
    i: number,
    j: number,
    dir: number,
    left: number,
    seed: Seed,
    ...out: Buffer
  ): number;
  town_mouth_mid(i: number, j: number, dir: number, seed: Seed, ...out: Buffer): number;
  town_corner_between(
    i: number,
    j: number,
    a: number,
    b: number,
    seed: Seed,
    ...out: Buffer
  ): number;
  town_block_exists(i: number, j: number): number;
  town_rings_in(i: number, j: number, seed: Seed): number;
  town_lots_on(i: number, j: number, side: number, ring: number, seed: Seed): number;
  town_lot_at(
    i: number,
    j: number,
    side: number,
    ring: number,
    t: number,
    seed: Seed,
    ...out: Buffer
  ): number;
  town_lot_built(i: number, j: number, side: number, ring: number, t: number, seed: Seed): number;
  town_core_lots_w(i: number, j: number, seed: Seed): number;
  town_core_lots_d(i: number, j: number, seed: Seed): number;
  town_core_at(i: number, j: number, u: number, v: number, seed: Seed, ...out: Buffer): number;
  town_core_open(i: number, j: number, a: number, b: number, seed: Seed): number;
  town_core_lot_at(i: number, j: number, a: number, b: number, seed: Seed, ...out: Buffer): number;
  town_core_lot_built(i: number, j: number, a: number, b: number, seed: Seed): number;
  town_prop_at(i: number, j: number, side: number, t: number, seed: Seed, ...out: Buffer): number;
  town_prop_built(i: number, j: number, side: number, t: number, seed: Seed): number;
  town_core_tree(i: number, j: number, a: number, b: number, seed: Seed, ...out: Buffer): number;
  town_core_tree_built(i: number, j: number, a: number, b: number, seed: Seed): number;
  town_split_code(i: number, j: number, p: number, seed: Seed): number;
  town_split_point(i: number, j: number, p: number, k: number, seed: Seed, ...out: Buffer): number;
  town_rect(i: number, j: number, p: number, seed: Seed, ...out: Buffer): number;
  town_patch(i: number, j: number, u: number, v: number, seed: Seed, ...out: Buffer): number;
}

const url = new URL("./lajur.wasm", import.meta.url);

/** What this file uses of Node, which the page's types leave out. */
interface Node {
  process: { getBuiltinModule(id: "node:fs"): { readFileSync(file: URL): BufferSource } };
}

// The scripts and the tests run in Node, where the module is a file and `fetch`
// reads none.
async function load(): Promise<Exports> {
  const { instance } =
    url.protocol === "file:"
      ? await WebAssembly.instantiate(
          (globalThis as unknown as Node).process.getBuiltinModule("node:fs").readFileSync(url),
        )
      : await WebAssembly.instantiateStreaming(fetch(url));
  return instance.exports as unknown as Exports;
}

export const model = await load();

// One buffer takes every answer; it grows to the longest one asked for.
let room = 1 << 18;
let pointer = model.blood_alloc(room, 16) >>> 0;

function answer(ask: (pointer: number, length: number) => number, size: number): number {
  let length = ask(pointer, Math.floor(room / size)) >>> 0;
  if (length * size > room) {
    model.blood_free(pointer, room);
    room = length * size;
    pointer = model.blood_alloc(room, 16) >>> 0;
    length = ask(pointer, Math.floor(room / size)) >>> 0;
  }
  return length;
}

/** The text a function writes. */
export function text(ask: (...out: Buffer) => number): string {
  const length = answer(ask, 1);
  return new TextDecoder().decode(new Uint8Array(model.memory.buffer, pointer, length));
}

/** The words a function writes, to be read before the next question. */
export function words(ask: (...out: Buffer) => number): Words {
  const length = answer(ask, 4);
  return new Words(new DataView(model.memory.buffer, pointer, length * 4));
}

/** Reads an answer from its first word to its last. */
export class Words {
  private view: DataView;
  private at = 0;

  constructor(view: DataView) {
    this.view = view;
  }

  get empty(): boolean {
    return this.view.byteLength === 0;
  }

  /** An unsigned number. */
  u(): number {
    return this.view.getUint32(this.next(), true);
  }

  /** A signed number. */
  i(): number {
    return this.view.getInt32(this.next(), true);
  }

  /** A fraction. */
  f(): number {
    return this.view.getFloat32(this.next(), true);
  }

  /** `count` fractions in a row, copied out of the model's memory. */
  floats(count: number): Float32Array<ArrayBuffer> {
    const { buffer, byteOffset } = this.view;
    const at = byteOffset + this.at;
    this.at += count * 4;
    return new Float32Array(buffer.slice(at, at + count * 4) as ArrayBuffer);
  }

  /**
   * A list as it lies in the model's memory, there until the next question.
   * `size` is the words of one item.
   */
  block(size = 1): Uint32Array<ArrayBuffer> {
    const count = this.u() * size;
    const { buffer, byteOffset } = this.view;
    const at = byteOffset + this.at;
    this.at += count * 4;
    return new Uint32Array(buffer as ArrayBuffer, at, count);
  }

  bool(): boolean {
    return this.u() !== 0;
  }

  /** One of `names`, sent as its place among them. */
  name<T extends string>(names: readonly T[]): T {
    return names[this.u()]!;
  }

  /** A text, a word for each of its bytes. */
  text(): string {
    return new TextDecoder().decode(Uint8Array.from(this.list(() => this.u())));
  }

  list<T>(read: (w: this) => T): T[] {
    return Array.from({ length: this.u() }, () => read(this));
  }

  private next(): number {
    this.at += 4;
    return this.at - 4;
  }
}
