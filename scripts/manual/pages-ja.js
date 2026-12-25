'use strict';

const { renderShot, renderField } = require('./template');
const samples = require('./samples');

const shot = (opts) => renderShot('ja', opts);

const ui = {
  siteTitle: 'Fumen Mobile Fork ユーザーマニュアル',
  manualBadge: 'Manual',
  homeLabel: 'ホーム',
  skipToContent: '本文へ移動',
  openMenu: 'メニューを開く',
  searchLabel: 'マニュアルを検索',
  searchPlaceholderShort: '検索…',
  searchPlaceholder: '機能・用語・困ったことを検索（例: スクショ, 7bag, 分岐, ガベージ）',
  searchNoResults: '一致する項目が見つかりませんでした。別のキーワードをお試しください。',
  searchPrompt: 'キーワードを入力すると全ページから検索します。',
  searchHint: '↑↓ 選択　Enter 移動',
  toggleTheme: 'テーマを切り替え',
  otherLangLabel: 'English',
  otherLangFull: 'English manual',
  openApp: 'アプリを開く',
  backToApp: 'アプリへ戻る',
  backToHelp: 'Help・ライセンス',
  sidebarAria: 'マニュアル目次',
  navAria: 'ページ一覧',
  onThisPage: 'このページの目次',
  pagerAria: '前後のページ',
  prevLabel: '前のページ',
  nextLabel: '次のページ',
  closeLabel: '閉じる',
  zoomDialog: '画像の拡大表示',
  aiDisclosure: 'このマニュアルは、実装と実画面を基に生成AIを利用して作成・メンテナンスしています。',
  navGroups: [
    { label: 'はじめに', slugs: ['index'] },
    { label: '基本と実戦編集', slugs: ['edit', 'input', 'tree'] },
    { label: '探索・共有・リプレイ', slugs: ['ai', 'io', 'replay'] },
    { label: 'リファレンス', slugs: ['reference'] },
  ],
};

