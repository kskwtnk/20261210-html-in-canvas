# 記事用メモ：HTML in Canvas と WebGPU でプログレッシブブラー

この文書は記事を書くための参考情報。サンプルはそれぞれ独立しており、[README](README.md) の方法でサーバーを起動し、`/step1/` から `/step9/` を順に開ける。調査の経緯や測定値の詳細は [NOTES.md](NOTES.md) を参照。

## 完成形と前提

HTML の文章と画像を Canvas に描画し、WebGPU で上下端ほどぼかす。中央は鮮明なままにし、スクロールすると文字や画像がぼかしの範囲を通過する。ライブラリやパッケージのインストールは不要。Chrome 157 以降などの対応環境と、localhost または HTTPS が必要。

Canvas 内の HTML を WebGPU テクスチャとして取り込む `drawElementImageToTexture()` を使う。HTML-in-Canvas の API は開発中に名前や属性が変わっているので、記事ではコードが対象とするブラウザと API を示す。参照: [HTML in WebGPU canvas](https://developer.chrome.com/docs/web-platform/html-in-canvas/webgpu)、[API の変更](https://developer.chrome.com/blog/html-in-canvas-ot-changes)、[Chrome 157 でのリリース](https://developer.chrome.com/blog/html-in-canvas)。

## Step 1：普通の HTML を作る

[step1/index.html](step1/index.html) は `header`、`main`、`footer` と、素朴な `p`・`img` の並び。通常のページとして `body` がスクロールする。後のステップと同じ内容を使い、まず素材を用意する。

## Step 2：WebGPU で単色を描く

[step2/app.js](step2/app.js) と [shader.wgsl](step2/shader.wgsl) では、HTML の取り込みはまだ行わない。WebGPU の `adapter` と `device` を取得し、Canvas の `webgpu` コンテキストと描画パイプラインを用意して、画面全体を単色で塗る。

WebGPU は三角形を使うため、Canvas 全体を覆う大きな三角形を 1 枚描く。四角形を 2 枚の三角形で構成してもよい。大きい三角形は全画面処理でよく使われる方法であり、ブラーの対象範囲を画面外へ広げるためのものではない。`draw(3)` で 3 頂点を指定し、頂点シェーダーが位置を、フラグメントシェーダーが各画素の色を決める。

## Step 3：HTML をテクスチャに取り込んで表示する

[step3/index.html](step3/index.html) では Canvas に `content="drawable"`、取り込みたい `#content` に `drawable` を付け、その中に HTML を置く。属性だけでは表示されず、描画処理が必要。

[step3/app.js](step3/app.js) では WebGPU の準備後、`device.createTexture()` で HTML の描画結果を入れる場所を作る。`paint` イベント中に、次のように描画結果を転送する。

```js
device.queue.drawElementImageToTexture(
  { source: content },
  { texture, size: { width, height } }
);
```

ここでの `texture` は HTML を読み取るための画像。Canvas に表示する描画先のテクスチャとは別。描画にはパイプラインと、テクスチャ・サンプラーをまとめた Bind Group を使う。[step3/shader.wgsl](step3/shader.wgsl) は `uv` で指定した位置の色を `textureSampleLevel()` で読み、そのまま返す。まだ加工はしない。

画面全体を覆う三角形の頂点に UV を割り当て、GPU が内部を補間することで、各画素に対応する画像上の座標を得る。描画後は `canvas.updateElementGeometry(content, { canvasTransform: new DOMMatrix() })` で、Canvas 上の表示と DOM の操作位置を揃える。引数なしの `DOMMatrix` は移動・拡大縮小をしない変換。

## Step 4：Canvas の中をスクロールする

[step4/style.css](step4/style.css) で `#content` を Canvas と同じ高さにし、`overflow: auto` にする。[step4/app.js](step4/app.js) では `scroll` イベントで `canvas.requestPaint()` を呼び、更新された HTML の描画結果を取り込む。

ここでのスクロール対象は `body` ではなく Canvas 内の `#content`。見えている範囲を Canvas と同じ大きさの画像として扱うための構成で、後のスクロールバー問題にもつながる。通常の `body` スクロールで同じ効果を作る方法は別途検討が必要。

## Step 5：横方向にぼかす

[step5/shader.wgsl](step5/shader.wgsl) は、ある画素だけでなく、その左右の画素も読み取って平均する。`direction = vec2f(1., 0.)` は横方向を意味し、最大半径は 32 CSS px。描画倍率 `scale` を掛け、テクスチャ上のピクセル数に変換する。

```wgsl
let weight = exp(-0.5 * offset * offset / (sigma * sigma));
color += textureSampleLevel(image, imageSampler,
  uv + direction * offset * pixel, 0.) * weight;
total += weight;
```

ガウス分布の重みを使い、近い画素ほど強く、遠い画素ほど弱く合成する。最後に `color / total` として重み付き平均を求める。`pixel = 1. / vec2f(textureDimensions(image))` は、0〜1 の UV 座標でテクスチャの 1 ピクセル分を進むための値。

試行錯誤では、9×9 の少数の点を広い間隔で読む方式だと細い文字が格子状に重なって見えた。隣接画素を連続して読む方式へ変更している。Step 5 は横方向だけなので、文字が左右に流れるように見える。

## Step 6：縦方向を加える

[step6/app.js](step6/app.js) では、横方向の結果を一時保存する中間テクスチャを追加する。1 回目のパスで横にぼかし、2 回目はその結果を読みながら縦にぼかして Canvas に描く。

[step6/shader.wgsl](step6/shader.wgsl) の縦方向は、同じ `blur()` に `vec2f(0., 1.)` を渡す。ガウスぼかしは横と縦に分けられるため、例えば 11×11 個を一度に読む 121 回に対して、横 11 回＋縦 11 回で計算できる。Step 6 では画面全体が同じ強さでぼける。

## Step 7：上下端ほど強くする

[step7/shader.wgsl](step7/shader.wgsl) では、画面の近い方の上下端からの距離に応じてぼかし半径を変える。

```wgsl
let distance = min(uv.y, 1. - uv.y);
let t = clamp(1. - distance / 0.25, 0., 1.);
let amount = t * t;
let radius = 32. * params.scale * amount;
```

`uv.y` は上端が 0、下端が 1。`distance` は近い方の端までの距離で、上下それぞれ 25% の範囲に効果を付ける。`t` は範囲の中央側で 0、端で 1。2 乗することで、中央側ではゆっくり増える ease-in の変化になる。半径が小さい画素は周囲を調べず、元の色を返す。

場所によって半径が異なるため、この 2 パスの結果は、各画素について同じ半径の 2 次元ガウスぼかしを直接計算した結果と厳密には一致しない。初期の `smoothstep` は線形ではなく、両端で緩やかな変化だった。現在の 2 乗は試行後に選んだ設定。

## Step 8：スクロールバーを Canvas の外に出す

Step 7 では `#content` のスクロールバーも取り込んだ画像に含まれるため、一緒にぼける。[step8](step8/) では内側のバーを隠し、Canvas 外のスクロール領域に透明なスペーサーを置く。本文と同じスクロール可能距離を作り、内側と外側の `scrollTop` を双方向に同期する。

スクロール位置の同期は JavaScript の `scroll` イベントを介するため、タイミングや負荷によってはバーと表示が一時的にずれる可能性がある。サイズ変更やコンテンツの変更による高さの更新、OS ごとのスクロールバー表示も検証対象。非対応時は外側の領域を使わず通常の HTML を表示する。

## Step 9：透明な Canvas を使う

不透明設定のまま `#content` の背景色を外すと、透明な部分が黒く見えた。Canvas の `alphaMode: 'opaque'` では、表示時にアルファ値が無視されるためと考えられる。`body` の背景は取り込まれる `#content` の画像とは別。

[step9/app.js](step9/app.js) では Canvas の設定と HTML の取り込みをアルファ乗算済みに揃える。

```js
context.configure({ device, format, alphaMode: 'premultiplied' });
device.queue.drawElementImageToTexture(
  { source: content },
  { texture, size: { width, height }, premultipliedAlpha: true }
);
```

アルファ乗算済みは、色の RGB にあらかじめ透明度を掛けた形式。ぼかしでは RGB とアルファ値を一緒に平均し、背後に合成する。Step 9 は確認しやすいよう `body` を薄い青にしている。透けて見える背景自体にはブラーはかからない。

## 性能について書けること

Chrome 158 の小さな静的デモで、`scrollTop` を自動更新する高速往復を計測した。透明版と不透明版を各 3 回交互に実行したところ、両方とも rAF 間隔の中央値は全回 16.7ms、25ms 超は 0 回で、この条件では明確な悪化は見られなかった。

これは物理的なホイールやドラッグの入力遅延、GPU 実行時間、消費電力を直接測った結果ではない。rAF 間隔が安定していても透明版と不透明版の処理コストが完全に同じとは言えない。DOM の複雑さ、画面サイズ、GPU、ほかの処理によって結果は変わる。再実行できるスクロール計測の方法は [README](README.md#スクロールの計測) に記載している。
