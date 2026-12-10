struct VertexOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

@vertex fn vertex(@builtin(vertex_index) index: u32) -> VertexOutput {
  let points = array<vec2f, 3>(vec2f(-1., -1.), vec2f(3., -1.), vec2f(-1., 3.));
  let p = points[index];
  var out: VertexOutput;
  out.position = vec4f(p, 0., 1.);
  out.uv = vec2f((p.x + 1.) * 0.5, (1. - p.y) * 0.5);
  return out;
}

@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var imageSampler: sampler;

struct Params { scale: f32 };
@group(0) @binding(2) var<uniform> params: Params;

// direction に沿って、隣り合う画素をガウス分布で平均します。
fn blur(uv: vec2f, direction: vec2f) -> vec4f {
  let radius = 32. * params.scale;
  let pixel = 1. / vec2f(textureDimensions(image));
  let sigma = max(radius / 3., 0.5);
  var color = vec4f(0.);
  var total = 0.;
  let extent = i32(ceil(radius));
  for (var i = -extent; i <= extent; i++) {
    let offset = f32(i);
    let weight = exp(-0.5 * offset * offset / (sigma * sigma));
    color += textureSampleLevel(image, imageSampler, uv + direction * offset * pixel, 0.) * weight;
    total += weight;
  }
  return color / total;
}

@fragment fn horizontal(in: VertexOutput) -> @location(0) vec4f {
  return blur(in.uv, vec2f(1., 0.));
}

@fragment fn vertical(in: VertexOutput) -> @location(0) vec4f {
  return blur(in.uv, vec2f(0., 1.));
}
