// The shaders. `frame.blood` writes `Frame`, `stage.blood` writes `Paint` and
// `Thing`, and `mesh.blood` writes the corners.

struct Frame {
  clip: mat4x4f,
  sun_clip: mat4x4f,
  eye: vec3f, range: f32,
  ahead: vec3f, near: f32,
  sun_way: vec3f, bands: f32,
  sun: vec3f, softness: f32,
  sky_light: vec3f, stain: f32,
  ground_light: vec3f, wrap: f32,
  shadow_ink: vec3f, rim_power: f32,
  rim: vec3f, view_height: f32,
  sky: vec3f, fog_near: f32,
  ink: vec3f, own_ink: f32,
  ink_width: f32, ink_strength: f32, silhouette: f32, crease: f32,
  saturation: f32, contrast: f32, warmth: f32, posterize: f32,
  vignette: f32, fog_far: f32,
}

struct Paint {
  colour: vec3f, roughness: f32,
  glow: vec3f, metalness: f32,
  board: u32,
}

struct Thing { x: vec4f, y: vec4f, z: vec4f, tint: vec4f }

const PI = 3.141592653589793;
const SHADOW_SIZE = 2048.0;
const SHADOW_BIAS = -0.0006;
const SHADOW_LIFT = 0.05;

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> paints: array<Paint>;
@group(0) @binding(2) var<storage, read> things: array<Thing>;

@group(1) @binding(0) var shadow_map: texture_depth_2d;
@group(1) @binding(1) var shadow_test: sampler_comparison;
@group(1) @binding(2) var boards: texture_2d_array<f32>;
@group(1) @binding(3) var smooth_tap: sampler;

struct Corner {
  @location(0) at: vec3f,
  @location(1) normal: vec4f,
  @location(2) spot: vec2f,
  @location(3) paint: u32,
}

struct Point {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) spot: vec2f,
  @location(3) @interpolate(flat) paint: u32,
  @location(4) @interpolate(flat) tint: vec4f,
  @location(5) sunned: vec3f,
}

fn placed(t: Thing, p: vec3f) -> vec3f {
  let q = vec4f(p, 1.0);
  return vec3f(dot(t.x, q), dot(t.y, q), dot(t.z, q));
}

// A normal turns with the cofactors of the place, which stay right when the
// thing is scaled more one way than another.
fn turned(t: Thing, n: vec3f) -> vec3f {
  let a = vec3f(t.x.x, t.y.x, t.z.x);
  let b = vec3f(t.x.y, t.y.y, t.z.y);
  let c = vec3f(t.x.z, t.y.z, t.z.z);
  return normalize(cross(b, c) * n.x + cross(c, a) * n.y + cross(a, b) * n.z);
}

@vertex
fn stand(v: Corner, @builtin(instance_index) k: u32) -> Point {
  let t = things[k];
  let world = placed(t, v.at);
  let normal = turned(t, v.normal.xyz);
  let lit = frame.sun_clip * vec4f(world + normal * SHADOW_LIFT, 1.0);
  return Point(
    frame.clip * vec4f(world, 1.0), world, normal, v.spot, v.paint, t.tint,
    vec3f(lit.x * 0.5 + 0.5, 0.5 - lit.y * 0.5, lit.z),
  );
}

@vertex
fn from_sun(v: Corner, @builtin(instance_index) k: u32) -> @builtin(position) vec4f {
  return frame.sun_clip * vec4f(placed(things[k], v.at), 1.0);
}

// Five soft taps on a disk, turned by a noise of the pixel.
fn sunlit(at: vec3f, pixel: vec2f) -> f32 {
  if (any(at.xy < vec2f(0.0)) || any(at.xy > vec2f(1.0)) || at.z > 1.0) { return 1.0; }
  let turn = fract(52.9829189 * fract(dot(pixel, vec2f(0.06711056, 0.00583715)))) * 2.0 * PI;
  var sum = 0.0;
  for (var k = 0; k < 5; k++) {
    let r = sqrt((f32(k) + 0.5) / 5.0) / SHADOW_SIZE;
    let a = f32(k) * 2.399963229728653 + turn;
    sum += textureSampleCompareLevel(
      shadow_map, shadow_test, at.xy + vec2f(cos(a), -sin(a)) * r, at.z + SHADOW_BIAS);
  }
  return sum * 0.2;
}

// The light a toon surface takes from the sun: steps, soft or hard, with the
// dark ones stained.
fn banded(facing: f32) -> vec3f {
  let wide = clamp((facing + frame.wrap) / (1.0 + frame.wrap), 0.0, 1.0);
  let lit = select(facing * 0.5 + 0.5, wide, frame.wrap > 0.0);
  let at = min(floor(lit * 256.0), 255.0) / 255.0 * frame.bands;
  let step = min(floor(at), frame.bands - 1.0);
  let within = min(at - step, 1.0);
  let rise = select(1.0, smoothstep(1.0 - frame.softness, 1.0, within), frame.softness > 0.0);
  let band = min(1.0, (step + rise) / frame.bands);
  return mix(vec3f(band), frame.shadow_ink * band, frame.stain * (1.0 - band));
}

