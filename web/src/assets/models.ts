import * as THREE from "three";
import { meshOf } from "../model/mesh.ts";
import { model, words, type Words } from "../model/wasm.ts";
import { BODIES, type Body } from "../model/shift.ts";
import { meshFrom } from "./kit.ts";

/**
 * Every model the pages stand up: homes, landmarks, trees, street furniture,
 * vehicles and people. `blood/draw/model/` builds them; this file asks for one
 * and hangs its meshes in a group.
 */

export interface Shelf {
  title: string;
  models: string[];
}

const kinds = new Map<string, number>();

/** The catalogue's rows, in the order the lab shows them. */
export const shelves: Shelf[] = words((...out) => model.draw_shelves(...out)).list((w) => ({
  title: w.text(),
  models: w.list(() => {
    const name = w.text();
    kinds.set(name, w.u());
    return name;
  }),
}));

export interface Built {
  group: THREE.Group;
  wheels: THREE.Mesh[];
}

function read(w: Words): Built {
  const group = new THREE.Group();
  for (const mesh of w.list(() => meshOf(w))) group.add(meshFrom(mesh));
  const wheels = w.list(() => {
    const wheel = meshFrom(meshOf(w));
    wheel.name = "wheel";
    wheel.position.set(w.f(), w.f(), w.f());
    wheel.rotation.y = w.f();
    group.add(wheel);
    return wheel;
  });
  return { group, wheels };
}

/** One of the catalogue. `seed` in [0, 1) picks the variant; without a plot it takes its own size. */
export function build(name: string, seed: number, width = 0, depth = 0): THREE.Group {
  const kind = kinds.get(name);
  if (kind === undefined) throw new Error(`The catalogue has no ${name}`);
  return read(words((...out) => model.draw_model(kind, seed, width, depth, ...out))).group;
}

const cars = new Map<string, THREE.Group>();

/** A copy of a car that shares its shapes with every other of its kind, since cars come and go. */
function car(key: string, make: () => Words): Built {
  let first = cars.get(key);
  if (!first) cars.set(key, (first = read(make()).group));
  const group = first.clone();
  return { group, wheels: group.children.filter((m) => m.name === "wheel") as THREE.Mesh[] };
}

/** A traffic car, `colour` its colour's number. */
export const trafficCar = (body: Body, colour: number): Built =>
  car(`${body}:${colour}`, () =>
    words((...out) => model.draw_car(BODIES.indexOf(body), colour, ...out)),
  );

export const playerCar = (): Built =>
  car("player", () => words((...out) => model.draw_player(...out)));

/** A red-and-white flag on a pole. */
export const flag = (height: number): THREE.Group =>
  read(words((...out) => model.draw_flag(height, ...out))).group;

/** Red and white pennants on a string from one point to another. */
export const pennants = (a: THREE.Vector3, b: THREE.Vector3): THREE.Group =>
  read(words((...out) => model.draw_pennants(a.x, a.y, a.z, b.x, b.y, b.z, ...out))).group;
