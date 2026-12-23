// The graphics card, as the model uses it. `blood/render/` decides everything
// that is drawn; this file carries its words to WebGPU and issues its draws.
import code from "../../../blood/render/scene.wgsl?raw";
import type { Words } from "../model/wasm.ts";

type Bytes = Uint32Array<ArrayBuffer>;

const SHADOW = 2048;
const CORNER: GPUVertexBufferLayout = {
  arrayStride: 28,
  attributes: [
    { shaderLocation: 0, offset: 0, format: "float32x3" },
    { shaderLocation: 1, offset: 12, format: "snorm16x4" },
    { shaderLocation: 2, offset: 20, format: "unorm16x2" },
    { shaderLocation: 3, offset: 24, format: "uint32" },
  ],
};
const { VERTEX, STORAGE, UNIFORM, COPY_DST } = GPUBufferUsage;
const { RENDER_ATTACHMENT, TEXTURE_BINDING, COPY_DST: PAINTED } = GPUTextureUsage;

/** A board's picture is 256 by 64, and halves this many times. */
const HALVES = 9;

/** A buffer that grows to what is written to it. */
class Store {
  buffer: GPUBuffer;
  private device: GPUDevice;
  private usage: number;

  constructor(device: GPUDevice, usage: number, size: number) {
    this.device = device;
    this.usage = usage | COPY_DST;
    this.buffer = device.createBuffer({ usage: this.usage, size });
  }

  /** Whether the buffer is a new one, which bindings to the old must follow. */
  write(data: Bytes): boolean {
    const grown = data.byteLength > this.buffer.size;
    if (grown) {
      this.buffer.destroy();
      this.buffer = this.device.createBuffer({ usage: this.usage, size: data.byteLength * 2 });
    }
    this.device.queue.writeBuffer(this.buffer, 0, data);
    return grown;
  }
}

interface Targets {
  soft: GPUTextureView;
  colour: GPUTextureView;
  depth: GPUTextureView;
  surface: GPUTextureView;
  surfaceDepth: GPUTextureView;
  finish: GPUBindGroup;
}

export class Card {
  private device: GPUDevice;
  private canvas: HTMLCanvasElement;
  private context: GPUCanvasContext;
  private pipelines: Record<"cast" | "stand" | "outline" | "finish", GPURenderPipeline>;
  private layouts: {
    frame: GPUBindGroupLayout;
    scene: GPUBindGroupLayout;
    page: GPUBindGroupLayout;
  };
  private uniforms: Store;
  private paints: Store;
  private things: Store;
  private blocks = new Map<number, Store>();
  private shadow: GPUTextureView;
  private frame: GPUBindGroup | null = null;
  private scene: GPUBindGroup;
  private targets: Targets | null = null;
  private size = "";

  /** Null where the browser or the machine has no WebGPU. */
  static async open(canvas: HTMLCanvasElement): Promise<Card | null> {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
    const context = canvas.getContext("webgpu");
    return adapter && context ? new Card(await adapter.requestDevice(), canvas, context) : null;
  }

