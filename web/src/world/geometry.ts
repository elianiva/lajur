/** The geometry the plan check measures a window of cells with. */
import { ART, COL, LOK, type Pt } from "./cells.ts";

export type Bounds = [number, number, number, number];

/** Half the carriageway, by road class; the river counts as a road 28 m wide. */
export const ROAD: Record<number, number> = { [ART]: 7, [COL]: 4.5, [LOK]: 2, 0: 14 };

export function inPoly(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
    const A = poly[a]!;
    const B = poly[b]!;
    if (A.z > p.z !== B.z > p.z && p.x < ((B.x - A.x) * (p.z - A.z)) / (B.z - A.z) + A.x)
      inside = !inside;
  }
  return inside;
}
export function pointSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = dx * dx + dz * dz;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz);
}
export function area(poly: Pt[]): number {
  let s = 0;
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k]!;
    const q = poly[(k + 1) % poly.length]!;
    s += p.x * q.z - q.x * p.z;
  }
  return Math.abs(s) / 2;
}
export function bbox(poly: Pt[], pad = 0): Bounds {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (const p of poly) {
    x0 = Math.min(x0, p.x);
    z0 = Math.min(z0, p.z);
    x1 = Math.max(x1, p.x);
    z1 = Math.max(z1, p.z);
  }
  return [x0 - pad, z0 - pad, x1 + pad, z1 + pad];
}

/** A bucket grid, so each test looks only at what is near. */
export class Grid<T> {
  private m = new Map<number, T[]>();
  private s: number;
  constructor(size = 24) {
    this.s = size;
  }
  add(item: T, [x0, z0, x1, z1]: Bounds): void {
    for (let a = Math.floor(x0 / this.s); a <= Math.floor(x1 / this.s); a++)
      for (let b = Math.floor(z0 / this.s); b <= Math.floor(z1 / this.s); b++) {
        const k = a * 100003 + b;
        let bucket = this.m.get(k);
        if (!bucket) this.m.set(k, (bucket = []));
        bucket.push(item);
      }
  }
  near([x0, z0, x1, z1]: Bounds): Set<T> {
    const out = new Set<T>();
    for (let a = Math.floor(x0 / this.s); a <= Math.floor(x1 / this.s); a++)
      for (let b = Math.floor(z0 / this.s); b <= Math.floor(z1 / this.s); b++)
        for (const it of this.m.get(a * 100003 + b) ?? []) out.add(it);
    return out;
  }
}
