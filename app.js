const canvas = document.querySelector('#canvas');
const content = document.querySelector('#content');
const stage = document.querySelector('#stage');
const status = document.querySelector('#status');
const scrollbar = document.querySelector('#scrollbar');
const spacer = document.querySelector('#scrollbar-spacer');

function fallback(message) {
  stage.classList.remove('enhanced');
  stage.classList.add('fallback');
  stage.append(content);
  status.textContent = message;
  status.hidden = false;
}

async function start() {
  if (!navigator.gpu || !canvas.requestPaint || !canvas.updateElementGeometry) {
    fallback('This browser does not support HTML-in-Canvas and WebGPU. Showing the original content without blur.');
    return;
  }
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('WebGPU adapter unavailable');
  const device = await adapter.requestDevice();
  if (!device.queue.drawElementImageToTexture) {
    fallback('This browser does not support HTML-in-Canvas with WebGPU. Showing the original content without blur.');
    return;
  }
  const context = canvas.getContext('webgpu');
  if (!context) throw new Error('WebGPU context unavailable');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'premultiplied' });

  const response = await fetch(new URL("./blur.wgsl", import.meta.url));
  if (!response.ok) throw new Error("Could not load blur.wgsl");
  const shader = device.createShaderModule({ code: await response.text() });
  const makePipeline = (entryPoint, targetFormat) => device.createRenderPipeline({ layout: 'auto', vertex: { module: shader, entryPoint: 'vertex' }, fragment: { module: shader, entryPoint, targets: [{ format: targetFormat }] }, primitive: { topology: 'triangle-list' } });
  const horizontalPipeline = makePipeline('horizontal', 'rgba8unorm');
  const verticalPipeline = makePipeline('vertical', format);
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  const uniform = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let texture, intermediate, horizontalGroup, verticalGroup, width = 0, height = 0;

  // The external scroll area mirrors the content, but is never copied to the GPU.
  stage.classList.add('enhanced');
  function updateScrollbar() {
    spacer.style.height = `${scrollbar.clientHeight + content.scrollHeight - content.clientHeight}px`;
    scrollbar.scrollTop = content.scrollTop;
  }
  const contentObserver = new ResizeObserver(updateScrollbar);
  contentObserver.observe(content);
  for (const child of content.children) contentObserver.observe(child);
  content.addEventListener('load', updateScrollbar, true);
  document.fonts.ready.then(updateScrollbar);
  scrollbar.addEventListener('scroll', () => {
    if (Math.abs(content.scrollTop - scrollbar.scrollTop) > 0.5) content.scrollTop = scrollbar.scrollTop;
  }, { passive: true });
  content.addEventListener('scroll', () => {
    if (Math.abs(scrollbar.scrollTop - content.scrollTop) > 0.5) scrollbar.scrollTop = content.scrollTop;
    canvas.requestPaint();
  }, { passive: true });
  updateScrollbar();

  canvas.addEventListener('paint', () => {
    try {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const scale = Math.min(devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width * scale));
      const h = Math.max(1, Math.round(rect.height * scale));
      if (w !== width || h !== height) {
        width = w; height = h;
        canvas.width = width; canvas.height = height;
        texture?.destroy();
        intermediate?.destroy();
        texture = device.createTexture({ size: [width, height], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
        intermediate = device.createTexture({ size: [width, height], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
        const makeGroup = (pipeline, source) => device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: source.createView() }, { binding: 1, resource: sampler }, { binding: 2, resource: { buffer: uniform } }] });
        horizontalGroup = makeGroup(horizontalPipeline, texture);
        verticalGroup = makeGroup(verticalPipeline, intermediate);
      }
      device.queue.writeBuffer(uniform, 0, new Float32Array([scale]));
      device.queue.drawElementImageToTexture({ source: content }, { texture, size: { width, height }, premultipliedAlpha: true });
      const encoder = device.createCommandEncoder();
      const horizontalPass = encoder.beginRenderPass({ colorAttachments: [{ view: intermediate.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
      horizontalPass.setPipeline(horizontalPipeline); horizontalPass.setBindGroup(0, horizontalGroup); horizontalPass.draw(3); horizontalPass.end();
      const verticalPass = encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
      verticalPass.setPipeline(verticalPipeline); verticalPass.setBindGroup(0, verticalGroup); verticalPass.draw(3); verticalPass.end();
      device.queue.submit([encoder.finish()]);
      canvas.updateElementGeometry(content, { canvasTransform: new DOMMatrix() });
    } catch (error) {
      console.error(error);
      fallback('The blur could not be rendered. Showing the original content without blur.');
    }
  });
  new ResizeObserver(() => canvas.requestPaint()).observe(canvas);
  canvas.requestPaint();
}

start().catch(error => { console.error(error); fallback('The blur could not be initialized. Showing the original content without blur.'); });
