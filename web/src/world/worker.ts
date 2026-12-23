// Makes cells off the main thread, so the town ahead of the car is ready
// before the car reaches it without the drive stalling while it is made.

// The model loads after this file has run, and a message that comes before a
// handler is set is lost. So the handler is set first and waits for the model.
const ready = import("./drawn.ts");

self.onmessage = async (event: MessageEvent<{ seed: number; i: number; j: number }>) => {
  const { drawn } = await ready;
  const { seed, i, j } = event.data;
  const cell = drawn(seed, i, j);
  self.postMessage({ i, j, drawn: cell }, { transfer: cell.ground.map((g) => g.at.buffer) });
};
