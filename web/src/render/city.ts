import * as THREE from "three";
import { shelf as homes } from "../assets/buildings.ts";
import { shelf as civic } from "../assets/civic.ts";
import { bake, mats } from "../assets/kit.ts";
import { shelf as trees } from "../assets/trees.ts";
import type { Drawn, GroundMesh } from "../world/drawn.ts";
import type { Pt } from "../world/cells.ts";

/**
 * The generated world in three dimensions, in two levels of detail.
 *
 * A town holds pieces, each one cell, laid out by `blood/draw/cell.blood`.
 * Far: every lot of a piece is a box and every tree a ball, all in one
 * BatchedMesh. Near: the 120 m tiles in view swap their boxes for the shelf's real assets, baked per material
 * into one BatchedMesh each that every piece shares, so draw calls follow the
 * number of materials and not the number of lots. Everything is drawn with the
 * kit's materials, so a look restyles it like any other mesh.
 */

const TILE = 120;

type Part = { material: THREE.Material; geometry: THREE.BufferGeometry };
type Variant = { parts: Part[]; size: THREE.Vector3; top: THREE.Material };

/** The shelf asset each lot use, court and tree is drawn with. */
const ASSET: Record<string, string> = {
  rumah: "Rumah",
  petak: "Rumah petak",
  kos: "Kos",
  warung: "Warung",
  ruko: "Ruko",
  minimarket: "Minimarket",
  bengkel: "Bengkel",
  gudang: "Gudang",
  kantor: "Kantor",
  apartemen: "Apartemen",
  rusun: "Rusun",
  mal: "Mal",
  masjid: "Masjid",
  gereja: "Gereja",
  klenteng: "Klenteng",
  sekolah: "Sekolah",
  puskesmas: "Puskesmas",
  spbu: "SPBU",
  pasar: "Pasar",
  pendopo: "Pendopo",
  lapangan: "Lapangan",
  mangga: "Mangga",
  beringin: "Beringin",
  flamboyan: "Flamboyan",
  bambu: "Bambu",
};

/** Each use, baked in the variants the model picks from, centred on its footprint, base at y = 0. */
function library(): Map<string, Variant[]> {
  const assets = new Map(
    [...homes.assets, ...civic.assets, ...trees.assets].map((a) => [a.name, a]),
  );
  const out = new Map<string, Variant[]>();
  for (const [use, name] of Object.entries(ASSET)) {
    const asset = assets.get(name);
    if (!asset) continue;
    out.set(
      use,
      [0.13, 0.47, 0.81].map((seed) => {
        const baked = bake(asset.build(seed));
        const box = new THREE.Box3().setFromObject(baked);
        const centre = box.getCenter(new THREE.Vector3());
        let top: THREE.Material = mats.roof;
        let height = -Infinity;
        const parts: Part[] = [];
        for (const mesh of baked.children as THREE.Mesh[]) {
          mesh.geometry.translate(-centre.x, -box.min.y, -centre.z);
          mesh.geometry.computeBoundingBox();
          const material = mesh.material as THREE.Material;
          // The far box wears the colour seen from above: the highest part.
          if (mesh.geometry.boundingBox!.max.y > height) {
            height = mesh.geometry.boundingBox!.max.y;
            top = material;
          }
          parts.push({ material, geometry: mesh.geometry });
        }
        return { parts, size: box.getSize(new THREE.Vector3()), top };
      }),
    );
  }
  return out;
}

/** One BatchedMesh per material; its geometries are the variants' parts. */
class Batch {
  mesh: THREE.BatchedMesh;
  private ids = new Map<THREE.BufferGeometry, number>();
  constructor(material: THREE.Material, geometries: THREE.BufferGeometry[], capacity: number) {
    const vertices = geometries.reduce((s, g) => s + g.getAttribute("position").count, 0);
    this.mesh = new THREE.BatchedMesh(capacity, vertices, vertices * 2, material);
    this.mesh.sortObjects = false;
    // Culled per object instead: the batch spans the whole window.
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    for (const g of geometries) this.ids.set(g, this.mesh.addGeometry(g));
  }
  add(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): number {
    const m = this.mesh;
    if (m.instanceCount >= m.maxInstanceCount) m.setInstanceCount(m.maxInstanceCount * 2);
    const id = m.addInstance(this.ids.get(geometry)!);
    m.setMatrixAt(id, matrix);
    return id;
  }
}

