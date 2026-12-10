import { defaults } from './config.js';

const canvas = document.querySelector('#canvas');
const content = document.querySelector('#content');
const stage = document.querySelector('#stage');
const status = document.querySelector('#status');

const controls = document.querySelector('#controls');
const easingIds = { linear: 0, smooth: 1, 'ease-in': 2, 'ease-out': 3 };
const query = new URLSearchParams(location.search);
const numberParam = (name, fallback, min, max) => {
  const raw = query.get(name);
  const value = Number(raw);
  return raw !== null && raw.trim() !== '' && Number.isFinite(value) && value >= min && value <= max ? value : fallback;
};
const settings = {
  blur: numberParam('blur', defaults.blur, 0, 100),
  edge: numberParam('edge', defaults.edge, 0.01, 0.5),
  easing: Object.hasOwn(easingIds, query.get('easing')) ? query.get('easing') : defaults.easing,
};
const initialSettings = { ...settings };
const fields = controls.elements;

function updateFields() {
  fields.blur.value = settings.blur;
  fields.edge.value = Math.round(settings.edge * 10000) / 100;
  fields.easing.value = settings.easing;
}
updateFields();
controls.addEventListener('submit', event => event.preventDefault());
controls.addEventListener('input', () => {
  if (!controls.checkValidity()) return;
  settings.blur = fields.blur.valueAsNumber;
  settings.edge = fields.edge.valueAsNumber / 100;
  settings.easing = fields.easing.value;
  canvas.requestPaint?.();
});
controls.addEventListener('reset', event => {
  event.preventDefault();
  Object.assign(settings, initialSettings);
  updateFields();
  canvas.requestPaint?.();
});

function fallback(message) {
  stage.classList.add('fallback');
  stage.append(content);
  status.textContent = message;
  status.hidden = false;
}

async function start() {
  if (!navigator.gpu || !canvas.requestPaint || !canvas.updateElementGeometry) {
    fallback('HTML-in-Canvas / WebGPU 非対応：通常表示');
    return;
  }
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('WebGPU adapter unavailable');
  const device = await adapter.requestDevice();
  if (!device.queue.drawElementImageToTexture) {
    fallback('HTML-in-Canvas の WebGPU API 非対応：通常表示');
    return;
  }
  const context = canvas.getContext('webgpu');
  if (!context) throw new Error('WebGPU context unavailable');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });

  const response = await fetch(new URL("./blur.wgsl", import.meta.url));
  if (!response.ok) throw new Error("Could not load blur.wgsl");
  const shader = device.createShaderModule({ code: await response.text() });
  const makePipeline = (entryPoint, targetFormat) => device.createRenderPipeline({ layout: 'auto', vertex: { module: shader, entryPoint: 'vertex' }, fragment: { module: shader, entryPoint, targets: [{ format: targetFormat }] }, primitive: { topology: 'triangle-list' } });
  const horizontalPipeline = makePipeline('horizontal', 'rgba8unorm');
  const verticalPipeline = makePipeline('vertical', format);
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  const uniform = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let texture, intermediate, horizontalGroup, verticalGroup, width = 0, height = 0;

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
      device.queue.writeBuffer(uniform, 0, new Float32Array([settings.blur, settings.edge, scale, easingIds[settings.easing]]));
      device.queue.drawElementImageToTexture({ source: content }, { texture, size: { width, height } });
      const encoder = device.createCommandEncoder();
      const horizontalPass = encoder.beginRenderPass({ colorAttachments: [{ view: intermediate.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [1, 1, 1, 1] }] });
      horizontalPass.setPipeline(horizontalPipeline); horizontalPass.setBindGroup(0, horizontalGroup); horizontalPass.draw(3); horizontalPass.end();
      const verticalPass = encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [1, 1, 1, 1] }] });
      verticalPass.setPipeline(verticalPipeline); verticalPass.setBindGroup(0, verticalGroup); verticalPass.draw(3); verticalPass.end();
      device.queue.submit([encoder.finish()]);
      canvas.updateElementGeometry(content, { canvasTransform: new DOMMatrix() });
    } catch (error) {
      console.error(error);
      fallback('描画に失敗しました：通常表示');
    }
  });
  new ResizeObserver(() => canvas.requestPaint()).observe(canvas);
  content.addEventListener('scroll', () => canvas.requestPaint(), { passive: true });
  canvas.requestPaint();
}

start().catch(error => { console.error(error); fallback('初期化に失敗しました：通常表示'); });