  private constructor(device: GPUDevice, canvas: HTMLCanvasElement, context: GPUCanvasContext) {
    this.device = device;
    this.canvas = canvas;
    this.context = context;
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format });

    const both = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const pixel = GPUShaderStage.FRAGMENT;
    const frame = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: both, buffer: { type: "uniform" } },
        { binding: 1, visibility: pixel, buffer: { type: "read-only-storage" } },
        { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
      ],
    });
    const scene = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: pixel, texture: { sampleType: "depth" } },
        { binding: 1, visibility: pixel, sampler: { type: "comparison" } },
        { binding: 2, visibility: pixel, texture: { viewDimension: "2d-array" } },
        { binding: 3, visibility: pixel, sampler: {} },
      ],
    });
    const page = device.createBindGroupLayout({
      entries: [0, 1].map((binding) => ({
        binding,
        visibility: pixel,
        texture: { sampleType: "unfilterable-float" as const },
      })),
    });
    this.layouts = { frame, scene, page };

    const module = device.createShaderModule({ code });
    const pipeline = (
      groups: GPUBindGroupLayout[],
      vertex: string,
      fragment: [string, GPUTextureFormat] | null,
      rest: Partial<GPURenderPipelineDescriptor>,
    ) =>
      device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: groups }),
        vertex: { module, entryPoint: vertex, buffers: vertex === "page" ? [] : [CORNER] },
        ...(fragment && {
          fragment: { module, entryPoint: fragment[0], targets: [{ format: fragment[1] }] },
        }),
        ...rest,
      });
    const depth = (format: GPUTextureFormat): GPUDepthStencilState => ({
      format,
      depthWriteEnabled: true,
      depthCompare: "less-equal",
    });
    this.pipelines = {
      // The sun sees far sides, so a near side never shades itself.
      cast: pipeline([frame], "from_sun", null, {
        primitive: { cullMode: "front" },
        depthStencil: depth("depth32float"),
      }),
      stand: pipeline([frame, scene], "stand", ["shade", "rgba16float"], {
        primitive: { cullMode: "back" },
        depthStencil: depth("depth24plus"),
        multisample: { count: 4 },
      }),
      outline: pipeline([frame], "stand", ["outline_source", "rgba32float"], {
        primitive: { cullMode: "back" },
        depthStencil: depth("depth24plus"),
      }),
      finish: pipeline([frame, page], "page", ["finish", format], {}),
    };

    this.uniforms = new Store(device, UNIFORM, 512);
    this.paints = new Store(device, STORAGE, 1 << 12);
    this.things = new Store(device, STORAGE, 1 << 16);
    this.shadow = this.texture(SHADOW, SHADOW, "depth32float");
    this.scene = this.pictures([]);
  }

  private texture(width: number, height: number, format: GPUTextureFormat, sampleCount = 1) {
    const usage = RENDER_ATTACHMENT | TEXTURE_BINDING;
    return this.device
      .createTexture({ size: [width, height], format, usage, sampleCount })
      .createView();
  }

  private pictures(pictures: HTMLCanvasElement[]): GPUBindGroup {
    const { device } = this;
    const texture = device.createTexture({
      size: [256, 64, Math.max(1, pictures.length)],
      mipLevelCount: HALVES,
      format: "rgba8unorm-srgb",
      usage: TEXTURE_BINDING | PAINTED | RENDER_ATTACHMENT,
    });
    // Smaller copies, so a board far off does not shimmer.
    for (const [k, picture] of pictures.entries())
      for (let source = picture, mipLevel = 0; mipLevel < HALVES; mipLevel++) {
        const size = [source.width, source.height];
        device.queue.copyExternalImageToTexture(
          { source },
          { texture, mipLevel, origin: [0, 0, k] },
          size,
        );
        const half = document.createElement("canvas");
        half.width = Math.max(1, source.width >> 1);
        half.height = Math.max(1, source.height >> 1);
        half.getContext("2d")!.drawImage(source, 0, 0, half.width, half.height);
        source = half;
      }
    return device.createBindGroup({
      layout: this.layouts.scene,
      entries: [
        { binding: 0, resource: this.shadow },
        {
          binding: 1,
          resource: device.createSampler({
            compare: "less-equal",
            magFilter: "linear",
            minFilter: "linear",
          }),
        },
        { binding: 2, resource: texture.createView({ dimension: "2d-array" }) },
        {
          binding: 3,
          resource: device.createSampler({
            magFilter: "linear",
            minFilter: "linear",
            mipmapFilter: "linear",
            maxAnisotropy: 4,
          }),
        },
      ],
    });
  }

  /** The pictures of the boards, 256 by 64, in the order of their numbers. */
  boards(pictures: HTMLCanvasElement[]): void {
    this.scene = this.pictures(pictures);
  }

  paint(rows: Bytes): void {
    if (this.paints.write(rows)) this.frame = null;
  }

  /** The corners a block holds. */
  hold(block: number, corners: Bytes): void {
    this.drop(block);
    const store = new Store(this.device, VERTEX, Math.max(28, corners.byteLength));
    store.write(corners);
    this.blocks.set(block, store);
  }

  drop(block: number): void {
    this.blocks.get(block)?.buffer.destroy();
    this.blocks.delete(block);
  }

  private resized(pixel: number): Targets {
    const width = Math.max(1, Math.floor(this.canvas.width / pixel));
    const height = Math.max(1, Math.floor(this.canvas.height / pixel));
    const size = `${width}:${height}`;
    if (this.targets && size === this.size) return this.targets;
    this.size = size;
    const colour = this.texture(width, height, "rgba16float");
    const surface = this.texture(width, height, "rgba32float");
    return (this.targets = {
      soft: this.texture(width, height, "rgba16float", 4),
      colour,
      depth: this.texture(width, height, "depth24plus", 4),
      surface,
      surfaceDepth: this.texture(width, height, "depth24plus"),
      finish: this.device.createBindGroup({
        layout: this.layouts.page,
        entries: [colour, surface].map((resource, binding) => ({ binding, resource })),
      }),
    });
  }

  /** One of the model's frames. */
  draw(w: Words): void {
    const { device } = this;
    const numbers = w.block();
    const things = w.block();
    const pixel = w.u();
    const inked = w.bool();
    const list = () =>
      w.list(() => ({ block: w.u(), first: w.u(), count: w.u(), from: w.u(), things: w.u() }));
    const seen = list();
    const lit = list();

    device.queue.writeBuffer(this.uniforms.buffer, 0, numbers);
    if (this.things.write(things)) this.frame = null;
    this.frame ??= device.createBindGroup({
      layout: this.layouts.frame,
      entries: [this.uniforms, this.paints, this.things].map(({ buffer }, binding) => ({
        binding,
        resource: { buffer },
      })),
    });
    const targets = this.resized(pixel);
    const encoder = device.createCommandEncoder();
    const depthStencilAttachment = (view: GPUTextureView, depthStoreOp: GPUStoreOp) => ({
      view,
      depthClearValue: 1,
      depthLoadOp: "clear" as const,
      depthStoreOp,
    });
    const run = (
      draws: typeof seen,
      pipeline: GPURenderPipeline,
      descriptor: GPURenderPassDescriptor,
      scene?: GPUBindGroup,
    ) => {
      const pass = encoder.beginRenderPass(descriptor);
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, this.frame);
      if (scene) pass.setBindGroup(1, scene);
      let block = -1;
      for (const d of draws) {
        if (d.block !== block) pass.setVertexBuffer(0, this.blocks.get(d.block)!.buffer);
        block = d.block;
        pass.draw(d.count, d.things, d.first, d.from);
      }
      pass.end();
    };

    run(lit, this.pipelines.cast, {
      colorAttachments: [],
      depthStencilAttachment: depthStencilAttachment(this.shadow, "store"),
    });
    // The sky, which the shaders keep at the 17th row of `Frame`.
    const [r, g, b] = new Float32Array(numbers.buffer, numbers.byteOffset + 64 * 4, 3);
    run(
      seen,
      this.pipelines.stand,
      {
        colorAttachments: [
          {
            view: targets.soft,
            resolveTarget: targets.colour,
            clearValue: [r!, g!, b!, 1],
            loadOp: "clear",
            storeOp: "discard",
          },
        ],
        depthStencilAttachment: depthStencilAttachment(targets.depth, "discard"),
      },
      this.scene,
    );
    if (inked)
      run(seen, this.pipelines.outline, {
        colorAttachments: [
          {
            view: targets.surface,
            clearValue: [0.5, 1, 0.5, 1],
            loadOp: "clear",
            storeOp: "store",
          },
        ],
        depthStencilAttachment: depthStencilAttachment(targets.surfaceDepth, "discard"),
      });

    const last = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: this.context.getCurrentTexture().createView(),
          loadOp: "clear",
          storeOp: "store",
        },
      ],
    });
    last.setPipeline(this.pipelines.finish);
    last.setBindGroup(0, this.frame);
    last.setBindGroup(1, targets.finish);
    last.draw(3);
    last.end();
    device.queue.submit([encoder.finish()]);
  }
}