/** Flat ground of one kit material, so a look can restyle it. */
function groundMesh({ material, at }: GroundMesh, corner: Pt): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(at, 3));
  const up = new Float32Array(at.length);
  for (let k = 1; k < up.length; k += 3) up[k] = 1;
  g.setAttribute("normal", new THREE.BufferAttribute(up, 3));
  const mesh = new THREE.Mesh(g, mats[material]);
  mesh.position.set(corner.x, 0, corner.z);
  mesh.receiveShadow = true;
  return mesh;
}

// ---- One cell ----------------------------------------------------------

type Matrix = THREE.Matrix4;
type Shape = THREE.BufferGeometry;
type Placed = [Batch, number][];
type Item = { farId: number; place: () => Placed };
type Tile = { box: THREE.Box3; items: Item[]; loaded: Placed | null; seen: number };

class Piece {
  readonly group = new THREE.Group();
  private far: Batch;
  private farTop: THREE.Material[] = [];
  private tiles = new Map<string, Tile>();
  private styledAs: unknown = null;

  private town: City;

  constructor(town: City, d: Drawn) {
    this.town = town;
    const kinds = town.kinds;
    for (const mesh of d.ground) this.group.add(groundMesh(mesh, d.corner));

    // Far, everything is a box or a ball.
    this.far = new Batch(
      town.farBase,
      [town.boxG, town.ballG],
      d.buildings.length + d.trees.length + 16,
    );
    this.group.add(this.far.mesh);

    const near = town.near;
    const add = (x: number, z: number, v: Variant, real: Matrix, far: Matrix, shape: Shape) => {
      const farId = this.far.add(shape, far);
      this.farTop[farId] = v.top;
      this.tileOf(x, z).items.push({
        farId,
        place: () =>
          v.parts.map((p): [Batch, number] => {
            const batch = near.get(p.material)!;
            return [batch, batch.add(p.geometry, real)];
          }),
      });
    };
    const scaled = (base: Matrix, x: number, y: number, z: number) =>
      base.clone().multiply(new THREE.Matrix4().makeScale(x, y, z));

    for (const { kind, variant, x, z, ux, uz, width, depth } of d.buildings) {
      const v = kinds.get(kind)![variant]!;
      // The street side of every asset is its local +x.
      const base = new THREE.Matrix4()
        .makeBasis(
          new THREE.Vector3(ux, 0, uz),
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(-uz, 0, ux),
        )
        .setPosition(x, 0, z);
      const sx = depth / v.size.x;
      const sz = width / v.size.z;
      const s = Math.min(sx, sz);
      const real = scaled(base, Math.min(sx, s * 1.3), s, Math.min(sz, s * 1.3));
      const box = scaled(base, depth * 0.92, Math.max(1, v.size.y * s), width * 0.92);
      add(x, z, v, real, box, town.boxG);
    }
    for (const { kind, variant, x, z, r, turn } of d.trees) {
      const v = kinds.get(kind)![variant]!;
      const s = r / (Math.max(v.size.x, v.size.z) / 2);
      const real = scaled(new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z), s, s, s);
      const crown = new THREE.Matrix4().makeTranslation(x, v.size.y * s - r * 0.9, z);
      add(x, z, v, real, scaled(crown, r, r * 0.9, r), town.ballG);
    }
  }

  private tileOf(x: number, z: number): Tile {
    const a = Math.floor(x / TILE);
    const b = Math.floor(z / TILE);
    const key = `${a},${b}`;
    let t = this.tiles.get(key);
    if (!t) {
      const box = new THREE.Box3(
        new THREE.Vector3(a * TILE - 20, 0, b * TILE - 20),
        new THREE.Vector3((a + 1) * TILE + 20, 45, (b + 1) * TILE + 20),
      );
      this.tiles.set(key, (t = { box, items: [], loaded: null, seen: 0 }));
    }
    return t;
  }

  // A look restyles each batch's material; the far boxes copy the colours it
  // chose, and the far material itself stays white so it does not tint twice.
  private recolour() {
    const colour = new THREE.Color();
    const material = this.far.mesh.material as THREE.MeshStandardMaterial;
    material.color.set(0xffffff);
    for (let id = 0; id < this.farTop.length; id++) {
      const batch = this.town.near.get(this.farTop[id]!);
      const styled = (batch?.mesh.material ?? this.farTop[id]) as THREE.MeshStandardMaterial;
      this.far.mesh.setColorAt(id, colour.copy(styled.color));
    }
  }

  update(frustum: THREE.Frustum, close: boolean, frameNo: number, budget: number) {
    if (this.far.mesh.userData.look !== this.styledAs) {
      this.styledAs = this.far.mesh.userData.look;
      this.recolour();
    }
    // Zoomed out, every object is in view: skip the per-object test.
    this.far.mesh.perObjectFrustumCulled = close;
    for (const t of this.tiles.values()) {
      const want = close && frustum.intersectsBox(t.box);
      if (want) t.seen = frameNo;
      if (want && !t.loaded && performance.now() < budget) {
        t.loaded = t.items.flatMap((it) => {
          this.far.mesh.setVisibleAt(it.farId, false);
          return it.place();
        });
      } else if (t.loaded && frameNo - t.seen > 30) {
        // Out of view for half a second: drop the real assets, show the boxes.
        this.unload(t);
      }
    }
  }

  private unload(t: Tile) {
    for (const [b, id] of t.loaded!) b.mesh.deleteInstance(id);
    for (const it of t.items) this.far.mesh.setVisibleAt(it.farId, true);
    t.loaded = null;
  }

  dispose() {
    for (const t of this.tiles.values()) if (t.loaded) this.unload(t);
    this.group.removeFromParent();
    this.group.traverse((node) => {
      if (node instanceof THREE.BatchedMesh) node.dispose();
      else if (node instanceof THREE.Mesh) node.geometry.dispose();
    });
  }
}

