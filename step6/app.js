const canvas = document.querySelector('#canvas');
const content = document.querySelector('#content');
const status = document.querySelector('#status');

function fallback(error) {
  console.error(error);
  document.body.classList.add('fallback');
  document.body.append(content);
  status.hidden = false;
  status.textContent = 'HTML-in-Canvas / WebGPU を利用できません。通常の HTML を表示しています。';
}

async function start() {
  if (!navigator.gpu || !canvas.requestPaint || !canvas.updateElementGeometry) throw new Error('HTML-in-Canvas / WebGPU unsupported');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('WebGPU adapter unavailable');
  const device = await adapter.requestDevice();
  if (!device.queue.drawElementImageToTexture) throw new Error('drawElementImageToTexture unsupported');
  const context = canvas.getContext('webgpu');
  if (!context) throw new Error('WebGPU context unavailable');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });
  const response = await fetch('./shader.wgsl');
  if (!response.ok) throw new Error('shader unavailable');
  const shader = device.createShaderModule({ code: await response.text() });
  const makePipeline = (entryPoint, targetFormat) => device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: shader, entryPoint: 'vertex' },
    fragment: { module: shader, entryPoint, targets: [{ format: targetFormat }] },
    primitive: { topology: 'triangle-list' },
  });
  const firstPipeline = makePipeline('horizontal', 'rgba8unorm');
  const secondPipeline = makePipeline('vertical', format);
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  const uniform = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let texture, intermediate, firstGroup, secondGroup, width = 0, height = 0;

  canvas.addEventListener('paint', () => {
    try {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const scale = Math.min(devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width * scale));
      const h = Math.max(1, Math.round(rect.height * scale));
      if (w !== width || h !== height) {
        width = w; height = h;
        canvas.width = w; canvas.height = h;
        texture?.destroy();
        intermediate?.destroy();
        // HTML の画像を転送するテクスチャを確保します。
        texture = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
        intermediate = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
        const makeGroup = (pipeline, source) => device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: source.createView() },
            { binding: 1, resource: sampler },
            { binding: 2, resource: { buffer: uniform } },
          ],
        });
        firstGroup = makeGroup(firstPipeline, texture);
        secondGroup = makeGroup(secondPipeline, intermediate);
      }
      device.queue.writeBuffer(uniform, 0, new Float32Array([scale]));
      // ブラウザが描いた HTML を GPU テクスチャに転送します。
      device.queue.drawElementImageToTexture({ source: content }, { texture, size: { width, height } });
      const encoder = device.createCommandEncoder();
      const firstPass = encoder.beginRenderPass({ colorAttachments: [{ view: intermediate.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [1, 1, 1, 1] }] });
      firstPass.setPipeline(firstPipeline);
      firstPass.setBindGroup(0, firstGroup);
      firstPass.draw(3);
      firstPass.end();
      const secondPass = encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [1, 1, 1, 1] }] });
      secondPass.setPipeline(secondPipeline);
      secondPass.setBindGroup(0, secondGroup);
      secondPass.draw(3);
      secondPass.end();
      device.queue.submit([encoder.finish()]);
      // Canvas 上の表示位置と DOM の操作位置を揃えます。
      canvas.updateElementGeometry(content, { canvasTransform: new DOMMatrix() });
    } catch (error) { fallback(error); }
  });
  new ResizeObserver(() => canvas.requestPaint()).observe(canvas);
  content.addEventListener('scroll', () => canvas.requestPaint(), { passive: true });
  canvas.requestPaint();
}

start().catch(fallback);
