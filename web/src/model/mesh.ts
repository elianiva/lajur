// Meshes as `blood/draw/model/` makes them: plain data, so a worker can read
// them and post them. `src/assets/kit.ts` turns them into three.js meshes.
import type { Words } from "./wasm.ts";

type Floats = Float32Array<ArrayBuffer>;

export interface Paint {
  /** What a look restyles the surface by. */
  role: string;
  colour: number;
  roughness: number;
  metalness: number;
  emissive: number;
  faceted: boolean;
  bothSides: boolean;
  /** The word painted on a board; empty on every other surface. */
  text: string;
  ground: number;
  ink: number;
}

/** Triangles of one paint. No normals means they all face up. */
export interface MeshData {
  paint: Paint;
  at: Floats;
  normals: Floats;
  spots: Floats;
}

export const paintOf = (w: Words): Paint => ({
  role: w.text(),
  colour: w.u(),
  roughness: w.f(),
  metalness: w.f(),
  emissive: w.u(),
  faceted: w.bool(),
  bothSides: w.bool(),
  text: w.text(),
  ground: w.u(),
  ink: w.u(),
});

export const meshOf = (w: Words): MeshData => ({
  paint: paintOf(w),
  at: w.floats(w.u() * 3),
  normals: w.floats(w.u() * 3),
  spots: w.floats(w.u() * 2),
});