let shared: Map<string, Variant[]> | null = null;

/** Every piece of the world on screen, and the batches their near assets share. */
export class City {
  readonly group = new THREE.Group();
  readonly kinds: Map<string, Variant[]>;
  readonly near = new Map<THREE.Material, Batch>();
  readonly boxG = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed();
  readonly ballG = new THREE.IcosahedronGeometry(1, 0);
  /** White, so each far instance shows the colour of the material it stands for. */
  readonly farBase = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
  private pieces = new Map<string, Piece>();
  private frustum = new THREE.Frustum();
  private pv = new THREE.Matrix4();
  private frameNo = 0;

  constructor() {
    this.kinds = shared ??= library();
    this.farBase.name = "far";
    const byMaterial = new Map<THREE.Material, Set<THREE.BufferGeometry>>();
    for (const variants of this.kinds.values())
      for (const v of variants)
        for (const p of v.parts) {
          if (!byMaterial.has(p.material)) byMaterial.set(p.material, new Set());
          byMaterial.get(p.material)!.add(p.geometry);
        }
    for (const [m, gs] of byMaterial) {
      const batch = new Batch(m, [...gs], 256);
      this.near.set(m, batch);
      this.group.add(batch.mesh);
    }
  }

  has(key: string): boolean {
    return this.pieces.has(key);
  }

  keys(): string[] {
    return [...this.pieces.keys()];
  }

  add(key: string, d: Drawn): void {
    const piece = new Piece(this, d);
    this.pieces.set(key, piece);
    this.group.add(piece.group);
  }

  remove(key: string): void {
    this.pieces.get(key)?.dispose();
    this.pieces.delete(key);
  }

  /** Swaps boxes for real assets in the tiles in view, a few milliseconds' worth a frame. */
  update(camera: THREE.Camera, close: boolean): void {
    this.frameNo++;
    camera.updateMatrixWorld();
    this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pv);
    const budget = performance.now() + 6;
    for (const piece of this.pieces.values())
      piece.update(this.frustum, close, this.frameNo, budget);
  }
}