const pages = [
  // =========================================================================
  // 1. HOME (index.html)
  // =========================================================================
  {
    slug: 'index',
    title: 'はじめに',
    navTitle: 'はじめに・目的別ガイド',
    color: '#2563eb',
    description: 'Fumen Mobile Forkの使い方を、実際の操作画面で説明します。',
    ogImage: 'editor.png',
    ogImageAlt: 'Fumen Mobile ForkのEdit画面',
    keywords: 'はじめ方 クイックスタート 画面構成 概要 サンプル',
    heroHtml: `      <section class="hero">
        <div class="hero-copy">
          <div class="edition">FUMEN MOBILE FORK &nbsp; / &nbsp; 操作ガイド</div>
          <h1>テト譜の作り方</h1>
          <p>盤面を1ページずつ記録して、手順を共有できます。まずは2ページのテト譜を作ってみましょう。</p>
          <div class="hero-actions">
            <a class="hero-btn solid" href="#quick-start">5ステップで作る →</a>
            <a class="hero-btn ghost" href="#try-samples">サンプルを見る</a>
          </div>
        </div>
        ${renderField()}
      </section>
      <button type="button" class="home-search-box" data-open-search>
        <span aria-hidden="true" class="magnifier"></span>
        <span>全文検索　例：パフェ、画像、分岐</span>
        <span class="spacer"></span>
        <kbd>Ctrl K</kbd>
      </button>`,
    sections: [
      {
        id: 'use-cases',
        title: 'やりたいことから探す',
        keywords: '目的別 ガイド 入口 何ができる',
        html: `        <div class="hub-grid">
          <a class="hub-card" href="./edit.html#paint"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-i)"></span><span><strong>盤面を描く</strong><small>色を塗る、ミノに変換する</small></span></a>
          <a class="hub-card" href="./input.html#input-overview"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-t)"></span><span><strong>手順を試す</strong><small>HOLD・NEXTを決めて練習する</small></span></a>
          <a class="hub-card" href="./tree.html#tree-view"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-s)"></span><span><strong>別の手を残す</strong><small>同じ局面から手順を分岐する</small></span></a>
          <a class="hub-card" href="./ai.html#ai-searches"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-j)"></span><span><strong>AIと手を比べる</strong><small>候補を並べて配置を評価する</small></span></a>
          <a class="hub-card" href="./ai.html#pc-finder"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-j)"></span><span><strong>パフェを探す</strong><small>盤面を空にする手順を調べる</small></span></a>
          <a class="hub-card" href="./ai.html#cover"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-j)"></span><span><strong>組める確率を調べる</strong><small>複数の地形をCoverで比べる</small></span></a>
          <a class="hub-card" href="./io.html#image-import"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-l)"></span><span><strong>画像から作る</strong><small>スクショの盤面を切り出す</small></span></a>
          <a class="hub-card" href="./io.html#export"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-l)"></span><span><strong>テト譜を共有する</strong><small>URL・PNG・GIFを書き出す</small></span></a>
          <a class="hub-card" href="./replay.html#replay-load"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-z)"></span><span><strong>対戦を振り返る</strong><small>.ttrmから局面を取り出す</small></span></a>
          <a class="hub-card" href="./reference.html#trouble"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-o)"></span><span><strong>困ったとき</strong><small>設定や操作の疑問を解決する</small></span></a>
        </div>`,
      },
      {
        id: 'quick-start',
        title: '2ページ作って共有する',
        keywords: '初心者 はじめて 基本操作 最初のページ',
        html: `        <ol class="steps">
          <li><a href="../index.html" target="_blank" rel="noopener">アプリを別タブで開く ↗</a>。Readerで開いたときは右下の鉛筆を押して<strong>Edit</strong>へ。作業中のテト譜があれば、先に<a href="./io.html#export">URLを控えます</a>。</li>
          <li><strong>PAINT</strong>で水色の I を選び、最下段の左端から右へ4マス塗ります。間違えたら下の<strong>Undo</strong>で戻します。</li>
          <li>下の<strong>＋</strong>を押します。ページ表示が <strong>2 / 2</strong> になり、水色の4マスが残っていれば成功です。</li>
          <li>黄色の O を選び、水色の右隣に2×2マスを描きます。下の左右の矢印でページを切り替え、黄色が2ページ目だけにあることを確認します。</li>
          <li>右上の上向き矢印から<strong>URLをコピー</strong>。そのURLを新しいタブで開くと、相手に届く2ページを確認できます。</li>
        </ol>
        <div class="callout info">
          <span class="callout-title">スマートフォンとPCでの操作のコツ</span>
          <strong>スマートフォン：</strong>ボタンの長押しに多数の追加操作があります。<strong>PC：</strong>右クリックが消しゴムとして機能し、ユーザー設定でショートカットキーも自由に割り当てられます（<a href="./reference.html#cheatsheet">操作チートシート</a>）。
        </div>`,
      },
      {
        id: 'screens',
        title: '5つの画面を使い分ける',
        keywords: 'Reader Edit List Tree Replay 画面 切り替え サイドパネル',
        html: `        <div class="cards">
          <div class="card"><h3>Reader</h3><p>完成したテト譜を閲覧します。前後ページへの移動、アニメーション再生、コメント確認に向いています。下部バーから一覧表示にも切り替えられ、右下の鉛筆で表示中のものを編集できます。</p></div>
          <div class="card"><h3>Edit</h3><p>盤面、ミノ、キュー、コメント、ページを編集します。PAINT・PIECE・INPUT・SELECTを切り替えて使います。</p></div>
          <div class="card"><h3>List</h3><p>全ページをカード形式で並べて確認します。並べ替え、コメント編集、画像やURLの出力に向いています。</p></div>
          <div class="card"><h3>Tree</h3><p>同じ局面から複数の手順へ分岐させます。候補手、セットアップ、補完の整理に向いています。</p></div>
          <div class="card"><h3>TETR.IO Replay</h3><p>TETR.IOの対戦リプレイ（.ttrm）を再生し、ガベージ確認やAI評価を行って好きな局面をEditへ取り出します。</p></div>
        </div>
        <p class="note">画面は下部バー左端の<strong>Field</strong>・<strong>List</strong>・<strong>Tree</strong>で切り替えます（編集中のFieldがEditです）。幅の狭いEditとReaderでは<strong>List</strong>ボタン1つになり、長押しでTreeを開きます。ReaderのTreeは、ツリーデータを含むテト譜で使えます。ツリー管理をオンにすると、ページ順はツリー構造に合わせて管理されます。PC（画面幅1024px以上）では、Edit上部の<strong>サイドパネルを表示</strong>で、ListまたはTreeを左側に常時表示できます。</p>`,
      },
      {
        id: 'try-samples',
        title: 'サンプルをアプリで開いて試す',
        keywords: 'サンプル 体験 デモ 例 試す',
        html: `        <p>読むだけでなく、実際のサンプルデータを開いて操作感を確かめられます（新しいタブで開きます）。</p>
        <div class="sample-grid">
          <div class="sample-card">
            <h3>基本の4ページ譜面</h3>
            <p>I・J・S・Zを1ページに1つずつ積んでいくシンプルな例です。ページ送り・サムネイル・Edit操作を試せます。</p>
            <a class="sample-cta" href="../index.html#?d=${samples.basic}" target="_blank" rel="noopener">アプリで開く ↗</a>
          </div>
          <div class="sample-card">
            <h3>分岐付きのTreeサンプル</h3>
            <p>1ページ目から3つの手順に枝分かれする <code>#TREE=</code> 付きデータです。分岐表示やドラッグ移動を試せます。</p>
            <a class="sample-cta" href="../index.html#?d=${samples.tree}" target="_blank" rel="noopener">Treeで開く ↗</a>
          </div>
          <div class="sample-card">
            <h3>INPUT &amp; AI練習用盤面</h3>
            <p>HOLDとCURRENTがT、NEXTがIZJSLOの <code>#Q=[T](T)IZJSLO</code> キュー付き盤面です。レールの <strong>INPUT</strong> や <strong>SOLVE → AI</strong> を押してそのまま試せます。</p>
            <a class="sample-cta" href="../index.html#?d=${samples.input}&amp;screen=edit" target="_blank" rel="noopener">盤面を開く ↗</a>
          </div>
        </div>`,
      },
    ],
  },

  // =========================================================================
  // 2. EDIT (edit.html)
  // =========================================================================
  {
    slug: 'edit',
    title: '盤面の編集',
    navTitle: '盤面の編集 (Edit)',
    kicker: '基本編集',
    color: '#06b6d4',
    lead: 'PAINT・PIECE・SELECTの使い分け、右側の操作レール、UTILS・FLAGS、ページとコメントの管理方法を説明します。',
    description: 'Fumen Mobile ForkのEdit画面での盤面編集（PAINT・PIECE・SELECT）、操作レール、UTILS・FLAGS、ページ管理の使い方。',
    ogImage: 'editor.png',
    ogImageAlt: 'Fumen Mobile ForkのEdit画面',
    keywords: 'PAINT PIECE SELECT Pen Erase Fill COMP TO PAINT TO MINO UTILS FLAGS サムネイル Undo Redo',
    sections: [
      {
        id: 'edit-overview',
        title: 'Edit画面のレイアウト',
        keywords: '画面 構成 操作レール トレイ パレット ページバー',
        html: `${shot({
          file: 'editor.png',
          alt: 'スマートフォン幅のEdit画面。盤面の右に取り込み・書き出し、ADD、INSERT、COPY、CUT、UTILS、INPUT、SOLVE、PIECE、SELECT、PAINT、パレットが並び、盤面下にPAINTの操作トレイがあります。',
          caption: 'Edit画面。各番号をクリックまたはホバーすると対応する役割を確認できます。画像クリックで拡大します。',
          pins: [
            { id: 1, x: 78.5, y: 5, label: '取り込み・書き出し', desc: '下向き矢印で取り込み、上向き矢印で書き出しを開く' },
            { id: 2, x: 78.5, y: 42, label: '右側の操作レールとパレット', desc: 'ページ操作、UTILS、INPUT・SOLVE、モード切替、色パレット' },
            { id: 3, x: 42, y: 88, label: 'モード別操作トレイ', desc: '選択中のモードに応じたツールが並ぶ（PAINT・SELECTの再タップで表示切替）' },
            { id: 4, x: 49, y: 97, label: '下部ページバー', desc: 'List（長押しでTree）、Undo/Redo、ページ移動・サムネイル、+、設定、メニュー' },
          ],
        })}
        <h3>4つの編集モード</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>モード</th><th>できること</th></tr></thead>
            <tbody>
              <tr><td><strong>PAINT</strong></td><td>Pen、Erase、Fill、Fill row、COMP、TO PAINT／TO MINOで自由に盤面を描画します。</td></tr>
              <tr><td><strong>PIECE</strong></td><td>パレットからミノを出現させ、Hold、Hard drop、左右移動、Soft drop、左右回転（SRS+では180°回転も）で操作します。<strong>Delete</strong>で消去、<strong>RESPAWN</strong>で出し直します。PIECE中の <strong>+</strong> は次ページ作成時に盤面をグレー化します。</td></tr>
              <tr><td><strong>INPUT</strong></td><td>キューのCURRENTを実戦のように直接操作します（統計・せり上がり・AIガイド付き）。詳しくは<a href="./input.html">INPUTモード</a>を参照してください。</td></tr>
              <tr><td><strong>SELECT</strong></td><td>盤面を矩形選択し、コピー・切り取り・回転・反転・パーツスタンプを行います。</td></tr>
            </tbody>
          </table>
        </div>
        <p class="note">選択中の<strong>PAINT</strong>または<strong>SELECT</strong>をもう一度押すと、盤面下の操作トレイを表示／非表示にできます。非表示の間は盤面下のせり上がり行が表示され、PAINTで編集できます。トレイが収まらないときはアイコン表示になり、横スクロールできます。</p>`,
      },
      {
        id: 'paint',
        title: 'PAINTで描く・SPAWNミノと変換する',
        keywords: 'Pen Erase Fill Fill row COMP TO PAINT TO MINO CANCEL グレー保護 消しゴム',
        html: `        <div class="cards">
          <div class="card"><h3>Pen</h3><p>7色・黒・灰色から選び、タップまたはドラッグでブロックを置きます。選択色と同じ色のマスから始めたドラッグは消去になります。</p></div>
          <div class="card"><h3>Erase</h3><p>ブロックを消します。設定の<strong>消しゴムのドラッグでSPAWNミノも削除する</strong>がオンなら、通過したSPAWNミノも削除します。</p></div>
          <div class="card"><h3>Fill・Fill row</h3><p>Fillはつながった同じ色の範囲を、Fill rowはタップした列を穴として残した1行を塗ります（縦ドラッグで複数行）。黒（空）を選ぶと消去になります。</p></div>
          <div class="card"><h3>COMP</h3><p>確定前のミノでそろう行も強調表示されます。マスを4つ選んで別のマスに触れると、形からミノを推定して対応色で確定します。長押しすると色付きブロックとSPAWNミノを消し、灰色ブロックだけ残します。</p></div>
        </div>
        <div class="callout info">
          <span class="callout-title">グレーを保護しながら塗る・消す</span>
          設定の<strong>ドラッグで通過したグレーを変更しない</strong>がオンなら、グレー以外のマスから始めたPen・Eraseのドラッグでは灰色ブロックを塗り替えたり消したりしません。灰色ブロックの上からドラッグを始めると通常どおり変更できます。
        </div>
        <p class="note">パレットの長押し：色は対応するミノを出現させてPIECEへ切り替え、黒は盤面とSPAWNミノを全消去、灰色は盤面のブロックをすべてグレー化します。</p>
        <h3 id="spawn-convert">SPAWNミノ ⇄ ブロック変換</h3>
        <ul>
          <li><strong>TO PAINT：</strong>SPAWNミノを同じ位置の4ブロックへ変換します。Lockがオフのページでは変換したブロックが以降のページにも残り、<code>#Q=</code>のページではNEXTの消費が変わります（いずれもトーストで通知）。</li>
          <li><strong>TO MINO：</strong>SPAWNミノがないときに押すと、ミノとして変換できる4ブロックの形が強調表示されます。1つ選ぶとSPAWNミノへ戻ります（選択中のボタンは<strong>CANCEL</strong>になり、再押しで中止）。</li>
          <li>SPAWNミノはPAINTのままドラッグで移動でき、Eraseでタップすると削除できます。</li>
          <li>操作トレイのほか、UTILSの<strong>SPAWNミノ ⇄ ブロック</strong>やキーボードショートカット（既定は <kbd>B</kbd>）からも実行できます。</li>
        </ul>`,
      },
      {
        id: 'rail',
        title: '右側の操作レール',
        keywords: 'ADD INSERT COPY CUT UTILS FLAGS INPUT SOLVE PIECE SELECT PAINT 長押し',
        html: `        <div class="table-wrap">
          <table>
            <thead><tr><th>ボタン</th><th>タップ／クリック</th><th>長押し</th></tr></thead>
            <tbody>
              <tr><td><strong>Import</strong>（↓）</td><td><strong>取り込み</strong>モーダルを開く（クリップボード・画像確認・テキスト）</td><td>—</td></tr>
              <tr><td><strong>Export</strong>（↑）</td><td><strong>書き出し</strong>モーダルを開く（共有URL・テト譜・画像・他サイト）</td><td>—</td></tr>
              <tr><td><strong>ADD</strong></td><td>現在ページの直後に空白のページを追加（盤面を引き継ぐときは下部の <strong>+</strong>）</td><td>—</td></tr>
              <tr><td><strong>INSERT</strong></td><td>クリップボードのテト譜・URL・テキスト盤面・盤面画像を次ページへ挿入</td><td>全ページを読み込み内容で置き換え</td></tr>
              <tr><td><strong>COPY</strong></td><td>現在ページをfumen v115形式でコピー</td><td>全ページをコピー</td></tr>
              <tr><td><strong>CUT</strong></td><td>現在ページをコピーして削除</td><td>全ページを切り取り</td></tr>
              <tr><td><strong>UTILS</strong></td><td>反転・グレー化・削除・Slide・Comment・TETR.IO Replayのパネルを開く</td><td>—</td></tr>
              <tr><td><strong>FLAGS</strong></td><td>Key page／Reference page・Lock・Rise・Mirror flagのパネルを開く（既定では非表示。設定の<strong>FLAGSを表示</strong>で表示）</td><td>—</td></tr>
              <tr><td><strong>INPUT</strong></td><td>INPUTモードへ切り替え</td><td>—</td></tr>
              <tr><td><strong>SOLVE</strong></td><td><a href="./ai.html">AI / PC Finder / Cover</a></td><td>—</td></tr>
              <tr><td><strong>PIECE・SELECT・PAINT</strong></td><td>編集モードを切り替え</td><td><strong>PIECE</strong>：SPAWNミノを削除（INPUT中は盤面とミノをリセット）</td></tr>
            </tbody>
          </table>
        </div>
        <p class="note">レールの文字が画面に収まらない場合はアイコンだけで表示されます。PIECEの左右移動ボタンを長押しすると、設定のDAS・ARRに従って連続移動します。</p>`,
      },
      {
        id: 'select',
        title: 'SELECTで範囲選択・パーツ再利用',
        keywords: 'SELECT 矩形選択 スタンプ パーツ ピン留め 透過 回転 反転 Esc',
        html: `${shot({
          file: 'select.png',
          alt: 'SELECTモードで盤面左下を5×4の範囲で選択し、範囲サイズとコピー、切り取り、回転、反転のボタンを表示した画面。',
          caption: 'SELECT。選択範囲のサイズとブロック数を確認しながら、コピー・切り取り・回転・反転を行えます。',
        })}
        <ol class="steps">
          <li><strong>SELECT</strong>を選び、盤面上を始点から終点までドラッグして範囲を選択する。</li>
          <li>操作トレイからコピー、切り取り、左回転、右回転、反転を選ぶ。</li>
          <li>コピーまたは切り取りした範囲は、パレットのパーツ枠（9枠）へ保存されます。満杯のときは、ピン留めしていない最も古いパーツから置き換わります。枠を選んで盤面をタップするとスタンプできます。</li>
          <li>パーツ枠の長押し、または枠内のピンのタップでピン留めして保護できます。パレット最下段のスイッチで、スタンプ時に空セルを透過するかを切り替えます。</li>
          <li>範囲やパーツの移動・回転・反転プレビュー、Slideの移動プレビューは、他のモード・ページ・画面へ切り替えると自動で確定します。取り消すときは <kbd>Esc</kbd> を押します。</li>
          <li>選択範囲は <kbd>Delete</kbd>／<kbd>Backspace</kbd>、消しゴム、右クリックで丸ごと削除できます。</li>
        </ol>`,
      },
      {
        id: 'utils-flags',
        title: 'UTILSとFLAGS',
        keywords: 'UTILS FLAGS 反転 グレー化 コメント置換 Slide Comment Lock Rise Mirror Key page Reference page ピン留め',
        html: `${shot({
          file: 'utils.png',
          alt: 'PCのEdit画面でUTILSパネルを開いた状態。このページに適用、全ページに適用、削除、編集モード、TETR.IO Replayの各項目とヘッダーのピン留めボタンが並んでいます。',
          caption: 'UTILSパネル。見出しをドラッグして移動でき、ピン留めすると盤面を触りながら続けて操作できます。',
        })}
        <ul>
          <li><strong>このページに適用：</strong>左右反転、グレー化、グレー以外を削除（SPAWNミノも消去）、SPAWNミノ ⇄ ブロック、フィールドをクリア。</li>
          <li><strong>全ページに適用：</strong>左右反転、コメントを置換、コメントをリセット（ツリーデータは維持され、Undo可能）。</li>
          <li><strong>削除：</strong><strong>このページ</strong>（直後の通知から<strong>元に戻す</strong>可能）、<strong>このページより前</strong>、<strong>このページより後</strong>、<strong>このページ以外</strong>、<strong>すべてリセット</strong>。</li>
          <li><strong>編集モード：</strong><strong>Slide</strong>は盤面を上下左右へ動かすトレイ（Up + gray、Up、Left、Right、Down、Done）を、<strong>Comment</strong>はBlank・Inheritのトレイを開きます。</li>
          <li><strong>ツール</strong>から<a href="./ai.html#pc-finder">パフェ探索</a>と<a href="./replay.html">TETR.IO Replay</a>を開けます。</li>
          <li><strong>FLAGS：</strong><strong>Key page</strong>／<strong>Reference page</strong>、<strong>Lock</strong>、<strong>Rise</strong>、<strong>Mirror flag</strong>を切り替えます。Lockがオンのページでは次ページへ進むときにライン消去を反映します。先頭ページと、Treeで分岐の始まりになるページ（親ノードが直前ページでないページ）はReference pageにできません。</li>
        </ul>`,
      },
      {
        id: 'board-rate',
        title: '盤面の情報と成功率を表示する',
        keywords: '盤面情報 成功率 PC率 カバー率 パフェ 確率 HEIGHT BLOCKS EMPTY MIN NEED 表示する条件 T-SPIN TSD QUAD B2B',
        html: `        <p>盤面を編集しながら、パフェの成功率（PC）と、色付きミノの形を組める確率（COVER）を確認できます。初期状態では表示されません。<a href="./reference.html#settings">ユーザー設定</a>の<strong>編集</strong>タブで、表示したい項目をオンにします。</p>
        ${shot({
          file: 'board-rate.png',
          alt: 'Edit画面の盤面の上端に、盤面情報、PC成功率2行、COVER成功率が表示された状態。PCは4ラインで22.22%、COVERは66.67%。',
          caption: 'すべてのミノ順（*p7）で計算した例。4ラインのパフェ成功率は22.22%、この形を組める確率は66.67%です。',
        })}
        <div class="table-wrap">
          <table>
            <thead><tr><th>設定</th><th>盤面の上端に出る内容</th></tr></thead>
            <tbody>
              <tr><td><strong>盤面情報を表示</strong></td><td>高さ（HEIGHT）・ブロック数（BLOCKS）・空きマス数（EMPTY）。<code>4n</code>は空きマス数が4の倍数、<code>MIN 4L</code>はマス数の上で最少4ラインのパフェが可能という意味です。</td></tr>
              <tr><td><strong>PC成功率を表示</strong></td><td>今の盤面からパフェできる確率。<a href="./ai.html#pc-finder">PC Finder</a>のキューと設定で計算します。</td></tr>
              <tr><td><strong>COVER成功率を表示</strong></td><td>現在のページの色付きミノを組める確率。<a href="./ai.html#cover">Cover</a>のキューと設定で計算します。</td></tr>
            </tbody>
          </table>
        </div>
        <ul>
          <li><strong>タップで探索：</strong>成功率をタップすると、そのライン数と条件をSOLVEにセットして探索します。解や、組めないミノ順をすぐに確認できます。</li>
          <li><strong>条件ごとに比べる：</strong>スイッチの下の<strong>表示する条件</strong>で、<strong>SOLVEの設定</strong>・<strong>条件なし</strong>・<strong>T-SPIN</strong>・<strong>TSS</strong>・<strong>TSD</strong>・<strong>TST</strong>・<strong>QUAD</strong>・<strong>B2B</strong>から選びます。複数選ぶと1行ずつ表示します。計算時間も条件の数だけ増えます。</li>
          <li><strong>パフェのライン数：</strong>SOLVEの<strong>Lines</strong>を上限に、マス数の上で可能な最大のライン数を使います。最少ライン数が違うときは、その成功率も並べます。最大のライン数にキューのミノが足りないときは、最少ライン数だけを表示します。</li>
          <li><strong>右側の細い文字：</strong>計算に使ったキューと、初期値から変えた設定です。</li>
          <li><strong>数値以外の表示：</strong>ミノ順が1通りなら<code>OK</code>か<code>NG</code>です。<code>NEED 10</code>はキューにミノが10個必要、<code>—</code>は計算の対象外（色付きミノがないときのCOVERなど）という意味です。</li>
        </ul>`,
      },
      {
        id: 'pages-comments',
        title: 'ページとコメントを管理する',
        keywords: 'ページ移動 サムネイル Thumbnails 途中追加 Undo Redo コメント ページローテーション 先頭ページ',
        html: `        <div class="cards">
          <div class="card"><h3>前後へ移動</h3><p>下部の左右ボタンで移動します。長押しすると最初または最後のページへジャンプします。</p></div>
          <div class="card"><h3>サムネイル一覧</h3><p>ReaderとEditで下部のページ表示（例: <strong>4 / 16</strong>）またはメニューの<strong>Thumbnails</strong>を押すと全ページ一覧が開きます。ツリー管理がオンのときは分岐ごとに段を分けて並びます。ページが1枚だけのときは開きません。</p></div>
          <div class="card"><h3>途中へ追加</h3><p>次ページがある状態でも <strong>+</strong> や <strong>INSERT</strong> を使え、現在ページと次ページの間に挿入されます。</p></div>
          <div class="card"><h3>Undo / Redo</h3><p>下部のUndo/Redoで直前の編集を戻せます。INPUTでキューを操作しているときはミノ1個分の操作がまとまり、画面モードをまたぐ編集でも履歴が維持されます。</p></div>
          <div class="card"><h3>コメント</h3><p>盤面下の欄へ説明や <code>#Q=</code> キューを書けます。Listで全ページを見ながら編集したり、UTILSで一括置換できます。</p></div>
          <div class="card"><h3>最大ページ数</h3><p>ユーザー設定の<strong>最大ページ数</strong>を設定すると、ページ追加で上限を超えたとき先頭側の古いページから自動で削除されます（現在ページ以降は残ります。0は無制限）。</p></div>
        </div>
        <div class="callout warn">
          <span class="callout-title">先頭ページの情報</span>
          色の設定など一部の情報はテト譜全体に適用されます。並べ替えや削除で先頭ページが入れ替わっても、これらの情報は自動で引き継がれます。
        </div>`,
      },
    ],
  },

  // =========================================================================
  // 3. INPUT (input.html)
  // =========================================================================
  {
    slug: 'input',
    title: 'INPUTモード（実戦操作・練習）',
    navTitle: 'INPUTモード',
    kicker: '実戦シミュレーション',
    color: '#a855f7',
    lead: 'HOLD・NEXTキューを実戦と同じ感覚で操作し、B2B/COMBO・せり上がり・∞ 7bag・7bag gray・ステート保存ピンと共有URLを活用できます。',
    description: 'Fumen Mobile ForkのINPUTモードの使い方。HOLD/NEXT、キュー編集、B2B/COMBO、せり上がりゲージ、∞ 7bag、7bag gray、INPUTウィンドウと共有URL。',
    ogImage: 'input.png',
    ogImageAlt: 'Fumen Mobile ForkのINPUT画面',
    keywords: 'INPUT HOLD NEXT キュー #Q= B2B COMBO Surge せり上がり ガベージ 7bag gray 保存ピン RESET Share 共有URL',
    sections: [
      {
        id: 'input-overview',
        title: 'INPUT画面の見方と基本操作',
        keywords: 'AIガイド HOLD NEXT B2B COMBO せり上がりゲージ TETR.IO 7bag RESET ピン',
        html: `${shot({
          file: 'input.png',
          alt: 'PCのINPUT画面。左にAIガイド、HOLD、B2B・COMBO、盤面の左端にせり上がりゲージ、右にNEXT、∞ 7bagと7bag gray、SOLVE、RESETと保存ピン、Back to Editのボタンがあり、盤面右側にAIガイドの推奨位置が点線枠で表示されています。',
          caption: 'INPUT画面。番号をクリックまたはホバーすると各エリアの役割を確認できます。',
          pins: [
            { id: 1, x: 28.5, y: 8.5, label: 'AIガイド & エンジン切替', desc: '最善手を盤面に点線表示（タップでそのまま配置）' },
            { id: 2, x: 28.5, y: 24, label: 'HOLD & B2B / COMBO', desc: 'クリックでINPUTウィンドウの該当タブを開く' },
            { id: 3, x: 40, y: 55, label: 'せり上がりゲージ', desc: '待機中の攻撃段数を表示（クリックで編集）' },
            { id: 4, x: 71.8, y: 20, label: 'NEXT', desc: 'クリックでINPUTウィンドウのピースキュータブを開く' },
            { id: 5, x: 71.8, y: 71, label: '∞ 7bag・7bag gray', desc: 'ランダムなキューの自動補充と、7個ごとのグレー化' },
            { id: 6, x: 71.8, y: 82.5, label: '保存ピン・RESET', desc: 'ステートの一時記憶と、盤面リセット' },
          ],
        })}
        <ul>
          <li><strong>開始方法：</strong>Editの操作レールにある<strong>INPUT</strong>を選びます。キューのCURRENTを操作し、ハードドロップすると次のページへ進んで次のCURRENTが出現します。</li>
          <li><strong>Hold：</strong>CURRENTとHOLDを入れ替えます。NEXTとCURRENTを使い切った後でも、HOLDに残ったミノを取り出して置けます。</li>
          <li><strong>HOLD / NEXTの操作：</strong>タップ／クリックすると<a href="#input-window">INPUTウィンドウ</a>の<strong>ピースキュー</strong>タブが開きます。長押しすると、クリップボードの <code>#Q=</code> キューをモーダルを開かずそのまま反映できます（通常のコメントがあるページでは既存コメントを保護します）。</li>
          <li><strong>Replayボタン：</strong><a href="./replay.html">TETR.IO Replay</a>でリプレイを読み込んでいる間は、NEXTの上に<strong>Replay / TETR.IO</strong>ボタンが表示され、そのリプレイへ戻れます。</li>
          <li><strong>AIガイド：</strong>HOLDの上のボタンでオン／オフを切り替えます。詳しくは<a href="./ai.html#ai-guide">INPUTのAIガイド</a>を参照してください。</li>
        </ul>`,
      },
      {
        id: 'input-stats-garbage',
        title: 'B2B・COMBOとせり上がりゲージ',
        keywords: 'B2B COMBO Surge TSS TSD TST MINI SPIN ALL CLEAR せり上がり ゲージ 相殺',
        html: `        <ul>
          <li><strong>消去名・B2B・COMBO：</strong>HOLDの下に、直前のライン消去やSpin（<code>SINGLE</code>〜<code>QUAD</code>、<code>TSS</code> / <code>TSD</code> / <code>TST</code>、<code>MINI</code>、<code>SPIN</code>、<code>ALL CLEAR</code> など）と、現在のB2B・COMBOを表示します。連鎖中は緑色で強調されます。</li>
          <li><strong>キックテーブルによるルールの違い：</strong>
            <ul>
              <li><strong>SRS+：</strong>B2Bを連鎖数で数え（表示は連鎖数−1）、Surgeがチャージされると⚡が表示されます。All-Mini+ に対応します。</li>
              <li><strong>SRS：</strong>T-Spinを判定し、B2Bは0か1（ON/OFF）で管理されます。</li>
              <li><strong>クラシック：</strong>Spin判定とB2Bはありません。</li>
            </ul>
          </li>
          <li><strong>せり上がりゲージ：</strong>盤面左端に表示され、これからせり上がる攻撃段数を確認できます。クリックするとINPUTウィンドウの<strong>せり上がり</strong>タブが開きます。攻撃・相殺・せり上がりは、キックテーブルによらずTETR.IOの方式で計算します。</li>
        </ul>`,
      },
      {
        id: 'bag-and-pin',
        title: '∞ 7bag・7bag gray・ステート保存ピン',
        keywords: '∞ 7bag 7bag gray RESET ステート保存 ピン 練習',
        html: `        <div class="cards">
          <div class="card"><h3>∞ 7bag</h3><p>ランダムな7種1組のキューを自動で補充し続けます。テンプレや掘りの反復練習に便利です。通常のコメントがあるページでオンにすると、コメントはランダムキューに置き換わります。</p></div>
          <div class="card"><h3>7bag gray</h3><p>∞ 7bagがオンのときだけ切り替えられます。7個ごとにページをまとめ、確定したbagの地形を自動でグレー化します。途中のページから置くと、後続ページを残したまま作業用のページ（ツリー管理がオンのときは分岐）を作って続けます。せり上がりを設定したページでは、7個ごとのまとめは行いません。</p></div>
          <div class="card"><h3>RESET</h3><p>現在ページの盤面とCURRENTを消去します。∞ 7bagオフ時はキュー（<code>#Q=</code>コメント）も消え、オン時は新しいランダムキューで始め直します。保存ピンで記憶したステートがあれば、その状態へ戻します。</p></div>
          <div class="card"><h3>ステート保存ピン</h3><p>RESET横のピンを押すと、現在の盤面・キュー・統計・せり上がりを一時的に記憶します（∞ 7bagオン時、RESETではキューだけ引き直します）。もう一度押すと上書き、長押しで解除します。記憶は再読み込みや別のテト譜の読み込みで消えます。</p></div>
        </div>`,
      },
      {
        id: 'input-window',
        title: 'INPUTウィンドウと状態の共有URL',
        keywords: 'INPUTウィンドウ ピースキュー B2B COMBO せり上がり 区間 Share 共有URL 自動保存',
        html: `        <p>HOLD・NEXT、B2B・COMBO、せり上がりゲージのいずれかを選ぶと、対応するタブが開いた状態でINPUTウィンドウが表示されます。</p>
        ${shot({
          file: 'input-window.png',
          alt: 'INPUTウィンドウのせり上がりタブ。右上にShare、その下にピースキュー、B2B / COMBO、せり上がりのタブがあり、区間ごとの段数と穴の列、区間を追加、すべて消去、合計段数が並んでいます。',
          caption: 'INPUTウィンドウ（せり上がりタブ）。上部のタブで3つの設定を切り替え、右上のShareで現在のINPUT状態を共有できます。',
        })}
        <div class="table-wrap">
          <table>
            <thead><tr><th>タブ</th><th>できること</th></tr></thead>
            <tbody>
              <tr><td><strong>ピースキュー</strong></td><td>HOLD・CURRENT・NEXTを枠ごと、または<strong>#Q=</strong>切替でテキスト形式のまま編集します。<strong>#Q=</strong>モードではカーソル位置に合わせてミノボタンで入力・上書きできます。<strong>Paste</strong>・<strong>Copy</strong>でクリップボードとやり取りでき、タブを離れるか閉じるときにページコメントへ保存されます。閉じるときCURRENTが空ならNEXT先頭がCURRENTへ移ります。</td></tr>
              <tr><td><strong>B2B / COMBO</strong></td><td>B2BとCOMBOの連鎖数（chain）を入力します。SRS+では任意の数、SRSでは0か1を入力でき、クラシックではB2Bを入力できません。変更は1回のUndoで戻せます。</td></tr>
              <tr><td><strong>せり上がり</strong></td><td>1つの区間が1回分の攻撃です（最大10区間・各1〜20段）。区間ごとに段数と穴の列（固定またはランダム）を設定し、<strong>区間を追加</strong>・<strong>すべて消去</strong>で増減します。ラインを消さずにミノを置くたびに下の区間から順にせり上がり（既定で1回最大8段）、ラインを消したときはせり上がらず、攻撃量の分だけ相殺します。</td></tr>
            </tbody>
          </table>
        </div>
        <div class="callout ok">
          <span class="callout-title">Share：INPUT状態をそのままURLで共有</span>
          右上の<strong>Share</strong>を押すと、現在の盤面・キュー・せり上がり・B2B／COMBO・ルールを1ページの共有URLとしてコピーします。受け取った相手がURLを開くと、EditのINPUT画面で同じ状態から続きを操作できます。共有機能対応ブラウザでは隣のアイコンから直接共有でき、キー設定の<strong>INPUT状態の共有URLをコピー</strong>にも割り当て可能です。コメントが長すぎるページは共有できません。
        </div>
        <ul>
          <li><strong>自動保存：</strong>INPUTの状態はブラウザ内の自動保存にも含まれ、再読み込みしても続きから再開できます。</li>
          <li>送信元と自分のキックテーブル設定が違う場合は通知が表示されます（自分の設定は自動で変更されません）。</li>
        </ul>`,
      },
    ],
  },

  // =========================================================================
  // 4. LIST / TREE / SIDE PANEL (tree.html)
  // =========================================================================
  {
    slug: 'tree',
    title: 'List・Tree・PCサイドパネル',
    navTitle: 'List・Tree・サイドパネル',
    kicker: 'ページと分岐の整理',
    color: '#22c55e',
    lead: '全ページを一覧で見渡すList、手順を分岐管理するTree、Editの横に並べて使えるPCサイドパネルの操作方法を解説します。',
    description: 'Fumen Mobile ForkのList画面、Tree画面（分岐・レーン並べ替え・移動削除範囲）、PCサイドパネルの使い方。',
    ogImage: 'tree-view.png',
    ogImageAlt: 'Fumen Mobile ForkのTree画面',
    keywords: 'List Tree 分岐 ツリー管理 レーン 並べ替え ノード 移動 削除 配下 #TREE= サイドパネル ズーム',
    sections: [
      {
        id: 'list-view',
        title: 'Listで全ページを整理する',
        keywords: 'List カード 並べ替え コメント置換 表示設定 上部の空白行を省略 ズーム',
        html: `        <p>下部バー左端の<strong>List</strong>から開きます。</p>
        ${shot({
          file: 'list-view.png',
          alt: 'PCのList画面。7ページの盤面とコメントがカード形式で横に並び、下部バーにField・List・Treeの切り替え、UTILS、Import、Export、設定、メニューのボタンがあります。',
          caption: 'List画面。盤面とコメントを一覧で見渡し、並べ替えや一括操作を行えます。',
        })}
        <ol class="steps">
          <li>カードを1回選ぶとアクティブになり、アクティブなカードをもう一度選ぶとそのページのEditへ移動します（<strong>#ページ番号</strong>からも移動可能）。</li>
          <li>カードをドラッグ（タッチでは長押しから）してページ順を並べ替えます（ツリー管理がオンのときは並べ替え無効）。</li>
          <li>コメント欄はその場で直接編集でき、同じカードへの連続入力はUndoでまとめて戻せます。</li>
          <li>下部バーの<strong>UTILS</strong>から、Listを離れずに反転・グレー化・クリア・全ページコメント置換／リセット・ページ削除・TETR.IO Replayを実行できます。</li>
          <li>右下の<strong>表示設定</strong>で、<strong>上部の空白行を省略</strong>と<strong>ズーム</strong>（100%付近でスナップ、%表示タップで100%に戻す）を調整できます。<kbd>Ctrl</kbd>+ホイールやピンチ操作でも拡大縮小できます。</li>
        </ol>`,
      },
      {
        id: 'tree-view',
        title: 'Treeで手順を分岐管理する',
        keywords: 'Tree 分岐 緑 オレンジ 青 削除 レーン 順番 入れ替え 親ツリー +ボタンでグレー化',
        html: `        <ol class="steps">
          <li>下部バーの<strong>Tree</strong>を選ぶ（幅の狭いEditでは<strong>List</strong>ボタンを長押し）。</li>
          <li>「ツリー管理はOFFです」と表示されたら、<strong>ツリー管理をONにする</strong>を押す。</li>
          <li>起点にしたいノードに付いている色付きボタンで、続きや分岐を作る。</li>
        </ol>
        ${shot({
          file: 'tree-view.png',
          alt: 'Treeの3ページ目から本線と別の手順に分かれる6ページの例。左下で操作範囲を選べます。',
          caption: 'Tree画面。番号をクリックまたはホバーすると各操作ボタンの位置と役割を確認できます。',
          pins: [
            { id: 1, x: 11, y: 4, label: 'ノード上端の帯', desc: 'ドラッグつまみ・#ページ番号・ページを削除アイコン' },
            { id: 2, x: 11.5, y: 29.5, label: '続き追加（緑）・分岐（オレンジ）', desc: 'クリックで追加、ノードをドラッグして重ねると移動' },
            { id: 3, x: 9, y: 38, label: '複製（青）', desc: 'そのページを複製。ドラッグ中は同じ親からの分岐へ移動' },
            { id: 4, x: 15.8, y: 86, label: '移動/削除スコープ & Undo/Redo', desc: '「ノードのみ」「ノードと配下」「配下のみ」を切り替え' },
            { id: 5, x: 92, y: 82, label: '電球ボタン & 表示設定', desc: '選択ノードから探索／表示設定・+ボタンでグレー化' },
          ],
        })}
        <h3>追加・移動・削除ボタン</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>操作</th><th>クリック</th><th>ノードをドラッグして重ねる</th></tr></thead>
            <tbody>
              <tr><td><span class="dot green"></span>緑の+</td><td>そのノードの直後にページを追加（子があれば最初の子との間に挿入）</td><td>そのノードの次へ移動</td></tr>
              <tr><td><span class="dot orange"></span>オレンジの分岐ボタン</td><td>子を持つノードに表示。そのノードから新しい分岐を追加</td><td>分岐先へ移動</td></tr>
              <tr><td><span class="dot blue"></span>青の複製（ノード下）</td><td>そのページだけを複製し、すぐ下に分岐として追加</td><td>ドラッグ中は青い+になり、同じ親からの分岐として移動</td></tr>
              <tr><td><span class="dot red"></span>「ページを削除」（上端の帯の右）</td><td>「移動/削除」で選んだ範囲を削除（直後の通知から<strong>元に戻す</strong>可能）</td><td>—</td></tr>
            </tbody>
          </table>
        </div>
        <h3>ドラッグ移動と分岐の順番入れ替え</h3>
        <ul>
          <li><strong>ドラッグの開始：</strong>ノード上端の帯をドラッグします（タッチ操作ではカードの長押しからも開始可能）。帯のクリックはノード選択だけでEditへ移動せず、<strong>#ページ番号</strong>、または選択中のノードの本体をもう一度押すとEditへ移動します。</li>
          <li><strong>分岐の順番を入れ替える：</strong>ノードを上下にドラッグすると、同じ分岐点から出ている分岐の間にガイド線が表示されます。線の上で離すと、親子関係を保ったまま分岐の順番だけを入れ替えられます。「ノードのみ」「ノードと配下」では左へたどって最も近い分岐点の分岐を、「配下のみ」ではつかんだノード以降で最初の分岐点の一番上の分岐を動かします。</li>
          <li><strong>移動/削除スコープ：</strong>左下の<strong>移動/削除</strong>チップで<strong>ノードのみ</strong>・<strong>ノードと配下</strong>・<strong>配下のみ</strong>を選びます。「配下のみ」ではノードを残して子孫だけを移動・削除します（緑ボタンは直下の子が1つのとき、または移動先が葉ノードのときに複数サブツリーを順序保持のまま移動可能）。</li>
          <li><strong>親ツリー追加：</strong>点線の+カードで独立した別ルートを作成できます。別セットや別巡目を同じテト譜で整理したいときに使います。ノードをこのカードへドラッグすると、独立したルートにできます。</li>
          <li><strong>削除の保護と解除：</strong>すべてのページが消える削除はできません（「配下のみ」では子のないノードを削除・移動できません）。<strong>表示設定</strong>の<strong>ツリー管理</strong>をオフにすると、確認のうえでツリー構造を削除します。オフにしたあともUndoで復元できます。</li>
          <li><strong>表示設定：</strong>右下のボタンで、<strong>ツリー管理</strong>、上部の空白行の省略、<strong>+ボタンでグレー化</strong>（TreeやEditの+・INSERTで作るページの、ライン消去後のブロックをグレー化）、ズームを切り替えられます。</li>
        </ul>
        <div class="callout danger">
          <span class="callout-title">重要：ツリーデータの保存形式（#TREE=）</span>
          書き出したテト譜では、ツリー構造が1ページ目のコメント末尾に <code>#TREE=...</code> として保存されます（アプリ内のコメント欄には表示されません）。他のツールで編集するときは、この文字列を削除・変更しないでください。ツリーが大きすぎて保存しきれないときは警告が表示されます。
        </div>`,
      },
      {
        id: 'side-panel',
        title: 'PCのサイドパネルを使う',
        keywords: 'サイドパネル PC 1024px 幅 区切り線 ダブルクリック Listタブ Treeタブ',
        html: `        <p>PCではEditを開いたまま左側にListまたはTreeを表示でき、分岐や全体を見ながら盤面を編集できます。</p>
        ${shot({
          file: 'editor-side-panel.png',
          alt: '左のTreeで選んだ1ページ目を右のEditに表示した状態。',
          caption: 'PCサイドパネル（Treeタブ）。左でノードを選び、右のEditでそのまま編集できます。',
        })}
        <ol class="steps">
          <li>画面最上部の <strong>サイドパネルを表示</strong> を選ぶ。</li>
          <li><strong>List</strong> または <strong>Tree</strong> タブを選ぶ（ツリー管理がオフなら、Treeタブの<strong>ツリー管理をONにする</strong>を押す）。</li>
          <li>カードやノードを選ぶと右側のEditへ即座に同期し、コメントも相互に反映されます。</li>
        </ol>
        <ul>
          <li><strong>幅の変更：</strong>パネル右端の区切り線をドラッグします。区切り線をダブルクリックすると自動幅へ戻ります。</li>
          <li><strong>パネル内コントロール：</strong>左下にUndo/Redo（Treeタブでは移動/削除チップも）、右下に表示設定（ツリー管理がオンのTreeタブでは電球ボタンも）があります。</li>
          <li><strong>表示条件：</strong>画面幅が1024px未満になると自動で隠れ、幅を戻すと再表示されます。</li>
        </ul>`,
      },
    ],
  },

  // =========================================================================
  // 5. AI (ai.html)
  // =========================================================================
  {
    slug: 'ai',
    title: 'SOLVE — AI・PC Finder・Cover',
    navTitle: 'SOLVE / AI',
    kicker: '手順の探索',
    color: '#3b82f6',
    lead: '次の一手を選ぶならAI、全消しを狙うならPC Finder、決めた形を組めるか調べるならCoverを使います。',
    description: 'SOLVEでAIの候補を比較し、パフェの手順やセットアップの成功率を調べる方法。INPUTのAIガイドも解説します。',
    ogImage: 'cold-clear.png',
    ogImageAlt: 'Fumen Mobile ForkのSOLVEのAIタブ',
    keywords: 'Cold Clear Sold Slear 連続探索 分岐探索 スコア取得 AIガイド 評価戦略 探索量 思考時間 Speculate +1bag',
    sections: [
      {
        id: 'solve',
        title: 'SOLVEで何を調べる？',
        keywords: '電球 パフェ 全消し 確率 セットアップ 組める キュー 記法',
        html: `        <p>Editで調べたいページを表示し、右の<strong>SOLVE</strong>を押します。画面が狭いときは電球のアイコンが目印です。</p>
        <div class="cards">
          <div class="card"><h3><a href="#ai-searches">AI →</a></h3><p>この先どう積む？　キューに沿った手順を見たり、自分の一手を評価したりします。</p></div>
          <div class="card"><h3><a href="#pc-finder">PC Finder →</a></h3><p>このミノ順で全消しできる？　空きマスを埋める配置を探します。</p></div>
          <div class="card"><h3><a href="#cover">Cover →</a></h3><p>この形はどのミノ順で組める？　用意した候補を同じ条件で比べます。</p></div>
        </div>
        <h3>Queueの読み方</h3>
        <p><code>#Q=[T](I)LO</code> はHOLDがT、CURRENTがI、NEXTがL、Oの順です。1枠ずつ直すなら<strong>スロット</strong>、まとめて入力するなら<strong>クイズ (#Q=)</strong>を選びます。</p>
        <p><strong>パターン (*p7)</strong>では、<code>[IOT]p2</code> は異なる2個を順に選ぶ6通り、<code>*p7</code> は7種の並べ方5,040通りです。AIの<strong>ランダム生成</strong>はその中の1通りを引き、HOLDを残してCURRENTとNEXTに入れます。全通りの成功率はPC FinderかCoverで調べます。</p>
        <p class="note">別ページの手入力を引き継いだという表示が出たら、起点を確認します。今のページのキューで調べるときは<strong>このページに合わせる</strong>を選びます。</p>`,
      },
      {
        id: 'pc-finder',
        title: 'PC Finderでパフェを探す',
        keywords: 'パーフェクトクリア PC率 最小解 最小解集合 Lines 全消し プリセット 個別選択',
        html: `        <ol class="steps">
          <li><a href="../index.html#/edit?d=${samples.pc}" target="_blank" rel="noopener">左に2列空いた盤面を開く ↗</a>。<strong>SOLVE → PC Finder</strong>を選びます。UTILSの<strong>パフェ探索</strong>からも開けます。</li>
          <li><strong>Lines</strong>を4にして、パターン欄を <code>OO</code> に書き換えます。空きは8マスなので、必要なミノは2個です。</li>
          <li><strong>探索する</strong>を押し、「PC 可能」「成功 1」を確認します。解の図を押すと手順を確認できます。</li>
          <li>一覧の全件が取り込み対象です。一部だけ残すときは<strong>個別選択</strong>に切り替えて解を選びます。完成図だけならそのまま、1手ずつ見たいときは<strong>取り込みオプション → 途中経過も含める</strong>をオンにして<strong>取り込む</strong>を押します。</li>
        </ol>
        ${shot({
          file: 'pc-finder.png',
          alt: 'OOの探索結果。左2列を埋める解が1件あり、全件が取り込み対象になっている。',
          caption: '図を押すとプレビュー。一部の解だけを取り込むときは「個別選択」に切り替えます。',
        })}
        <p><strong>探索できないとき</strong>は、Linesより上のブロックと、消えていない完成行を確認します。範囲内の空きマスは4の倍数にします。キックテーブルは<a href="./reference.html#settings">設定</a>でSRSかSRS+を選びます。</p>
        <p>複数のミノ順で試すときは、成功・失敗と<strong>未判定</strong>を区別します。パターンで探索するときは、探索前に<strong>最小解集合を探索</strong>をオンにすると、解一覧に<strong>最小解</strong>フィルタが出ます。成功したミノ順をすべてカバーする少数の解に絞り込めます。時間内に最小と確認できなかった場合は、さらに少ない組み合わせがあり得ます。</p>
        <p id="presets"><strong>プリセット：</strong>よく使う条件は<strong>＋ 現在の条件を保存</strong>で12件まで残せます。パターンで入力しているときは、パターンと初期HOLDも一緒に保存します。保存した条件は押すと呼び出せ、<strong>整理</strong>で削除できます。Coverにも同じ機能があり、プリセットは別々に保存されます。</p>
        <p>盤面を編集しながら成功率を見たいときは、<a href="./edit.html#board-rate">盤面の上端に成功率を表示</a>できます。</p>`,
      },
      {
        id: 'cover',
        title: 'Coverでセットアップの成功率を比べる',
        keywords: 'カバー率 地形 テンプレ 組めない Mirror Condition 現在のページ Multi-page Congruent 割り方 Minimal 飛びブロック 分かれたミノ プリセット',
        html: `        <ol class="steps">
          <li><a href="../index.html#/edit?d=${samples.cover}" target="_blank" rel="noopener">Oを横に2個並べた完成図を開く ↗</a>。<strong>SOLVE → Cover</strong>を選びます。</li>
          <li>Sourceが<strong>現在のページ</strong>であることを確認します。グレーが土台、色付きのマスがこれから置くミノです。</li>
          <li>パターン欄に <code>OO</code> を入力し、<strong>探索する</strong>を押します。「組める」と出たら、候補を押して2手を確認します。</li>
        </ol>
        ${shot({
          file: 'cover-finder.png',
          alt: 'Coverで1ページ目の完成図をOOで探索し、2手で組めると判定された結果。',
          caption: 'この例は1通り中1通り成功。ほかのミノ順も試すには「条件を編集」でパターンを変えます。',
        })}
        <h3>複数の候補を比べる</h3>
        <p>同じグレーの土台に色で描いた完成図を複数ページで比べるときは、Sourceを<strong>Multi-page</strong>にします。<strong>全ページ</strong>をオフにすると、<strong>開始</strong>と<strong>終了</strong>のページで範囲を絞れます。</p>
        <p>左右対称の土台では<strong>Mirror</strong>をオンにすると、反転した形も一緒に調べ、<strong>Normal</strong>と<strong>Mirror</strong>の成功率も分けて表示します。<strong>Condition</strong>でT-SpinやQuadを選ぶと、形を組む途中でその消去をした場合だけ成功になります。</p>
        <h3 id="split-pieces">消える行をまたぐミノ（飛びブロック）</h3>
        <p>途中でラインを消してから置いたミノは、完成図では消えた行をはさんで上下に分かれます。分かれた形のまま、1つのミノの色で描いてください。間の行が完成図でそろっていれば1つのミノとして読み取り、置けるかどうかとスピンをライン消去後の盤面で判定します。</p>
        <p><a href="../index.html#/edit?d=${samples.split}" target="_blank" rel="noopener">Tが上下に分かれた完成図を開く ↗</a>。パターン欄に <code>LT</code> を入力して探索し、候補を押すと、Lで1ライン消したあとにTで2ライン消す（TSD）手順を確認できます。</p>
        <h3>形だけで組み方を探す（Congruent）</h3>
        <p>色のマスがミノの形に分かれない場合や、分け方が複数ある場合は、Sourceを<strong>Congruent</strong>にします。色のマスの形だけを見て、その形をミノで割る組み方を、消える行をまたぐものも含めてすべて調べます。</p>
        <ol class="steps">
          <li><a href="../index.html#/edit?d=${samples.congruent}" target="_blank" rel="noopener">4×4の形を開く ↗</a>。<strong>SOLVE → Cover</strong>でSourceを<strong>Congruent</strong>にします。</li>
          <li>パターン欄に <code>*p4</code> を入力し、<strong>探索する</strong>を押します。</li>
          <li>結果には、指定したミノ順で組める割り方だけが<strong>#1</strong>から番号順に並びます。カードを押すと組む手順を確認できます。</li>
        </ol>
        ${shot({
          file: 'cover-congruent.png',
          alt: 'Congruentで4×4の形を*p4で探索し、組める割り方24件が#1から並んだ結果。',
          caption: '組める割り方は24件。Minimalで、成功するミノ順をすべてカバーする最も少ない組み合わせに絞れます。',
        })}
        <p><strong>Minimal</strong>を押すと、成功するミノ順をすべてカバーできる最も少ない割り方の組み合わせだけを表示します。<strong>Minimal を選択</strong>でその割り方をまとめて取り込み対象にできます。</p>
        <p>全体の成功率はどれか1つでも組めたミノ順の割合です。同じミノ順で複数の候補が組めても1回と数えます。どの候補でも組めないミノ順をコピーして、別の形を探してみましょう。</p>
        <div class="callout info"><strong>PC Finder・Coverの取り込み</strong><br>Treeがオフのときは、取り込む結果を起点の直後へ並べます（<strong>個別選択</strong>では選んだ順）。どの結果も起点の盤面から始まります。<a href="./tree.html#tree-view">Tree</a>がオンのときは、完成図だけなら同じレーンに並べ、<strong>分岐として取り込む</strong>をオンにすると起点からの分岐にします。<strong>途中経過も含める</strong>では、結果ごとに起点から分岐します。起点が変わったら元のページに戻るか、もう一度探索します。</div>`,
      },
      {
        id: 'ai-engines',
        title: '2つのAIエンジンの使い分け',
        keywords: 'Cold Clear Sold Slear 比較 違い SRS SRS+ all-spin 180度回転',
        html: `        <p>Editの<strong>SOLVE</strong>（電球）、またはTree・サイドパネルの電球ボタンから<strong>AI</strong>を開きます。<strong>詳細設定</strong>にある<strong>AIエンジン</strong>の選択はINPUTのAIガイドとReplayの解析にも反映されます。</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>項目</th><th>Cold Clear</th><th>Sold Slear 1.4</th></tr></thead>
            <tbody>
              <tr><td><strong>前提ルール</strong></td><td>SRS（T-Spin中心）</td><td>SRS+・180°回転・All-Spin（TETR.IO S2向け）</td></tr>
              <tr><td><strong>推奨キックテーブル</strong></td><td>SRS / SRS+（クラシックでは警告）</td><td>SRS+（それ以外では、提案手に到達できない場合がある旨を警告）</td></tr>
              <tr><td><strong>最低NEXT数</strong></td><td>0個以上</td><td>NEXTが1個以上必要</td></tr>
              <tr><td><strong>計算量の指定</strong></td><td><strong>思考時間</strong>（100ms〜2s）</td><td><strong>探索量</strong>（<strong>標準</strong>＝固定量で毎回同じ手、または100〜2000ms）</td></tr>
              <tr><td><strong>固有設定</strong></td><td>Hold使用・<strong>評価戦略</strong>（Default / Fast）・Speculate</td><td>—（Holdは常に使用）</td></tr>
              <tr><td><strong>上位候補数</strong></td><td>1〜20</td><td>1〜20</td></tr>
            </tbody>
          </table>
        </div>
        <p class="note">キックテーブルが合わないときは、警告の<strong>キックテーブルを変更</strong>から設定を開けます。</p>
        ${shot({
          file: 'cold-clear.png',
          alt: 'スマートフォン幅のSOLVEのAIタブ。連続探索、分岐探索、スコア取得、Queue、思考時間、折りたたまれた詳細設定が表示されています。',
          caption: 'SOLVEのAIタブ。目的の探索を選び、キューと思考時間を確認します。エンジンや細かい設定は「詳細設定」を開いて変えます。',
        })}`,
      },
      {
        id: 'ai-searches',
        title: '3つの探索とキュー入力',
        keywords: '連続探索 分岐探索 スコア取得 Queue HOLD CURRENT NEXT +1bag Clear',
        html: `        <div class="cards">
          <div class="card"><h3>連続探索</h3><p>キューに沿った一連の手順をプレビューします。</p></div>
          <div class="card"><h3>分岐探索</h3><p>上位候補数を指定し、結果から残したい候補を選びます。</p></div>
          <div class="card"><h3>スコア取得</h3><p>CURRENTと同じミノを接地させて評価します。<strong>評価を反映</strong>でページコメントに記録します。</p></div>
        </div>
        <p class="note">探索には、Lockがオン（Mirror・Riseはオフ）で、消去されていない完成ラインがないページが必要です。足りないときはメニューに<strong>キューを設定</strong>・<strong>Lock を ON</strong>ボタンが出ます。モードを選んで<strong>探索する</strong>を押し、結果を確認します。連続・分岐探索は<strong>取り込む</strong>とTreeにページが追加されます。試すだけなら結果を閉じます。</p>

        <h3 id="ai-queue">Queueの入力</h3>
        <ul>
          <li>HOLD・CURRENT・NEXTの欄を選び、<strong>I O T L J S Z</strong> ボタンで入力します。<strong>クイズ (#Q=)</strong>を選ぶとテキスト形式の直接入力に切り替わり、カーソル位置に合わせてミノボタンで入力・上書きできます。CURRENTを変更すると盤面のミノも出し直されます。</li>
          <li><strong>Paste</strong>・<strong>Copy</strong>で <code>#Q=</code> 形式やピース文字列をクリップボードとやり取りできます。</li>
          <li><strong>Clear</strong>は選択中の欄（<strong>#Q=</strong>モードではキュー全体）を消去し、<strong>+1bag</strong>はNEXTへランダムな7種1組を追加します（枠入力ではNEXT欄の選択時）。</li>
          <li><strong>詳細設定</strong>の<strong>B2B</strong>・<strong>Combo</strong>で現在の状態を指定します。入力内容は<strong>閉じる</strong>または探索開始時にページコメントへ保存され、Undoできます。</li>
          <li>通常コメントがあるページでは、<strong>コメントを削除してキューを編集する</strong>か<strong>クリップボードの #Q= でコメントを置き換える</strong>を選びます。</li>
        </ul>`,
      },
      {
        id: 'ai-settings',
        title: '探索設定の目安',
        keywords: 'Hold使用 NEXT 個まで 思考時間 評価戦略 Default Fast Speculate 探索量 上位候補数',
        html: `        <p>Hold使用・NEXTの個数・評価戦略・Speculateは<strong>詳細設定</strong>の中にあります。</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>設定</th><th>意味</th><th>おすすめの目安</th></tr></thead>
            <tbody>
              <tr><td><strong>Hold使用</strong></td><td>探索中にHoldを許可する（Cold Clear）</td><td>実戦に合わせるならオン</td></tr>
              <tr><td><strong>NEXT を N 個まで</strong></td><td>AIへ渡す既知NEXT数を制限する（Cold Clear: 0〜30、Sold Slear: 1〜30）</td><td>見えているNEXTだけで比べたいときに指定</td></tr>
              <tr><td><strong>思考時間</strong></td><td>1手あたりの探索時間を100ms〜2sから選ぶ（Cold Clear）</td><td>まず1s。速さ重視なら短く、精度重視なら長く</td></tr>
              <tr><td><strong>評価戦略</strong></td><td><strong>Default</strong>または<strong>Fast</strong>から選ぶ（Cold Clear）。FastはTスピンより掘りやRENを選びやすい</td><td>通常はDefault</td></tr>
              <tr><td><strong>Speculate</strong></td><td>既知キューより先のピースを推測して探索する（Cold Clear）</td><td>NEXTが短い状況で候補を広げる</td></tr>
              <tr><td><strong>探索量</strong></td><td><strong>標準</strong>（2,048固定で毎回同じ手）または100〜2000msを選ぶ（Sold Slear）</td><td>まず標準</td></tr>
              <tr><td><strong>上位候補数</strong></td><td>分岐探索で残す候補数（1〜20、初期値5）</td><td>増やすほど処理時間と分岐数が増える</td></tr>
            </tbody>
          </table>
        </div>
        <div class="callout warn">
          <span class="callout-title">探索が長いとき</span>
          思考時間・探索量、上位候補数、キュー長を小さくしてください。特に分岐探索は設定の組み合わせで探索数が大きく増えます。なお、初回利用時はWASM読込のためオンライン環境が必要です。
        </div>`,
      },
      {
        id: 'ai-guide',
        title: 'INPUTのAIガイド',
        keywords: 'AIガイド 点線 最善手 タップ配置 待機中 計算中 表示中 キューなし 消去待ち',
        html: `        <p>INPUT画面でHOLDの上にある<strong>AIガイド</strong>をオンにすると、CURRENTの最善手を半透明のブロックと点線枠で盤面にリアルタイム表示します。</p>
        <ul>
          <li><strong>タップでそのまま配置：</strong>表示されたガイドを盤面上でタップ／クリックすると、その位置にCURRENTを置きます。AIがHoldを使う手の場合は自動でHoldしてから配置し、Spinも判定されます。</li>
          <li><strong>再計算のタイミング：</strong>1手置くたびに自動で再計算します。手動でHoldしても、表示中のガイドは固定するまで同じ位置に残ります。</li>
          <li><strong>状態表示：</strong>ボタンのスイッチでオン／オフを示し、オンの間は <strong>待機中</strong>・<strong>計算中…</strong>・<strong>表示中</strong> を表示します。利用できない局面では <strong>キューなし</strong>・<strong>ミノ不一致</strong>・<strong>フラグ非対応</strong>・<strong>NEXT不足</strong>・<strong>消去待ち</strong>・<strong>候補なし</strong>・<strong>プレビュー中</strong>・<strong>AIエラー</strong> などの理由が赤字で出ます。</li>
          <li><strong>エンジン切替：</strong>ボタン下段のエンジン名を押すと切り替えられます（探索中・リプレイ解析中を除く）。</li>
          <li><strong>設定の連動：</strong>SOLVEのAIタブのエンジン・Hold使用・NEXT数・思考時間／探索量などの設定と、ページコメントのB2B・Comboを使って計算します。</li>
        </ul>`,
      },
    ],
  },

  // =========================================================================
  // 6. IMPORT / EXPORT (io.html)
  // =========================================================================
  {
    slug: 'io',
    title: '取り込み・書き出し・共有',
    navTitle: '取り込み・書き出し',
    kicker: 'データ連携・画像出力',
    color: '#f97316',
    lead: 'クリップボード・テキスト・画像ファイルからの取り込み（クロップ調整付き）、共有URLやPNG/GIFプレビュー書き出し、他サイト連携を説明します。',
    description: 'Fumen Mobile Forkの取り込み（クリップボード・画像確認クロップ・テキスト直接入力）と書き出し（共有URL・PNG/GIFプレビュー・tetgram・他サイト連携）。',
    ogImage: 'import-export.png',
    ogImageAlt: 'Fumen Mobile Forkの書き出しモーダル',
    keywords: '取り込み 書き出し クリップボード テキスト 画像認識 クロップ ファイル選択 PNG GIF プレビュー TinyURL tetgram Hard Drop Ctrl+V',
    sections: [
      {
        id: 'import',
        title: 'データを取り込む（クリップボード・画像・テキスト）',
        keywords: '取り込み 置き換え 末尾に追加 クリップボードから 画像を確認して取り込む テキストから ペースト Ctrl+V',
        html: `        <p>Editの操作レールの取り込みボタン（↓）、List・Treeの下部バー、またはメニューから<strong>取り込み</strong>モーダルを開けます。</p>
        ${shot({
          file: 'import-modal.png',
          alt: '取り込みモーダル。上部に置き換え・末尾に追加の取り込み方法切替があり、クリップボードから、画像を確認して取り込む（クリップボード・ファイルを選択）、テキストからの各セクションが並んでいます。',
          caption: '取り込みモーダル。上部の切替で「置き換え」か「末尾に追加」を選び、クリップボード・画像・テキストから取り込めます。',
        })}
        <ul>
          <li><strong>取り込み方法の切替：</strong>モーダル上部で<strong>置き換え</strong>（全ページを置き換え）または<strong>末尾に追加</strong>（現在データの末尾へ追加）を選びます。</li>
          <li><strong>クリップボードから：</strong>クリップボード内のテト譜・URL・tetgram raw・テキスト盤面・盤面画像を自動判定してすぐ取り込みます。</li>
          <li><strong>画像を確認して取り込む：</strong><strong>クリップボード</strong>または<strong>ファイルを選択</strong>から、<a href="#image-import">画像取り込みの確認</a>モーダルを開いて枠や認識結果を確認しながら取り込めます。</li>
          <li><strong>テキストから：</strong>クリップボード読み取り権限がなくても、入力欄へテト譜・URL・tetgram raw・20×10盤面を直接貼り付けて取り込めます。</li>
          <li><strong>どこでも貼り付け（PC）：</strong>Edit・Reader・List・Tree画面で <kbd>Ctrl</kbd>+<kbd>V</kbd>（Macは <kbd>⌘</kbd>+<kbd>V</kbd>）を押すと、短押しで末尾に追加、500ms以上の長押しで全ページを置き換えます。Edit画面で <code>#Q=</code> キューを貼ると、現在ページのキューに反映します。取り込みモーダルを開いている間に貼り付けると、テキストなら入力欄へ、画像なら画像取り込みの確認モーダルへそのまま入ります。</li>
        </ul>`,
      },
      {
        id: 'image-import',
        title: '盤面画像を確認・調整して取り込む',
        keywords: '画像取り込みの確認 自動検出 手動調整 クロップ グリッド 認識プレビュー 行数 微調整 正方形 小さい色マーカー ファイル選択',
        html: `        <p>スクリーンショットに余白やUIが写り込んでいる場合でも、<strong>画像取り込みの確認</strong>モーダルで盤面の位置と認識結果をリアルタイムに見ながら取り込めます。</p>
        ${shot({
          file: 'image-import.png',
          alt: '画像取り込みの確認モーダル。自動検出（5行）の10列グリッド枠付きの盤面画像、右側に認識プレビュー、下部に行数と自動検出・正方形・ファイル選択、折りたたみの微調整、置き換え・末尾に追加ボタンが並んでいます。',
          caption: '画像取り込みの確認モーダル。10列のグリッド枠と認識プレビューを見比べながら微調整できます。',
        })}
        <ol class="steps">
          <li>取り込みモーダルの<strong>画像を確認して取り込む</strong>から<strong>クリップボード</strong>または<strong>ファイルを選択</strong>を選ぶ（モーダル内で<strong>ファイル選択</strong>から別の画像へ差し替えることも可能）。</li>
          <li>10列の盤面が自動で検出され、枠と<strong>認識プレビュー</strong>が表示される（検出できないときは手動調整用の枠になる）。</li>
          <li>ズレがある場合は、画像上の枠・辺・四隅をドラッグするか、下部の<strong>行数</strong>と折りたたみの<strong>微調整</strong>（位置・幅・高さ）で合わせる。</li>
          <li><strong>自動検出</strong>で初期検出へ戻し、<strong>正方形</strong>で1マスを1:1比率へスナップできる。ガイド点などの小さい印までブロックになってしまうときは、<strong>微調整</strong>内の<strong>小さい色マーカーもブロックとして取り込む</strong>（初期状態はオン）をオフにする。</li>
          <li>認識プレビューを確認し、<strong>置き換え</strong>または<strong>末尾に追加</strong>で確定する。</li>
        </ol>
        <div class="callout info">
          <span class="callout-title">うまく認識させるコツ</span>
          盤面の4隅がはっきり写った画像が最も安定します。20×10全体だけでなく、縦方向が途中までの盤面画像も自動で高さを合わせて読み込めます。
        </div>`,
      },
      {
        id: 'export',
        title: '書き出し・共有・他サイト連携',
        keywords: '書き出し すべて 選択まで URLをコピー テト譜をコピー 他のサイトで開く tetgram raw TinyURL',
        html: `${shot({
          file: 'import-export.png',
          alt: '4ページの書き出し画面。URLとテト譜のコピー、PNG、GIF、オプション、他のサイトで開く項目。',
          caption: '書き出しモーダル。Editの操作レール、List・Treeの下部バー、メニューから開けます。',
        })}
        <ul>
          <li><strong>書き出すページ：</strong>ツリー管理がオンのときは題名の右で<strong>すべて</strong>または<strong>選択まで</strong>（ルートから選択ノードまで）を切り替えられ、モーダル内の全操作に適用されます。</li>
          <li><strong>共有：</strong><strong>URLをコピー</strong>で共有URLを、<strong>テト譜をコピー</strong>でfumen v115データをコピーします。</li>
          <li><strong>画像：</strong><strong>PNG</strong>または<strong>GIF</strong>を選ぶと<a href="#image-preview">画像プレビュー</a>が開きます。折りたたみの<strong>オプション</strong>で<strong>ページ番号を表示</strong>・<strong>コメントを表示</strong>・<strong>GIFの間隔</strong>（100〜10000ms）を設定できます。</li>
          <li><strong>他のサイトで開く：</strong><strong>共有URL</strong>、<strong>連続テト譜エディタ</strong>、<strong>連続テト譜エディタ (LIST)</strong>、<strong>Fumen for mobile</strong>、<strong>Hard Drop</strong>、<strong>tetgram</strong>で開けます。tetgram行の<strong>rawをコピー</strong>を使うとツリー配置ごとtetgram rawデータをコピーできます（tetgramのURLにはツリー配置は含まれません）。</li>
          <li><strong>TinyURLで短縮する：</strong>オンにすると、「他のサイトで開く」のリンクをTinyURL作成ページ経由で開きます（<strong>URLをコピー</strong>は短縮されません）。</li>
        </ul>`,
      },
      {
        id: 'image-preview',
        title: '画像プレビュー（PNG / GIF）',
        keywords: '画像プレビュー PNG GIF 等倍表示 画面に収める Tree List 現在のページ コピー ダウンロード',
        html: `${shot({
          file: 'image-preview.png',
          alt: '画像プレビューモーダル。上部に等倍表示ボタンとプレビュー画像、折りたたみのオプション（PNG・GIF、Tree・List、すべて・選択まで・現在のページ、ページ番号を表示・コメントを表示）、コピーとダウンロードボタン、下部に書き出しに戻る・閉じるがあります。',
          caption: '画像プレビュー。書き出しのPNG・GIF、または各画面のメニューにあるImageから開けます。',
        })}
        <ul>
          <li><strong>ズーム：</strong>右上の<strong>等倍表示</strong>／<strong>画面に収める</strong>ボタン、または画像のタップで表示倍率を切り替えます。</li>
          <li><strong>リアルタイム調整：</strong>折りたたみの<strong>オプション</strong>で、<strong>PNG</strong>／<strong>GIF</strong>、レイアウト（ツリー有効でPNG・すべてのとき<strong>Tree</strong>／<strong>List</strong>）、範囲（<strong>すべて</strong>／<strong>選択まで</strong>〔ツリー有効時〕／<strong>現在のページ</strong>）、<strong>ページ番号を表示</strong>、<strong>コメントを表示</strong>、<strong>GIFの間隔</strong>（GIFのとき）を変えて即時確認できます。</li>
          <li><strong>コピーと保存：</strong><strong>コピー</strong>でPNG画像をクリップボードへコピー、<strong>ダウンロード</strong>でPNGまたはGIFファイルを保存します（GIFはクリップボードコピー非対応）。実行後もプレビューは開いたまま保たれ、<strong>書き出しに戻る</strong>で設定を引き継いで戻れます。</li>
        </ul>`,
      },
      {
        id: 'supported-formats',
        title: '読み込める主な形式',
        keywords: '対応形式 v115 v110 URL tetgram RawData JSON #Q= 盤面画像 テキスト盤面',
        html: `        <ul>
          <li>Fumen Mobile Fork、fumen-for-mobile、連続テト譜エディタ、Hard DropのURL</li>
          <li>fumen v115・v110の文字列</li>
          <li>tetgram RawData JSON</li>
          <li><code>#Q=</code> 形式のキュー文字列（Edit画面）</li>
          <li>盤面画像（クリップボード／画像ファイル）および20×10のテキスト盤面</li>
        </ul>`,
      },
    ],
  },

  // =========================================================================
  // 7. REPLAY (replay.html)
  // =========================================================================
  {
    slug: 'replay',
    title: 'TETR.IO リプレイ解析',
    navTitle: 'TETR.IO リプレイ',
    kicker: '対戦リプレイ振り返り',
    color: '#ef4444',
    lead: 'TETR.IOの対戦リプレイ（.ttrm）をブラウザ上で再現し、ガベージや死因の確認、AIによる全手評価、好きな局面のEdit取り出しができます。',
    description: 'Fumen Mobile ForkのTETR.IO Replay（.ttrm）機能の使い方。再生、タイムライン、ガベージ表示、AI解析とAIゴースト、Editへの取り出し。',
    ogImage: 'replay.png',
    ogImageAlt: 'Fumen Mobile ForkのTETR.IO Replay画面',
    keywords: 'TETR.IO .ttrm リプレイ 再生 タイムライン ガベージ 死因 AI解析 AIゴースト 損失 一致率 この地点をEdit画面で開く',
    sections: [
      {
        id: 'replay-load',
        title: '.ttrmファイルを読み込む',
        keywords: 'ファイルを選択 ドロップ ラウンド 自陣 入替 相手を隠す クリア 対応範囲 8MB',
        html: `        <ol class="steps">
          <li><strong>UTILS → TETR.IO Replay</strong>、またはメニューの<strong>TETR.IO Replay</strong>を選ぶ。</li>
          <li><strong>ファイルを選択</strong>で.ttrmファイルを選ぶ（どの画面でもアプリ上へ.ttrmファイルをドラッグ＆ドロップすればそのままリプレイ画面で開きます）。</li>
          <li>読み込みが終わると、再生できる最初のラウンドの開始地点が表示されるので、▶ で再生します。</li>
        </ol>
        ${shot({
          file: 'replay-select.png',
          alt: 'リプレイの開始地点。上部にラウンドと自陣の選択欄、下部に再生ボタンがあります。',
          caption: '読み込み直後の画面。上部のメニューでラウンドと自陣プレイヤーを切り替えられます。',
        })}
        <ul>
          <li><strong>ラウンドと自陣：</strong>上部のメニューでラウンドと自陣プレイヤーを切り替えます。勝敗表示は選んだ自陣から見た結果です。ラウンドを切り替えると開始地点で一時停止し、自陣を切り替えると同じ時点のまま表示します。選んだ自陣プレイヤーは次回も記憶されます。</li>
          <li><strong>表示切替と終了：</strong>右上の⋮から<strong>相手を隠す</strong>／<strong>相手を表示</strong>で相手盤面を切り替え、上部の<strong>⇄</strong>で自陣と相手を入れ替えます。<strong>クリア</strong>で読み込んだリプレイを破棄します。右上の×で画面を離れてもリプレイは保持され、<strong>UTILS → TETR.IO Replay</strong>やINPUTの<strong>Replay</strong>ボタンで戻れます。</li>
          <li><strong>対応範囲：</strong>2人対戦の.ttrm（リーグ、プライベートルーム）に対応します。1ファイル8MBまで、1ラウンドずつ再生します。再現できないラウンドは「再現不可」と表示され選択できません。</li>
        </ul>`,
      },
      {
        id: 'replay-play',
        title: '再生・タイムライン・ガベージ確認',
        keywords: '手番 速度 タイムライン 錠前 ロック ガベージ 被弾 相殺 死因 その地点へ Space 矢印キー',
        html: `${shot({
          file: 'replay.png',
          alt: '両者の盤面の下にAIの評価グラフとタイムラインが並ぶ再生画面。',
          caption: 'リプレイ再生画面。ガベージゲージと予告行、タイムライン、AI解析グラフをまとめて確認できます。',
        })}
        <ul>
          <li><strong>再生コントロール：</strong>前後ボタンで自陣の手番ごとに「固定する直前の局面」で止まります。再生／一時停止、先頭・末尾、速度（x0.25〜x4）、タイムラインで任意の時点へ移動できます。⋮から先頭・末尾のロックをオンにすると先頭・末尾への誤移動を防げます。</li>
          <li><strong>キーボード操作（PC）：</strong><kbd>←</kbd> / <kbd>→</kbd> で手番送り（押し続けると連続移動）、<kbd>Space</kbd> で再生／一時停止します。</li>
          <li>ラウンド終了時は、続きがあれば<strong>次の試合</strong>で進めます。</li>
          <li><strong>対戦スタッツ：</strong>両者のHOLD・NEXT、B2B・Combo、直前の消去、pps・apm・app・vs・areaを表示します。</li>
          <li><strong>ガベージと死因：</strong>盤面左のゲージに受けた攻撃、盤面下にせり上がる行と穴の位置を表示します。タイムライン上の印は赤が被弾、緑が相殺です。負けたラウンドの終了地点では死因が表示され、原因の攻撃を特定できたときは<strong>その地点へ</strong>で攻撃の時点へ移動できます。</li>
        </ul>`,
      },
      {
        id: 'replay-analysis',
        title: 'AI解析・AIゴーストとEditへの取り出し',
        keywords: 'AI解析 この試合を解析する 手評価グラフ 一致率 平均損失 最大損失 大きく損した手 AIゴースト この地点をEdit画面で開く',
        html: `        <ul>
          <li><strong>ラウンド全体のAI解析：</strong>1手あたりの思考時間（Sold Slearでは探索量）を選んで<strong>この試合を解析する</strong>を押すと、自陣の各手をAIが評価します。見出しのエンジン名からCold ClearとSold Slearを切り替えられます。</li>
          <li><strong>グラフと集計：</strong>グラフの棒が長いほどAI最善手との損失が大きいことを示し、タップやドラッグで手番を移動できます。一致率・平均損失・最大損失・<strong>大きく損した手</strong>一覧も表示されます。</li>
          <li><strong>AIゴースト：</strong><strong>AIゴースト</strong>をオンにすると、自陣の盤面上にAIの最善手が半透明で表示されます（INPUTのAIガイドと共通の設定）。</li>
          <li><strong>Editへ取り出す：</strong>右上の鉛筆（<strong>この地点をEdit画面で開く</strong>）を押すと、現在の局面を現在ページの直後に新しいページとして挿入し、INPUTモードで開きます。HOLD・CURRENT・NEXTはキューコメントへ、B2B・Combo・受けている攻撃は対戦状態として引き継がれ、そのままINPUTで別ルートを試せます。TETR.IOと同じ回転・B2Bルールで続けるには、キックテーブルをSRS+にしてください。</li>
        </ul>
        <p class="note">AI解析の結果は保存されず、共有URLにも含まれません。ラウンド・自陣・解析設定を変えると破棄されます。</p>`,
      },
    ],
  },

  // =========================================================================
  // 8. REFERENCE (reference.html)
  // =========================================================================
  {
    slug: 'reference',
    title: '設定・操作チートシート・困ったとき',
    navTitle: '設定・早見表・FAQ',
    kicker: 'リファレンス',
    color: '#64748b',
    lead: 'ユーザー設定の全項目、長押し・右クリック・キーボードの操作早見表、よくあるトラブルの解決方法をまとめています。',
    description: 'Fumen Mobile Forkのユーザー設定（キックテーブル・ハンドリング・ショートカット）、操作チートシート、トラブルシューティング。',
    ogImage: 'editor.png',
    ogImageAlt: 'Fumen Mobile Forkの操作リファレンス',
    keywords: '設定 キックテーブル クラシック SRS SRS+ ハンドリング DAS ARR DCD SDF ショートカット 長押し 右クリック 困ったとき FAQ',
    sections: [
      {
        id: 'settings',
        title: 'ユーザー設定',
        keywords: '編集 INPUT キー設定 全般 盤面情報 成功率 キックテーブル ゴースト ハンドリング 出現時の先行回転 初期画面 最大ページ数',
        html: `        <p>Reader・Edit・List・Treeの右下の歯車、またはメニューの<strong>Settings</strong>から開き、<strong>保存</strong>で反映します。未保存の変更がある間は、モーダルの外側を押しても閉じません。モーダル上部に<strong>キックテーブル</strong>が常設され、その下に4つのタブが並びます。</p>
        <div class="callout info">
          <span class="callout-title">キックテーブル（クラシック / SRS / SRS+）</span>
          配色・Spin判定・B2Bルール・180°回転の有無がこの設定に従います。<strong>SRS+</strong>はTETR.IO S2ルール（180°回転・All-Mini+・B2B連鎖・Sold Slear）に対応します。
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>タブ</th><th>設定項目</th></tr></thead>
            <tbody>
              <tr><td><strong>編集</strong></td><td><strong>消しゴムのドラッグでSPAWNミノも削除する</strong>、<strong>ドラッグで通過したグレーを変更しない</strong>、<strong>PAINTパレットをミノ画像で表示</strong>、<strong>FLAGSを表示</strong>、<a href="./edit.html#board-rate"><strong>盤面情報を表示</strong>・<strong>PC成功率を表示</strong>・<strong>COVER成功率を表示</strong></a>、<strong>ブロック表面のマーク</strong>、<strong>+ボタンでグレー化</strong></td></tr>
              <tr><td><strong>INPUT</strong></td><td><strong>ゴースト表示</strong>、<strong>ハンドリング</strong>（DAS・ARR・DCD・SDF）、<strong>同時押しの優先</strong>（左右／ソフトドロップ）、<strong>出現時の先行回転</strong>（OFF／HOLD）</td></tr>
              <tr><td><strong>キー設定</strong></td><td><strong>ショートカットラベル表示</strong>、<strong>ピースコントロール</strong>（180°回転はSRS+のみ）、<strong>パレットショートカット</strong>、<strong>編集用ショートカット</strong></td></tr>
              <tr><td><strong>全般</strong></td><td><strong>ページ移動のループ</strong>、<strong>初期画面</strong>（Reader／Edit／List／Tree、<strong>ツリーデータ(#TREE)を含むテト譜はTree画面で開く</strong>）、<strong>最大ページ数</strong></td></tr>
            </tbody>
          </table>
        </div>
        <details class="fold">
          <summary>各項目の詳しい補足を見る</summary>
          <div class="fold-body">
            <ul>
              <li><strong>ハンドリング（DAS・ARR・DCD・SDF）：</strong>PIECEとINPUTでの移動・落下の感度を調整します。ARRを0にすると端まで即移動します。</li>
              <li><strong>出現時の先行回転：</strong>HOLDにすると、回転キー・ボタンを押したまま出現したミノがその向きに回った状態で出現します。</li>
              <li><strong>初期画面：</strong>表示するテト譜がないときは、Readerを選んでいてもEditで開きます。</li>
              <li><strong>キー設定の変更：</strong>対象欄を選んで割り当てたいキーを押します。×ボタンで割り当てをクリアでき、<strong>ショートカットラベル表示</strong>をオンにすると各ボタン右下に割り当てキーが表示されます。</li>
              <li><strong>AIの設定と保存先：</strong>AIエンジンや思考時間などはSOLVEのAIタブで設定します。すべての設定はブラウザ内に保存され、サイトデータを削除すると初期化されます。</li>
            </ul>
          </div>
        </details>`,
      },
      {
        id: 'cheatsheet',
        title: '操作チートシート（長押し・右クリック・キーボード）',
        keywords: 'チートシート 便利な操作 長押し 右クリック キーボード ショートカット メニュー Image Thumbnails Reload',
        html: `        <p>カテゴリで絞り込んで、よく使う短縮操作を素早く確認できます。</p>
        <div class="filter-bar" data-filter-group="cheat-table" role="group" aria-label="操作カテゴリで絞り込む">
          <button type="button" class="filter-chip active" data-filter="all" aria-pressed="true">すべて</button>
          <button type="button" class="filter-chip" data-filter="touch" aria-pressed="false">長押し</button>
          <button type="button" class="filter-chip" data-filter="mouse" aria-pressed="false">右クリック</button>
          <button type="button" class="filter-chip" data-filter="key" aria-pressed="false">キーボード</button>
          <button type="button" class="filter-chip" data-filter="menu" aria-pressed="false">メニュー・トレイ</button>
        </div>
        <div class="table-wrap">
          <table id="cheat-table">
            <thead><tr><th>種別</th><th>操作</th><th>結果</th></tr></thead>
            <tbody>
              <tr data-cat="touch"><td><span class="tag touch">長押し</span></td><td>前・次ページを長押し</td><td>最初・最後のページへ移動</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">長押し</span></td><td>Listボタンを長押し（幅の狭いEdit）</td><td>Treeを開く</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">長押し</span></td><td>PIECEボタンを長押し</td><td>盤面上のSPAWNミノを削除（INPUT中はRESETと同じ）</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">長押し</span></td><td>HOLD・NEXTを長押し（Edit）</td><td>クリップボードの <code>#Q=</code> キューをそのまま貼り付け（通常コメント保護）</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">長押し</span></td><td>色を長押し（PAINT）</td><td>対応ミノをSPAWNしてPIECEへ切り替え</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">長押し</span></td><td>黒を長押し（PAINT）</td><td>盤面全体を空にし、SPAWNミノも消去</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">長押し</span></td><td>灰を長押し（PAINT）</td><td>色付きブロックをすべて灰色にする（空マスはそのまま）</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">長押し</span></td><td>COMPを長押し（PAINT）</td><td>色付きブロックとSPAWNミノだけを消去し、灰色ブロックを残す</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">長押し</span></td><td>INSERT・COPY・CUTを長押し</td><td>INSERT：全ページ置き換え／COPY・CUT：全ページ対象</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">長押し</span></td><td>INPUTの保存ピンを長押し</td><td>保存したリセット用ステートを解除</td></tr>
              <tr data-cat="mouse"><td><span class="tag mouse">右クリック</span></td><td>盤面を右クリック／右ドラッグ</td><td>PAINT・PIECE・SELECT共通で消しゴムとして動作。Fill／Fill row選択時はその範囲を消去</td></tr>
              <tr data-cat="mouse"><td><span class="tag mouse">右クリック</span></td><td>SPAWNミノを右クリック</td><td>ミノを消去してキューの先頭に戻す</td></tr>
              <tr data-cat="mouse"><td><span class="tag mouse">右クリック</span></td><td>選択範囲・パーツプレビューを右クリック</td><td>範囲内を削除して選択を解除（パーツプレビューは配置の取り消しのみ）</td></tr>
              <tr data-cat="key"><td><span class="tag key">キーボード</span></td><td><kbd>Ctrl</kbd>+<kbd>V</kbd>（Macは <kbd>⌘</kbd>+<kbd>V</kbd>）</td><td>短押しで末尾に追加、500ms以上の長押しで全ページ置き換え</td></tr>
              <tr data-cat="key"><td><span class="tag key">キーボード</span></td><td><kbd>B</kbd>（既定）</td><td>SPAWNミノ ⇄ ブロックを相互変換</td></tr>
              <tr data-cat="key"><td><span class="tag key">キーボード</span></td><td><kbd>Esc</kbd></td><td>サムネイル一覧・UTILS・FLAGSを閉じる／SELECT・パーツ・Slideのプレビューを取り消し。それ以外のPIECE・INPUTでは既定でRESET</td></tr>
              <tr data-cat="key"><td><span class="tag key">キーボード</span></td><td><kbd>Delete</kbd>／<kbd>Backspace</kbd>（SELECT）</td><td>選択範囲を削除</td></tr>
              <tr data-cat="key"><td><span class="tag key">キーボード</span></td><td>ショートカットキーを500ms長押し</td><td>対応するボタンの長押しと同じ（<kbd>M</kbd>の長押しは新規テト譜）</td></tr>
              <tr data-cat="key"><td><span class="tag key">キーボード</span></td><td><kbd>←</kbd> / <kbd>→</kbd>・<kbd>Space</kbd>（Replay）</td><td>手番送り・再生／一時停止</td></tr>
              <tr data-cat="key"><td><span class="tag key">キーボード</span></td><td><kbd>Ctrl</kbd>+ホイール（List / Tree）</td><td>表示倍率を拡大・縮小</td></tr>
              <tr data-cat="menu"><td><span class="tag menu">トレイ</span></td><td>選択中のPAINT・SELECTを再タップ</td><td>盤面下の操作トレイを表示／非表示（非表示中はせり上がり行を編集可）</td></tr>
              <tr data-cat="menu"><td><span class="tag menu">メニュー</span></td><td>メニューの<strong>Image</strong>・<strong>Thumbnails</strong></td><td>各画面から画像プレビューを開く／Reader・Editでサムネイル一覧を開く（2ページ以上）</td></tr>
              <tr data-cat="menu"><td><span class="tag menu">メニュー</span></td><td>メニューの<strong>Reload</strong></td><td>アプリを読み込み直す。更新があれば、変更されたファイルだけを取得</td></tr>
            </tbody>
          </table>
        </div>`,
      },
      {
        id: 'trouble',
        title: '困ったとき（FAQ）',
        keywords: 'トラブル エラー 並べ替えられない AI ガイド リプレイ 画像 ツリーが消えた 設定 見え方が違う',
        html: `        <details id="faq-list" class="fold" open>
          <summary>Listでページを並べ替えられない</summary>
          <div class="fold-body">ツリー管理がオンの間は、Listでのドラッグ並べ替えが無効になります。ツリー構造を保ったままTree画面でノードを移動するか、右下の<strong>表示設定</strong>で<strong>ツリー管理</strong>をオフにしてください。</div>
        </details>
        <details id="faq-ai" class="fold">
          <summary>AIを実行できない／AIガイドが表示されない</summary>
          <div class="fold-body">キュー（<code>#Q=</code>）が設定されているか、ページのLockがオン（Mirror・Riseはオフ）か、消去されていない完成行が残っていないか確認してください。スコア取得ではCURRENTと同じミノを接地させたページが必要です。AIガイドが出ない場合は、ボタン上に赤字で表示される理由（キューなし・ミノ不一致・NEXT不足・消去待ちなど）を確認してください。また、別の探索やリプレイ解析の実行中は開始できません。</div>
        </details>
        <details id="faq-image" class="fold">
          <summary>盤面画像がうまく読み込めない</summary>
          <div class="fold-body">取り込みモーダルの<strong>画像を確認して取り込む</strong>から<strong>クリップボード</strong>または<strong>ファイルを選択</strong>を開き、10列のグリッド枠と<strong>行数</strong>・<strong>微調整</strong>で盤面に合わせてください。ガイド点など小さい印までブロックになる場合は、<strong>小さい色マーカーもブロックとして取り込む</strong>をオフにしてください。</div>
        </details>
        <details id="faq-replay" class="fold">
          <summary>TETR.IOリプレイ（.ttrm）を読み込めない</summary>
          <div class="fold-body">2人対戦の.ttrmファイル（8MB以内）か確認してください。一部のラウンドだけ再現できない場合は、ラウンドメニューで「再現不可」となり選択できません。すべて読み込めないときは、エラー欄に原因が表示されます。</div>
        </details>
        <details id="faq-tree" class="fold">
          <summary>ツリー構造が消えてしまった</summary>
          <div class="fold-body">1ページ目コメントの <code>#TREE=...</code> が残っているか確認してください。この文字列を削除した後に保存・共有すると、元のツリー構造は復元できないことがあります。直前の操作であればUndoで戻せます。</div>
        </details>
        <details id="faq-settings" class="fold">
          <summary>設定が初期状態に戻った／共有相手と見え方が違う</summary>
          <div class="fold-body">設定はブラウザ内に保存されるため、サイトデータ削除や別端末では引き継がれません。共有相手と見え方が違う場合は、キックテーブル、「上部の空白行を省略」、ツリー管理などの設定を確認してください。</div>
        </details>`,
      },
    ],
  },
];

module.exports = { ui, pages };
