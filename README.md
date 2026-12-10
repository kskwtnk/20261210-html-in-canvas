# HTML in Canvas × WebGPU progressive blur

HTML を Canvas の子要素として配置し、その描画結果を WebGPU のテクスチャに取り込んで上下に段階的なぼかしをかける、依存パッケージなしのデモです。

## 実行

```sh
python3 -m http.server 8000
```

Chrome 157 以降などの対応ブラウザで <http://localhost:8000> を開きます。WebGPU はセキュアコンテキスト（localhost または HTTPS）が必要です。HTML-in-Canvas は新しい API のため、ブラウザや環境によっては利用できません。デモは `content="drawable"` / `drawable` と `drawElementImageToTexture()` を使います。非対応の場合は通常の HTML を表示します。

## 段階ごとのサンプル

同じサーバーを起動し、各 URL を順番に開いてください。それぞれのディレクトリに必要な HTML、CSS、JavaScript、WGSL と画像が入っています。完成版やほかのステップのファイルを参照しません。

1. [step1](http://localhost:8000/step1/)：普通の HTML ページ。`body` をスクロールします。
2. [step2](http://localhost:8000/step2/)：WebGPU とシェーダーで Canvas 全体に単色を描きます。HTML の取り込みはまだ行いません。
3. [step3](http://localhost:8000/step3/)：HTML をテクスチャに取り込み、そのまま描きます。スクロールは次の段階で追加します。
4. [step4](http://localhost:8000/step4/)：Canvas 内の `#content` をスクロールし、表示を更新します。
5. [step5](http://localhost:8000/step5/)：画面全体に横方向だけのガウスぼかしをかけます。
6. [step6](http://localhost:8000/step6/)：中間テクスチャを追加し、横と縦の2パスで均一にぼかします。
7. [step7](http://localhost:8000/step7/)：上下端に近づくほど強くぼかします。この段階ではスクロールバーもぼけます。
8. [step8](http://localhost:8000/step8/)：スクロールバーを Canvas の外に分離します。本文の背景は白です。
9. [step9](http://localhost:8000/step9/)：Canvas を透明にします。透過を見分けやすくするため、ページの背景を薄い青にしています。

各ステップの `index.html`、`app.js`、`shader.wgsl`（step8・9 は `blur.wgsl`）を順に比べると、追加した処理を追えます。step1 は HTML と CSS のみです。step3 の本文は表示範囲で切り取られ、step4 からスクロールできます。

各ステップの説明と記事を書くための参考情報は [記事用メモ](ARTICLE_GUIDE.md) にまとめています。

## 仕組み

1. canvas の直下にスクロール可能な HTML 要素を `drawable` として置きます。
2. `paint` イベントで要素を `GPUTexture` に転送します。スクロール位置もブラウザが描画した HTML に反映されます。
3. WGSL のフラグメントシェーダーで、横方向と縦方向の 2 パスに分けてガウスぼかしをかけます。上下端に近づくほどぼかしの半径を大きくし、中央は元のテクスチャを表示します。
4. `updateElementGeometry()` で Canvas 上の描画位置と DOM のヒットテスト位置を揃えます。

スクロールするのは `body` ではなく Canvas 内の `#content` です。そのスクロールバーもテクスチャに含まれてぼけるため、内側のバーは隠し、Canvas の外に設けたスクロール領域と位置・長さを同期しています。非対応環境では外側のバーを使わず、通常のスクロールバーを表示します。

ぼかしは隣接する画素をガウス分布で重み付けして合成します。Canvas の描画倍率は最大 2 です。シェーダーは `blur.wgsl` に分離しています。

Canvas は透明で、HTML のテクスチャから出力までアルファ乗算済みの色を使用します。Canvas の背後の背景は透けて見えますが、その背景自体にはぼかしはかかりません。

ぼかしの最大半径は 32 CSS ピクセル、適用範囲は上下それぞれ画面の 25% です。ぼかしのない領域から端に向かって、2 乗の ease-in 曲線で半径を増やします。これらの値は `blur.wgsl` に記述しています。

## スクロールの計測

上記のローカルサーバーを起動し、対応ブラウザで <http://localhost:8000/benchmark.html> を開きます。約2秒の準備後、本文側と外側のスクロール領域をそれぞれ4秒間、高速に往復させ、結果を画面に表示します。測定中はタブを表示したままにしてください。ページを再読み込みすると再実行します。

結果には Canvas サイズ、スクロール範囲、`requestAnimationFrame` の間隔、各コールバック時点でのスクロール位置の差、`paint` イベントの数が含まれます。これは JavaScript による `scrollTop` の操作であり、実際のホイール・タッチ・ドラッグ操作や GPU の描画完了時間を直接計測するものではありません。背景タブや他の負荷、ウィンドウサイズで結果は変わります。過去の結果と試行錯誤は [調査メモ](NOTES.md) を参照してください。

参考: [HTML in WebGPU canvas](https://developer.chrome.com/docs/web-platform/html-in-canvas/webgpu)、[Chrome 157 での正式リリース](https://developer.chrome.com/blog/html-in-canvas)、[HTML-in-Canvas updates](https://developer.chrome.com/blog/html-in-canvas-ot-changes)
