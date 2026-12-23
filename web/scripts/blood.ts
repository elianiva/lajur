// Finds the Blood toolchain the same way for `vp dev`, `vp build` and the
// `logic` / `laws` scripts, and reports clearly when it is missing.
import { execFileSync } from "node:child_process";
import { readFileSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** The model's package. */
export const BLOOD_DIR = fileURLToPath(new URL("../../blood", import.meta.url));

/** The module the page loads. */
export const WASM = fileURLToPath(new URL("../src/model/lajur.wasm", import.meta.url));

function findBlood(): string {
  for (const candidate of [process.env.BLOOD, join(homedir(), ".blood/bin/blood"), "blood"]) {
    if (!candidate) continue;
    try {
      execFileSync(candidate, ["--version"], { stdio: "ignore" });
      return candidate;
    } catch {
      // try the next one
    }
  }
  throw new Error(
    "Blood is not installed. The game logic is a Blood program: run .agents/setup, install the\n" +
      "toolchain from https://blood-lang.org, or point BLOOD at the binary.",
  );
}

export interface Built {
  ok: boolean;
  output: string;
}

// Blood 0.0.19 writes an invalid wasm32 module for a plain `--dev` build.
const FLAGS = { dev: ["--dev", "--opt", "1"], release: ["--release"] };

/**
 * Compiles the model to the WebAssembly the page loads. `dev` rebuilds after an
 * edit in under a second, `release` in a few. A failed build leaves the
 * previous module in place and answers the compiler's own message, so the dev
 * server keeps serving instead of dying on a half-written law.
 */
export function buildLogic(mode: "dev" | "release" = "release"): Built {
  const next = `${WASM}.next`;
  const target = ["--target", "wasm32-unknown-unknown", "--emit", "cdylib", "-o", next];
  try {
    execFileSync(findBlood(), ["build", "page", ...FLAGS[mode], ...target], {
      cwd: BLOOD_DIR,
      stdio: "pipe",
      encoding: "utf8",
    });
    if (!WebAssembly.validate(readFileSync(next))) {
      return { ok: false, output: `Blood wrote an invalid WebAssembly module: ${next}` };
    }
    renameSync(next, WASM);
    return { ok: true, output: "" };
  } catch (error) {
    const failed = error as { stdout?: string; stderr?: string; message: string };
    return { ok: false, output: `${failed.stdout ?? ""}${failed.stderr ?? ""}` || failed.message };
  }
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? "")).href) {
  const args = process.argv.slice(2);
  if (args.length > 0) {
    execFileSync(findBlood(), args, { cwd: BLOOD_DIR, stdio: "inherit" });
  } else {
    const built = buildLogic();
    if (!built.ok) {
      console.error(built.output);
      process.exitCode = 1;
    }
  }
}
