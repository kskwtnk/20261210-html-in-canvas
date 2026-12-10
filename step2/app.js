const canvas = document.querySelector('#canvas');
const status = document.querySelector('#status');

async function start() {
  if (!navigator.gpu) throw new Error('WebGPU に対応していません');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('WebGPU を利用できません');
  const device = await adapter.requestDevice();
  const context = canvas.getContext('webgpu');
  if (!context) throw new Error('WebGPU を利用できません');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });
  const response = await fetch('./shader.wgsl');
  if (!response.ok) throw new Error('シェーダーを読み込めません');
  const shader = device.createShaderModule({ code: await response.text() });
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: shader, entryPoint: 'vertex' },
    fragment: { module: shader, entryPoint: 'fragment', targets: [{ format }] },
    primitive: { topology: 'triangle-list' },
  });
  function draw() {
    const scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({ colorAttachments: [{
      view: context.getCurrentTexture().createView(),
      loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1],
    }] });
    pass.setPipeline(pipeline);
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }
  new ResizeObserver(draw).observe(canvas);
}

start().catch(error => { console.error(error); status.hidden = false; status.textContent = error.message; });
