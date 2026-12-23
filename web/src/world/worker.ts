// Makes cells off the main thread, so the town ahead of the car is ready
// before the car reaches it without the drive stalling while it is made.

// The model loads after this file has run, and a message that comes before a
// handler is set is lost. So the handler is set first and waits for the model.
const ready = import("./world.ts");

self.onmessage = async (event: MessageEvent<{ seed: number; i: number; j: number }>) => {
  const { drawn, world } = await ready;
  const { seed, i, j } = event.data;
  self.postMessage({ i, j, drawn: drawn(world(seed, i, j, 1, 1)) });
};
