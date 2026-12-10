@group(0) @binding(0) var image: texture_2d<f32>;
    @group(0) @binding(1) var imageSampler: sampler;
    struct Params { blur: f32, edge: f32, scale: f32, easing: f32 };
    @group(0) @binding(2) var<uniform> params: Params;
    struct VertexOutput { @builtin(position) position: vec4f, @location(0) uv: vec2f };
    @vertex fn vertex(@builtin(vertex_index) i: u32) -> VertexOutput {
      var positions = array<vec2f, 3>(vec2f(-1., -1.), vec2f(3., -1.), vec2f(-1., 3.));
      let p = positions[i];
      var out: VertexOutput;
      out.position = vec4f(p, 0., 1.);
      out.uv = vec2f((p.x + 1.) * .5, (1. - p.y) * .5);
      return out;
    }
    // Two one-dimensional passes give a dense Gaussian blur without a sparse grid.
    fn blur(uv: vec2f, direction: vec2f) -> vec4f {
      let distance = min(uv.y, 1. - uv.y);
      // t moves from 0 at the clear region to 1 at the edge.
      let t = clamp(1. - distance / params.edge, 0., 1.);
      var amount = t;
      if (params.easing == 1.) { amount = t * t * (3. - 2. * t); }
      if (params.easing == 2.) { amount = t * t; }
      if (params.easing == 3.) { amount = 1. - (1. - t) * (1. - t); }
      let radius = params.blur * params.scale * amount;
      if (radius < 0.5) { return textureSampleLevel(image, imageSampler, uv, 0.); }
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