// A rough surface's own shine, for the look without bands.
fn shine(n: vec3f, way: vec3f, view: vec3f, f0: vec3f, roughness: f32) -> vec3f {
  let a = roughness * roughness;
  let h = normalize(way + view);
  let nl = saturate(dot(n, way));
  let nv = saturate(dot(n, view));
  let nh = saturate(dot(n, h));
  let f = fresnel(f0, saturate(dot(view, h)));
  let a2 = a * a;
  let v = 0.5 / max(
    nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 1e-6);
  let d = nh * nh * (a2 - 1.0) + 1.0;
  return f * v * a2 / (PI * d * d);
}

fn fresnel(f0: vec3f, vh: f32) -> vec3f {
  let f = exp2((-5.55473 * vh - 6.98316) * vh);
  return f0 * (1.0 - f) + f;
}

@fragment
fn shade(p: Point) -> @location(0) vec4f {
  let paint = paints[p.paint];
  var colour = paint.colour * p.tint.rgb;
  // Sampled outside the branch, since a derivative needs every pixel.
  let picture = textureSample(boards, smooth_tap, vec2f(p.spot.x, 1.0 - p.spot.y), max(paint.board, 1u) - 1u);
  if (paint.board > 0u) { colour *= picture.rgb; }

  let n = normalize(p.normal);
  let view = -frame.ahead;
  let facing = dot(n, frame.sun_way);
  let sun = frame.sun * sunlit(p.sunned, vec2f(p.clip.x, p.clip.y));
  let around = mix(frame.ground_light, frame.sky_light, 0.5 * n.y + 0.5);

  var out: vec3f;
  if (frame.bands > 0.0) {
    out = (banded(facing) * sun + around) * colour / PI;
    let turned_away = 1.0 - saturate(dot(n, normalize(frame.eye - p.world)));
    out += frame.rim * pow(turned_away, frame.rim_power);
  } else {
    let f0 = mix(vec3f(0.04), colour, paint.metalness);
    let body = colour * (1.0 - paint.metalness);
    let rough = max(paint.roughness, 0.0525);
    let f = fresnel(f0, saturate(dot(view, normalize(frame.sun_way + view))));
    out = saturate(facing) * sun * (shine(n, frame.sun_way, view, f0, rough) + body * (1.0 - f) / PI);
    out += around * body / PI;
  }
  out += paint.glow;

  let fog = smoothstep(frame.fog_near, frame.fog_far, dot(p.world - frame.eye, frame.ahead));
  return vec4f(mix(out, frame.sky, fog), p.tint.a);
}

// The normal and the depth of what shows, for the outlines.
@fragment
fn outline_source(p: Point) -> @location(0) vec4f {
  let depth = dot(p.world - frame.eye, frame.ahead) - frame.near;
  return vec4f(normalize(p.normal) * 0.5 + 0.5, depth / frame.range);
}

// ---- The finished frame ----------------------------------------------------

@group(1) @binding(0) var drawn: texture_2d<f32>;
@group(1) @binding(1) var surface: texture_2d<f32>;

struct Page { @builtin(position) clip: vec4f, @location(0) uv: vec2f }

@vertex
fn page(@builtin(vertex_index) k: u32) -> Page {
  let uv = vec2f(f32((k << 1u) & 2u), f32(k & 2u));
  return Page(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0), uv);
}

fn to_srgb(c: vec3f) -> vec3f {
  let x = max(c, vec3f(0.0));
  return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308));
}

@fragment
fn finish(p: Page) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(drawn));
  let at = vec2i(min(floor(p.uv * size), size - 1.0));
  var colour = textureLoad(drawn, at, 0).rgb;

  if (frame.ink_strength > 0.0) {
    let here = textureLoad(surface, at, 0);
    let normal = here.xyz * 2.0 - 1.0;
    let depth = here.w * frame.range;
    // A neighbour farther than the ground's own slope is a silhouette; a turned
    // normal at the same depth is a crease.
    let slope = (frame.view_height / size.y * frame.ink_width * 2.2 + 0.12) * frame.silhouette;
    var edge = 0.0;
    for (var k = 0; k < 4; k++) {
      let way = select(vec2f(0.0, f32(k * 2 - 5)), vec2f(f32(k * 2 - 1), 0.0), k < 2);
      let next = clamp(vec2i(floor(vec2f(at) + 0.5 + way * frame.ink_width)), vec2i(0), vec2i(size) - 1);
      let there = textureLoad(surface, next, 0);
      let gap = there.w * frame.range - depth;
      edge = max(edge, smoothstep(slope, slope * 1.6, gap));
      let turn = 1.0 - dot(normal, there.xyz * 2.0 - 1.0);
      if (frame.crease > 0.0 && abs(gap) < slope * 3.0) {
        edge = max(edge, smoothstep(0.35, 0.6, turn) * frame.crease);
      }
    }
    let ink = mix(frame.ink, colour * vec3f(0.32, 0.3, 0.36), frame.own_ink);
    colour = mix(colour, ink, edge * frame.ink_strength);
  }

  var c = to_srgb(colour);
  c = mix(vec3f(dot(c, vec3f(0.299, 0.587, 0.114))), c, frame.saturation);
  c = (c - 0.5) * frame.contrast + 0.5;
  c *= vec3f(1.0 + frame.warmth * 0.06, 1.0 + frame.warmth * 0.01, 1.0 - frame.warmth * 0.07);
  if (frame.posterize > 0.0) { c = floor(c * frame.posterize + 0.5) / frame.posterize; }
  let centred = p.uv - 0.5;
  c *= 1.0 - frame.vignette * dot(centred, centred) * 1.6;
  return vec4f(clamp(c, vec3f(0.0), vec3f(1.0)), 1.0);
}
