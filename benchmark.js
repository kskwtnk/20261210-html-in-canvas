// Automated scrollTop test, not a simulation of physical wheel or drag input.
const frame = document.querySelector('iframe');
const result = document.querySelector('#result');

frame.addEventListener('load', () => {
  const page = frame.contentWindow;
  const doc = frame.contentDocument;
  const content = doc.querySelector('#content');
  const bar = doc.querySelector('#scrollbar');
  const canvas = doc.querySelector('#canvas');
  let paints = 0;
  canvas.addEventListener('paint', () => paints++);

  // Allow WebGPU and the first layout to settle before recording.
  setTimeout(() => {
    if (!doc.querySelector('#stage').classList.contains('enhanced')) {
      result.hidden = false;
      result.textContent = 'HTML-in-Canvas / WebGPU が利用できないため計測できません。対応ブラウザで開いてください。';
      return;
    }
    const samples = { content: [], scrollbar: [] };
    const started = performance.now();
    let last = started;
    let initialPaints = paints;
    function tick(now) {
      const elapsed = now - started;
      if (elapsed >= 8000) {
        const summarize = values => {
          if (!values.length) return { samples: 0, error: '計測サンプルが不足しています。タブを表示したまま再試行してください。' };
          const times = values.map(s => s.dt).sort((a, b) => a - b);
          const differences = values.map(s => s.diff).sort((a, b) => a - b);
          const percentile = (arr, p) => arr[Math.floor((arr.length - 1) * p)];
          return {
            samples: values.length,
            medianMs: percentile(times, 0.5),
            p95Ms: percentile(times, 0.95),
            maxMs: times.at(-1),
            over25ms: times.filter(t => t > 25).length,
            positionDifferenceP95px: percentile(differences, 0.95),
            positionDifferenceMaxPx: differences.at(-1),
          };
        };
        const report = {
          note: 'rAF の間隔とコールバック時点の DOM スクロール位置の差。表示完了や物理入力の遅延ではありません。',
          userAgent: navigator.userAgent,
          viewportCssPx: [canvas.clientWidth, canvas.clientHeight],
          canvasPixels: [canvas.width, canvas.height],
          devicePixelRatio: page.devicePixelRatio,
          scrollRangePx: { content: content.scrollHeight - content.clientHeight, scrollbar: bar.scrollHeight - bar.clientHeight },
          paintEvents: paints - initialPaints,
          content: summarize(samples.content.slice(3)),
          scrollbar: summarize(samples.scrollbar.slice(3)),
        };
        result.textContent = JSON.stringify(report, null, 2);
        result.hidden = false;
        return;
      }
      const mode = elapsed < 4000 ? 'content' : 'scrollbar';
      const phase = (elapsed % 1000) / 1000;
      const fraction = phase < 0.5 ? phase * 2 : 2 - phase * 2;
      const target = mode === 'content' ? content : bar;
      samples[mode].push({ dt: now - last, diff: Math.abs(content.scrollTop - bar.scrollTop) });
      target.scrollTop = fraction * (target.scrollHeight - target.clientHeight);
      last = now;
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }, 2000);
});
