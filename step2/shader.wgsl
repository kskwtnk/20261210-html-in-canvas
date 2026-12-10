// 画面全体を覆う三角形を作ります。
@vertex fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let points = array<vec2f, 3>(vec2f(-1., -1.), vec2f(3., -1.), vec2f(-1., 3.));
  return vec4f(points[index], 0., 1.);
}

// 三角形の各画素を同じ色で塗ります。
@fragment fn fragment() -> @location(0) vec4f {
  return vec4f(0.3, 0.6, 0.8, 1.);
}
