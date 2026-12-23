import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { paintOf, type MeshData, type Paint } from "../model/mesh.ts";
import { model, words } from "../model/wasm.ts";

/**
 * The model's paints and meshes as three.js draws them, and the few shapes the
 * pages still build themselves.
 *
 * Every material carries a role in its `name` ("glass", "glow", "lamp", ...)
 * so a look (`src/render/look.ts`) can restyle the whole set: toon bands,
 * ink, lit windows at night.
 */

// --- materials ----------------------------------------------------------------

const css = (colour: number) => `#${colour.toString(16).padStart(6, "0")}`;

/** The picture of a painted board. It maps onto every face of a box. */
export function board({ text, ground, ink }: Pick<Paint, "text" | "ground" | "ink">) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext("2d")!;
  context.fillStyle = css(ground);
  context.fillRect(0, 0, 256, 64);
  context.fillStyle = css(ink);
  context.font = `900 ${text.length > 9 ? 30 : 40}px "Arial Black", Impact, system-ui, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, 128, 35, 240);
  return canvas;
}

function picture(paint: Paint): THREE.Texture {
  const texture = new THREE.CanvasTexture(board(paint));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const materials = new Map<string, THREE.MeshStandardMaterial>();

/** The one material of a paint. */
export function materialOf(paint: Paint): THREE.MeshStandardMaterial {
  const key = Object.values(paint).join("|");
  let material = materials.get(key);
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      color: paint.colour,
      roughness: paint.roughness,
      metalness: paint.metalness,
      emissive: paint.emissive,
      flatShading: paint.faceted,
      side: paint.bothSides ? THREE.DoubleSide : THREE.FrontSide,
      map: paint.text ? picture(paint) : null,
    });
    material.name = paint.role;
    materials.set(key, material);
  }
  return material;
}

/** What the pages paint their own shapes with, in the order the model sends them. */
const NAMES = [
  "asphalt",
  "concrete",
  "dirt",
  "field",
  "grass",
  "ground",
  "kerb",
  "metal",
  "paint",
  "paving",
  "plinth",
  "roof",
  "walk",
  "water",
  "white",
  "wire",
  "yellow",
] as const;

const palette = words((...out) => model.draw_palette(...out));
const paints = () => palette.list((w) => materialOf(paintOf(w)));
const own = paints();
export const mats = Object.fromEntries(NAMES.map((name, k) => [name, own[k]!])) as Record<
  (typeof NAMES)[number],
  THREE.MeshStandardMaterial
>;
export const walls = paints();
export const tarps = paints();
export const roofs: THREE.Material[] = paints();

/** One of the model's meshes. */
export function meshFrom({ paint, at, normals, spots }: MeshData): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(at, 3));
  let facing = normals;
  if (facing.length === 0) {
    facing = new Float32Array(at.length);
    for (let k = 1; k < facing.length; k += 3) facing[k] = 1;
  }
  geometry.setAttribute("normal", new THREE.BufferAttribute(facing, 3));
  if (spots.length > 0) geometry.setAttribute("uv", new THREE.BufferAttribute(spots, 2));
  const mesh = new THREE.Mesh(geometry, materialOf(paint));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// --- geometry -----------------------------------------------------------------

const geometries = new Map<string, THREE.BufferGeometry>();

function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const found = geometries.get(key);
  if (found) return found;
  const geometry = make();
  geometries.set(key, geometry);
  return geometry;
}

export function box(width: number, height: number, depth: number): THREE.BufferGeometry {
  return cached(`b${width}:${height}:${depth}`, () => new THREE.BoxGeometry(width, height, depth));
}

export function piece(
  parent: THREE.Object3D,
  size: [number, number, number],
  material: THREE.Material,
  at: [number, number, number],
): THREE.Mesh {
  const mesh = new THREE.Mesh(box(...size), material);
  mesh.position.set(...at);
  parent.add(mesh);
  return mesh;
}

/** A thin box from `from` to `to`: wires, rails, bunting strings. */
export function span(
  parent: THREE.Object3D,
  from: THREE.Vector3,
  to: THREE.Vector3,
  thickness: number,
  material: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(thickness, thickness, from.distanceTo(to)),
    material,
  );
  mesh.position.copy(from).lerp(to, 0.5);
  mesh.lookAt(to);
  parent.add(mesh);
  return mesh;
}

// --- baking -------------------------------------------------------------------

/**
 * Merges a group's meshes into one mesh per material. A busy street is a
 * thousand little boxes; without this the draw calls, not the geometry, are
 * what the frame time goes to.
 */
export function bake(group: THREE.Object3D, shadows = true): THREE.Group {
  group.updateMatrixWorld(true);
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();

  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const material = node.material as THREE.Material & { map?: THREE.Texture | null };
    const geometry = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone();
    geometry.applyMatrix4(node.matrixWorld);
    // Merging demands one attribute set per bucket: position and normal, and
    // uv only where a texture reads it.
    for (const name of Object.keys(geometry.attributes)) {
      if (name === "position" || name === "normal") continue;
      if (name === "uv" && material.map) continue;
      geometry.deleteAttribute(name);
    }
    if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
    const bucket = buckets.get(material) ?? [];
    bucket.push(geometry);
    buckets.set(material, bucket);
  });

  const baked = new THREE.Group();
  for (const [material, list] of buckets) {
    const merged = mergeGeometries(list, false);
    for (const geometry of list) geometry.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    baked.add(mesh);
  }
  return baked;
}
