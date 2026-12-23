// Every model of the catalogue, drawn by `blood/render/` alone. The page the
// renderer is tried on until the game moves to it.
import { board } from "../assets/kit.ts";
import { shelves } from "../assets/models.ts";
import { model, words } from "../model/wasm.ts";
import { looks } from "../render/look.ts";
import { Card } from "./card.ts";

const ACROSS = 9;
const APART = 40;
const VIEW = 110;

const canvas = document.querySelector("canvas")!;
const nav = document.querySelector("nav")!;
const asked = new URLSearchParams(location.search).get("look");
const chosen = Math.max(
  0,
  looks.findIndex((look) => look.key === asked),
);
for (const [k, look] of looks.entries()) {
  const link = document.createElement("a");
  link.href = `?look=${look.key}`;
  link.textContent = look.name;
  if (k === chosen) link.setAttribute("aria-current", "true");
  nav.append(link);
}
const pace = nav.appendChild(document.createElement("output"));

const card = await Card.open(canvas);
if (card) {
  const stage = model.stage_open(chosen);
  const count = shelves.reduce((sum, shelf) => sum + shelf.models.length, 0);
  const deep = Math.ceil(count / ACROSS);
  for (let kind = 0; kind < count; kind++) {
    const x = ((kind % ACROSS) - (ACROSS - 1) / 2) * APART;
    const z = (Math.floor(kind / ACROSS) - (deep - 1) / 2) * APART;
    model.stage_model(stage, kind, 0.47, x, z, kind * 0.7);
  }
  card.hold(0, words((...out) => model.stage_corners(stage, ...out)).block(1));
  card.paint(words((...out) => model.stage_paints(stage, ...out)).block(12));
  card.boards(
    words((...out) => model.stage_boards(stage, ...out)).list((w) =>
      board({ text: w.text(), ground: w.u(), ink: w.u() }),
    ),
  );

  let since = performance.now();
  let frames = 0;
  const frame = (now: number) => {
    const ratio = Math.min(devicePixelRatio, 2);
    const [width, height] = [innerWidth * ratio, innerHeight * ratio].map(Math.floor);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width!;
      canvas.height = height!;
    }
    // Round the middle of the catalogue, the view turning with it.
    const turn = now / 9000;
    const x = Math.sin(turn) * 90;
    const z = Math.cos(turn) * 70;
    const [ex, ez] = [x + Math.sin(turn) * 156, z + Math.cos(turn) * 156];
    const aspect = canvas.width / canvas.height;
    card.draw(
      words((...out) =>
        model.stage_frame(stage, ex, 234, ez, x, 0, z, VIEW, aspect, ratio, VIEW, ...out),
      ),
    );
    frames++;
    if (now - since > 500) {
      pace.textContent = `${Math.round((frames * 1000) / (now - since))} fps`;
      since = now;
      frames = 0;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
} else pace.textContent = "No WebGPU";
