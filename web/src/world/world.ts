import { cell, road, type Cell, type Line, type Plan, type Pt } from "./cells.ts";

/**
 * A window of cells, i0 ≤ i < i0 + cols and j0 ≤ j < j0 + rows, with their
 * parcels. Any window of the same seed agrees with any other where they
 * overlap, so a minimap, a preview and the lab all draw the same world.
 */
export interface World {
  seed: number;
  cells: Cell[];
  plans: Plan[];
  /** Every road and river, the window's own east and north edges included. */
  lines: Line[];
}

export function world(seed: number, i0: number, j0: number, cols: number, rows: number): World {
  const cells: Cell[] = [];
  for (let j = j0; j < j0 + rows; j++)
    for (let i = i0; i < i0 + cols; i++) cells.push(cell(seed, i, j));
  const plans = cells.map((c) => c.plan);
  // A cell owns its south and west roads; the window's east and north edges
  // belong to cells outside it.
  const north = Array.from({ length: cols }, (_, k) => road(seed, i0 + k, j0 + rows, "E"));
  const east = Array.from({ length: rows }, (_, k) => road(seed, i0 + cols, j0 + k, "S"));
  const lines = [...cells.flatMap((c) => c.lines), ...north, ...east].filter(
    (l) => l !== undefined,
  );
  return { seed, cells, plans, lines };
}

/** The window's extent on the ground: x0, z0, x1, z1 in metres. */
export function extent(w: World): [number, number, number, number] {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (const l of w.lines)
    if (!l.river)
      for (const p of l.pts) {
        x0 = Math.min(x0, p.x);
        z0 = Math.min(z0, p.z);
        x1 = Math.max(x1, p.x);
        z1 = Math.max(z1, p.z);
      }
  return [x0, z0, x1, z1];
}

/** What a window draws, as plain data, so a worker can make it and post it. */
export interface Drawn {
  seed: number;
  plans: Plan[];
  lines: Line[];
  banks: Pt[][];
}

export function drawn(w: World): Drawn {
  return { seed: w.seed, plans: w.plans, lines: w.lines, banks: w.cells.flatMap((c) => c.banks) };
}
