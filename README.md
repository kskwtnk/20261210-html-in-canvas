# HTML in Canvas × WebGPU progressive blur

HTML を Canvas の子要素として配置し、その描画結果を WebGPU のテクスチャに取り込んで上下に段階的なぼかしをかける、依存パッケージなしのデモです。

## 実行

```sh
python3 -m http.server 8000
```

Chrome 157 以降などの対応ブラウザで <http://localhost:8000> を開きます。WebGPU はセキュアコンテキスト（localhost または HTTPS）が必要です。HTML-in-Canvas は新しい API のため、ブラウザや環境によっては利用できません。デモは `content="drawable"` / `drawable` と `drawElementImageToTexture()` を使います。非対応の場合は通常の HTML を表示します。

## 仕組み

1. canvas の直下にスクロール可能な HTML 要素を `drawable` として置きます。
2. `paint` イベントで要素を `GPUTexture` に転送します。スクロール位置もブラウザが描画した HTML に反映されます。
3. WGSL のフラグメントシェーダーで、横方向と縦方向の 2 パスに分けてガウスぼかしをかけます。上下端に近づくほどぼかしの半径を大きくし、中央は元のテクスチャを表示します。
4. `updateElementGeometry()` で Canvas 上の描画位置と DOM のヒットテスト位置を揃えます。

ぼかしは隣接する画素をガウス分布で重み付けして合成します。Canvas の描画倍率は最大 2 です。シェーダーは `blur.wgsl` に分離しています。

ぼかしの最大半径は 32 CSS ピクセル、適用範囲は上下それぞれ画面の 25% です。ぼかしのない領域から端に向かって、2 乗の ease-in 曲線で半径を増やします。これらの値は `blur.wgsl` に記述しています。

参考: [HTML in WebGPU canvas](https://developer.chrome.com/docs/web-platform/html-in-canvas/webgpu)、[Chrome 157 での正式リリース](https://developer.chrome.com/blog/html-in-canvas)、[HTML-in-Canvas updates](https://developer.chrome.com/blog/html-in-canvas-ot-changes)
