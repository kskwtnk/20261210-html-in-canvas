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

## 設定

ページ上部の入力欄で、半径（CSS ピクセル）、上下端からの範囲（画面の高さに対する割合）、変化の曲線を変更できます。値は入力時に反映されます。曲線は、ぼかしのない領域から端に向かう変化で、線形、スムーズ（smoothstep）、ゆっくり始まる（2 乗）、ゆっくり終わる（2 次の ease-out）を選べます。

初期値は `config.js` で変更できます。また URL パラメータで初期値を指定できます。`edge` は 0.01〜0.5 の割合です。例: <http://localhost:8000/?blur=50&edge=0.4&easing=ease-in>。対応する `easing` は `linear`、`smooth`、`ease-in`、`ease-out` です。リセットは URL を含む読み込み時の値に戻します。入力値は再読み込み後には保存されません。

参考: [HTML in WebGPU canvas](https://developer.chrome.com/docs/web-platform/html-in-canvas/webgpu)、[Chrome 157 での正式リリース](https://developer.chrome.com/blog/html-in-canvas)、[HTML-in-Canvas updates](https://developer.chrome.com/blog/html-in-canvas-ot-changes)
