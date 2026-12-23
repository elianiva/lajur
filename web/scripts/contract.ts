// Checks that src/model/wasm.ts declares the functions the compiled model
// exports, no more and no fewer. A function renamed or dropped in Blood
// otherwise reaches the page as `undefined` at run time, because the types only
// say what the model should export.
import { readFileSync } from "node:fs";
import { buildLogic, WASM } from "./blood.ts";

const built = buildLogic();
if (!built.ok) {
  console.error(built.output);
  process.exit(1);
}

/** What every module Blood compiles exports, which the page has no use for. */
const RUNTIME = new Set(["__wasm_call_ctors", "__blood_last_trap_ptr"]);

const source = readFileSync("src/model/wasm.ts", "utf8");
const block = /^interface Exports \{\n([\s\S]*?)^\}/m.exec(source)?.[1] ?? "";
const declared = new Set([...block.matchAll(/^ {2}(\w+)[(:]/gm)].map((match) => match[1]!));
const exported = new Set(
  WebAssembly.Module.exports(new WebAssembly.Module(readFileSync(WASM))).map((e) => e.name),
);
const stale = [...declared].filter((name) => !exported.has(name));
const unused = [...exported].filter((name) => !declared.has(name) && !RUNTIME.has(name));
if (stale.length > 0) console.error(`wasm.ts declares what the model lacks: ${stale.join(", ")}`);
if (unused.length > 0) console.error(`wasm.ts leaves out: ${unused.join(", ")}`);
if (stale.length > 0 || unused.length > 0 || declared.size === 0) process.exit(1);
console.log(`${declared.size} exports match their types`);
