# Cypress spec map

機能変更のたびに「どのspecを直す/回すべきか」を毎回 grep と記憶に頼らないための対応表。
軽微なUI変更では影響specのみを実行する（`.agents/skills/e2e/SKILL.md` 参照）ための
実行手段でもある。

更新日: 2026-12-19。CI目安時間は dev-workflow の green run 3本（`50477895367`・`50477115947`・`50475435392`、2026-12-19計測、5シャード）の spec 別実測の中央値。
一部の spec だけをローカル実測で差し替えると表全体が実態からずれていくため（`open_spec.js` は表 2:15 のまま実測 0:45 になっていた）、取り直すときは全 spec を CI からまとめて更新する。
同じ値を `cypress/spec-timings.json` がシャード均衡の重みとして持つ（両方を一緒に更新する）。
spec の追加・削除と `spec-timings.json` のずれは `src/__tests__/spec_timings_contract.test.ts` が Jest で検出する。
この表は手動メンテであり、実測値・src領域は変更のたびに古くなる可能性がある
（正しさそのものは機械検査できない）。

> 現状把握: 2026-12-19 時点で `cypress/integration/*.js` は **33 spec**。
> 旧 `history_spec.js` は `history_piece` / `history_field` / `history_comment` の3 spec へ
> 分割済み（`docs/plans/2026_08_06_dev-workflow-e2e-critical-path.md` フェーズ1）。

## Spec 一覧

| spec | 対象機能・画面 | 主な src 領域 | 主要ヘルパー(operations.*) | CI目安時間 | 備考 |
|---|---|---|---|---|---|
| `box_spec.js` | Hold/Nextボックス表示（Quiz有無・Reverse・Multi quiz） readonly | `src/views/reader.ts`, `src/lib/piece_queue.ts`, `src/lib/fumen/quiz.ts` | なし（`holdBox`/`nextBox`セレクタ直接） | 0:18 | 776行だが単純アサーション主体 |
| `cold_clear_spec.js` | Cold Clear AIメニュー（モード選択と探索ボタン・選択モードの1行説明・連続・分岐・評価のプレビューと左右分割、選択と取り込み、Tree OFF からの取り込みと Undo、広い画面で結果を閉じる操作、スマホ幅での条件バーの折りたたみ・カードのチェックでの選択・閉じても残る結果、ラベルで切り替わるチェックボックス、スマホ幅でのタブ固定、提案検索・分岐探索の選択に応じた上位候補数の表示と編集・Lock 設定・詳細設定・一時キューでの探索とコメント・ミノの保持・キュー形式プルダウン（スロット/クイズ/パターン）とパターンからのランダム生成・SRS+ での B2B 連鎖数の入力）と Sold Slear（ドロップダウンでのエンジン切替・専用設定の非表示・キックテーブル不一致の警告と設定への導線・連続探索・上位分岐・置いたミノの順位とスコア・INPUTガイド再計算）・INPUTのAIガイド欄からのエンジン切替 | `src/actions/cold_clear.ts`, `src/lib/cold_clear/`, `src/lib/ai_engine.ts`, `src/lib/ai_engine_label.ts`, `src/lib/sold_slear/`, `src/components/modals/cold_clear_menu.tsx`, `src/components/modals/cold_clear_result.tsx`, `src/components/modals/solver_queue.tsx`, `src/lib/solver_queue.ts`, `src/components/modals/solver_tabs.tsx`, `src/actions/tree_operations.ts`, `src/views/editor/piece_queue_overlay.ts`（AIガイド欄） | `mode.comment`, `mode.piece`, `mode.tools`, `aiMenu`, `menu.setRotationSystem` | 1:04 | Worker/WASM利用。`window.Worker`スタブでは制御不可（e2e skill参照） |
| `color_spec.js` | ガイドライン色・Classic配色・回転システム切替時の配色同期 | `src/lib/classic_rotation.ts`, `src/lib/rotation_system.ts`, `src/components/field.tsx` | `menu.setRotationSystem` | 0:04 | readonly画面中心 |
| `comments_spec.js` | コメント編集（Utils起動・他ページ非適用・Quiz/Multi quiz/不正quiz・マージ・コメント欄の配色とプレースホルダー） | `src/actions/comment.ts`, `src/views/editor/editor.ts`（getComment）, `src/views/reader.ts`（getComment）, `src/lib/fumen/quiz.ts`, `resources/index.html`（`comment-band`） | `mode.comment/piece/tools/utils` | 0:47 | - |
| `cover_finder_spec.js` | 詳細設定の開閉・セットアップの成功率（SOLVEハブ→Cover・Source の選択肢（Current page / Multi-page / Congruent / Congruent · Multi-page）と現在のページの探索・手順のステップ表示・手順ページ列での取り込みと Undo・複数ページの Union とパターン・失敗ミノ順のコピー・インラインの Tree ON・取り込みオプションの折りたたみ・別ページの手入力の引き継ぎ表示とリセット・Mirror ON のときの Normal / Mirror の率・条件（B2B で組めるが条件未達・満たせる候補がない T-Spin の理由表示）・Mirror と曖昧な盤面の理由表示・条件プリセット（保存・再読み込み後の適用・削除・PC Finder と別の一覧）・閉じても続く探索と完了のトースト・起点盤面と選んだ割り方だけの文書を新しいタブで開く・共有リンクのコピー・既定の全件取り込みと個別選択・複数候補の Tree への取り込み・Congruent（形だけでの全割り方の率・指定したミノ順で組める割り方だけの一覧と件数・前詰めの番号・Minimal の絞り込みと選択・取り込みと Undo・4 の倍数でない形の理由表示）・Congruent · Multi-page（複数ページの形の Union とページごとの率・ページを押しての割り方の絞り込み・Minimal との併用と取り込み）） | `src/lib/cover_finder/`, `src/actions/cover_finder.ts`, `src/actions/cover_finder_import.ts`, `src/components/modals/cover_finder.tsx`, `src/components/modals/cover_finder_presets.tsx`, `src/components/modals/solver_presets.tsx`, `src/components/modals/solver_detail.tsx`, `src/components/modals/solver_queue.tsx`, `src/lib/solver_queue.ts`, `src/components/modals/solver_tabs.tsx` | `mode.utils.openCoverFinder`, `coverFinder.*` | 0:15 | Worker 利用。探索の終わりは `cover-finder-status` の `data-status` で待つ。閉じても続く探索は spec 側で Worker の返事を閉じるまで止めておく |
| `draw_spec.js` | PAINT描画（ドラッグ補間・コンプリート補完・分割inference・sentブロック） | `src/actions/draw_block.ts`, `src/actions/field_editor.ts`, `src/lib/inference.ts` | `menu.copyToClipboard/newPage`, `mode.block/flags/tools`, `screen.readonly` | 0:30 | - |
| `drawing_tool_spec.js` | 旧Utils/Flags/Slide機能群（複製・ロックフラグ更新・削除・Undo/Redo・自動保存・Flags・Slide・クリアボタン表示と名前） | `src/views/editor/editor_overlay.ts`（UTILS/FLAGS）, `src/views/editor/context_tray.ts`（Slide）, `src/actions/memento.ts` | `menu.firstPage/lastPage/newPage`, `mode.block/flags/piece/slide/tools/utils`, `screen.writable` | 0:52 | 558行、広範囲を横断 |
| `editor_side_panel_spec.js` | サイドパネル（List/Treeタブ、リサイズ、自動非表示、モバイル/PC切替、盤面のパネル側寄せとピン留めUTILSの列確保）、Listグリッド（中央揃え・拡大時の左端・浮きボタンとの重なり・カードの見た目） | `src/views/editor/side_panel.ts`, `src/views/editor/side_panel_layout.ts`, `src/views/editor/editor_overlay.ts`, `src/components/list_view/`, `src/components/tree/`, `src/views/list_view.ts` | `editorPanel.*`, `mode.comment/piece/tools` | 0:17 | 主にPC幅（`mobile:false`） |
| `editor_ui_spec.js` | rail/tray UI本体（PIECE/PAINT/SELECT切替・INPUTのレール（AI／保存｜RESET／離して置いたBack to Edit）とEDITで入る前の画面へ戻る操作・パレット見出しと空き枠・インスペクタ・SOLVEハブ（AI・PC・Cover）のタブ切替と説明行・UTILSからの探索とReplayへのショートカット・partsスタンプ・DAS等）、全画面の下部バー（左端の Field / List / Tree タブとキーボードでの切替時のフォーカス・右端の［歯車｜⋮］と Edit の 300px 未満で歯車を隠す段・区画の重なり・長いページ数・無効ボタン・⋮の長押し） | `src/views/editor/editor_rail.ts`, `src/views/editor/editor_overlay.ts`, `src/views/editor/context_tray.ts`, `src/components/modals/solver_tabs.tsx`, `src/components/tools/` | `mode.block/fill/piece/tools`, `listView.openImport/openExport`, `menu.lastPage/openUserSettings` | 1:30 | 628行、最も広範囲のUI回帰源 |
| `fill_row_spec.js` | Fill row（行単位塗り→Slide→再Fill row・せり上がり行） | `src/actions/fill_row.ts`, `src/views/editor/context_tray.ts`（PAINTトレイ） | `mode.block/fillRow/slide/tools` | 0:05 | - |
| `fill_spec.js` | Fillモード（フィールド塗り・送りライン描画） | `src/actions/fill.ts`, `src/views/editor/context_tray.ts`（PAINTトレイ） | `mode.block/fill` | 0:06 | - |
| `history_comment_spec.js` | Undo/Redo履歴のうちコメント・Quiz・Append | `src/actions/memento.ts`, `src/actions/comment.ts`, `src/lib/fumen/quiz.ts` | `menu.importFromClipboard/firstPage`, `mode.comment/piece/tools`, `screen.writable` | 1:23 | `play()` は `cypress/support/history_play.js` を共有。history系では最重量 |
| `history_field_spec.js` | Undo/Redo履歴のうち盤面編集（Clear/Slide/Fill/Mirror/グレー化） | `src/actions/memento.ts`, `src/actions/fill.ts`, `src/actions/fill_row.ts`, `src/actions/convert.ts` | `mode.block/comment/fill/fillRow/slide/tools/utils`, `screen.writable` | 1:16 | 同上 |
| `history_piece_spec.js` | Undo/Redo履歴のうちピース配置・ページ操作（追加/削除/挿入） | `src/actions/memento.ts`, `src/actions/put_piece.ts`, `src/actions/pages.ts` | `menu.firstPage/lastPage`, `mode.flags/piece/tools`, `screen.writable` | 1:10 | 同上 |
| `key_ref_spec.js` | `field.ref`/`comment.ref` 整合性のUndo/Redo確認 | `src/actions/memento.ts`, `src/lib/fumen/types.ts` | `menu.copyToClipboard`, `mode.block/flags/tools` | 0:15 | AGENTS.md「Data And State Invariants」に直結 |
| `language_spec.js` | 言語切替（ja/en 初期表示） | `src/locales/` | `menu.import` | 0:02 | - |
| `list_view_menu_spec.js` | 取り込み・書き出しの窓（入口ごとの窓・目的別の段・折りたたみの開閉保存・外部サイト連携（Hard Drop含む）・tetgram・クリップボード）、画像書き出しプレビューモーダル（PNG/GIF・現在ページ含むスコープ・ライブ設定・ズーム・コピー・ダウンロード）、⋮ のMenuシートの区切り（画面・SOLVE・ファイル・表示・その他）と INPUT / Replay 遷移・SOLVE の各ツール（AI・PC・Cover）を開く操作・Manual へのリンク・Release notes の表示と未読の印 | `src/components/modals/list_view_menu.tsx`, `src/components/modals/image_preview.tsx`, `src/components/modals/menu.tsx`, `src/components/modals/release_notes.tsx`, `src/lib/release_notes.ts`, `src/locales/release_notes.ts`, `src/actions/modal.ts`（openSolverModal・openReleaseNotesModal）, `src/actions/image_preview.ts`, `src/lib/image_export.ts`, `src/lib/clipboard_copy.ts`, `src/lib/tetgram.ts`, `src/lib/clipboard_parser/`, `src/actions/list_view.ts` | `menu.importExport/open/import/export/listScreen/releaseNotes`, `listView.expandImageOptions/expandOtherSites`, `mode.block` | 0:39 | Editor/Reader両画面をdescribeで反復 |
| `no_lock_spec.js` | ロックなし（接着なし）ピースのページ番号・表示 | `src/lib/fumen/action.ts`, `src/views/reader.ts` | なし | 0:11 | readonly |
| `open_spec.js` | クリップボード取り込み（各種URL/v110/不正fumen）・Ghost表示・MenuのThumbnailsからのページ遷移 | `src/actions/list_view.ts`, `src/lib/fumen/fumen.ts`, `src/components/field.tsx` | `menu.firstPage/ghostOff/ghostOn/lastPage/importFromClipboard/thumbnails`, `mode.block/comment/piece/tools`, `screen.writable` | 0:45 | - |
| `page_thumbnail_strip_spec.js` | ページ表示タップで開くサムネイルスライダー（Reader/Editorでの開閉・移動・Esc/閉じる/盤面タップ・1ページ時は無反応・画面遷移で閉じる・キー操作をストリップ内に留める・Tree有効時の深さ×レーン配置） | `src/components/page_thumbnail_strip.ts`, `src/components/tools/tool_text.tsx`, `src/actions/pages.ts`（`togglePageStrip`/`closePageStrip`）, `src/views/reader.ts`, `src/views/editor/editor.ts` | `pageStrip.open/select/expectCurrent` | 0:04 | 2026-11-02 ローカル実測 |
| `pc_finder_spec.js` | 詳細設定内のDrop切替・パフェ探索（SOLVEハブ→PC Finder・キュー形式（スロット/クイズ/パターン）の切り替えと形式ごとの入力保持・ページのキューと入力したミノ順での探索・10 ラインの探索と取り込み・PC 可否と成功率の表示・最小解集合の任意探索と結果フィルター・狭い幅に収まるプレビュー操作・フッターの並び（右寄せ、探索ボタンが右端で塗り）・解の選択と取り込み（既定は全件、個別選択で各カードに四角、Tree OFF は挿入、Tree ON は結果だけなら同じレーンに右へ並べ「分岐として取り込む」で起点の下に枝、取り込みオプションの折りたたみ）・取り込みの Undo/Redo・PIECE で操作中のミノの除去と復元・PC 不可・Classic での無効化と設定への導線・5,040 本超の警告・閉じても続く探索と中止時の途中結果・条件付き探索（T-Spin で見つけた解の取り込みと INPUT の TSD 判定、設定で選べない条件の無効化、条件なしでは PC 可能な判定の表示）・条件プリセットの保存、再読み込み後の適用、削除） | `src/lib/pc_finder/`, `src/actions/pc_finder.ts`, `src/actions/pc_finder_import.ts`, `src/components/modals/pc_finder.tsx`, `src/components/modals/pc_finder_presets.tsx`, `src/components/modals/solver_detail.tsx`, `src/components/modals/solver_queue.tsx`, `src/lib/solver_queue.ts`, `src/components/modals/solver_tabs.tsx` | `mode.utils.openPcFinder`, `pcFinder.*`, `mode.piece`, `menu.setRotationSystem` | 0:28 | Worker 利用。探索の終わりは `pc-finder-status` の `data-status` で待つ |
| `piece_queue_spec.js` | HOLD/NEXTキュー（PIECEモード限定表示・infinite 7bag・INPUTウィンドウのピースキュータブ編集とクイズコメント確定・NEXT切れでHOLDだけ残った時のHold取り出し・INPUTウィンドウ（タップした操作のタブで開く・タブ切替）・INPUTゲージからのせり上がり編集と適用・INPUT State タブ（ルール名と設定への導線）と共有URL（INPUTで開く・穴位置の一致・リロード後の保持）） | `src/lib/piece_queue.ts`, `src/views/editor/piece_queue_overlay.ts`, `src/components/modals/input_window.tsx`, `src/actions/input_window.ts`, `src/actions/comment.ts`, `src/components/modals/piece_queue.tsx`, `src/components/modals/input_garbage.tsx`, `src/actions/input_garbage.ts`, `src/components/modals/input_state.tsx`, `src/lib/input_snapshot.ts`, `src/views/editor/input_stats_panel.ts` | `mode.comment/piece/tools`, `inputWindow` | 1:13 | `#Q=` 同期（AGENTS.md invariant）に関わる |
| `put_piece_spec.js` | ピース設置操作（キー/タッチ同時操作・DAS Cut・ハードドロップ・Reset・Inference・回転系） | `src/actions/put_piece.ts`, `src/actions/move_piece.ts`, `src/lib/piece_shortcut.ts`, `src/lib/rotation_system.ts`, `src/lib/srs.ts`, `src/lib/srs_plus.ts`, `src/lib/inference.ts` | `menu.openUserSettings/selectUserSettingsTab/setRotationSystem`, `mode.block/comment/piece/tools` | 1:17 | 557行。タイミング系（DAS Cut等）はCI環境依存でflakyになりやすい |
| `quiz_spec.js` | Quiz（`#Q=`）表示のreadonly挙動（PC・不正quiz・最終ページLockオフ） | `src/lib/fumen/quiz.ts`, `src/views/reader.ts` | なし | 0:42 | readonly |
| `reader_view_spec.js` | Reader の Field / List / Tree 切替（ツールバー左端のタブ・スマホ幅はタブではなく横長のボタンひとつ（押すと List / Field、長押しで Tree、狭いとラベルをアイコンの下に置く）・Tree データなしでは長押ししても移らない／広い幅はラベルと件数バッジ・PC 幅は List / Tree だけの全幅表示・閲覧専用の List / Tree（編集操作なし・List の最後の行が鉛筆ボタンに隠れない）・カード / ノードでのページ移動と Field への復帰・Tree データなしでのタブ非表示とショートカットのトースト・1 ページではタブなし・表示エリア右下に浮いた丸い鉛筆ボタンで表示中の画面を編集・⋮ の Reader で List のまま戻る・再生とページ送りへの追従・Esc で Field・List 表示中の Thumbnails 無効） | `src/views/reader.ts`, `src/views/reader_browse.ts`, `src/views/reader_layout.ts`, `src/lib/reader_browse.ts`, `src/actions/reader_view.ts`, `src/components/reader_view_tabs.tsx`, `src/components/tools/floating_edit_button.ts`, `src/components/list_view/list_view_grid.tsx`, `src/components/list_view/list_view_item.tsx`（readonly）, `src/components/tree/fumen_graph.tsx`（readonly）, `src/components/tools/reader_tools.tsx`, `src/actions/shortcuts.ts` | `readerView.select/expectSelected/edit`, `editView.longPressSingle` | 0:10 | 2026-12-19 ローカル実測 |
| `replay_spec.js` | TETR.IOリプレイ（読み込み前の空盤面・.ttrm取り込み/アプリへのドロップから1ラウンド目へ直行・ラウンド/自陣選択・⋮メニュー（相手表示・終端ロック・2段階のクリア）・下端固定の操作バー・手番送り/終端ロック・キーボード操作（左右キーの長押し・解除を含む）・時計再生とシーク・相手盤面とフレーム軸・左右入れ替え・PC/スマホのレイアウト・ガベージのゲージ/常時表示のせり上がり予告と配置安定性/勝者不明時を含む死因へのジャンプ・決着時の結果行（配置が動かないこと・次の試合）・Editorへ新規ページとして挿入・INPUTでのゲージ継続とNEXT上のショートカット・青ボタン複製とUndo/Redo後のAI使用・ゴミ状態の独立性・AI解析グラフ（Cold Clear / Sold Slear）と結果欄の開閉・グラフのドラッグでのシークとタイムラインのつまみとの軸の一致・スマホ幅でのグラフとマーカーの描画幅・情報行の手の評価・自陣盤面のAIゴーストのON/OFF・壊れたファイルのエラー表示） | `src/lib/ttrm/`, `src/actions/shortcuts.ts`, `src/actions/replay.ts`, `src/actions/replay_selectors.ts`, `src/actions/replay_file_drop.ts`, `src/actions/replay_analysis.ts`, `src/lib/cold_clear/replay_analysis.ts`, `src/lib/sold_slear/`, `src/lib/input_replay.ts`, `src/lib/page_internal.ts`, `src/actions/tree_operations.ts`, `src/views/replay.tsx`, `src/views/replay_layout.ts`, `src/components/replay/`, `src/views/editor/piece_queue_overlay.ts`（INPUTからの導線） | `replay.*`, `inputReplay.*`, `mode.utils/block`, `editorPanel.selectTab`, `mode.piece` | 1:08 | 期待fumenはfixtureに対するJest（simulator+garbage+ir_to_page+encode）の決定論的出力。46ケース（2026-12-13） |
| `right_click_spec.js` | 盤面の右クリック統合挙動（PAINT/SELECT/PIECE共通の消しゴム・SPAWNミノのキュー戻し/削除・選択やパーツのまるごと削除・COMP残骸の消去） | `src/actions/field_editor.ts`, `src/actions/field_editor_right_click.ts`, `src/components/event/drawing_event_canvas.tsx`, `src/actions/rect_select.ts` | `mode.block.Completion/rightClick/rightDrag`, `mode.piece.spawn`, `menu.openUserSettings` | 0:23 | 右クリックは主ツールに依存しない単一ポリシー |
| `sent_spec.js` | せり上がりライン（Highlight・Reverse・v110互換） | `src/lib/fumen/field.ts`（sentLine）, `src/lib/rotation_system.ts` | `menu.setRotationSystem` | 0:13 | readonly |
| `slide_spec.js` | Slideモード（上下移動・UTILトレイを保持したままの全体ドラッグ） | `src/views/editor/context_tray.ts`（Slideトレイ）, `src/actions/convert.ts`（shiftTo系） | `mode.block/slide` | 0:03 | - |
| `spawn_mino_toggle_spec.js` | SPAWNミノ⇄ペイント変換（候補ハイライト・タップで対象決定・継承ミノの持ち上げ・ボタン/キーボード/不可セルでのキャンセル・1回のUndoで復元・Undoでピック解除） | `src/lib/spawn_mino_convert.ts`, `src/lib/spawn_mino_toggle_toast.ts`, `src/actions/field_editor.ts`, `src/views/editor/context_tray.ts`, `src/views/editor/editor_overlay.ts`（UTILS） | `mode.spawnMinoToggle`, `mode.block/flags/piece/tools/utils`, `menu.copyToClipboard` | 0:26 | - |
| `tree_mode_spec.js` | Tree（グラフ表示・ノードD&D・ヘッダー帯のハンドル・分岐/挿入・レーン入れ替え・削除Undo・スコープ選択・ツリー管理 OFF のときの Tree タブの案内と ON ボタン・表示設定のツリー管理スイッチと OFF 確認・Menu / Edit の Tree タブ / ショートカットから案内を開く・編集側の Field / List / Tree タブ・狭い幅では Edit は List ボタンひとつで長押しが Tree、List / Tree は Field の戻るボタンと List / Tree のタブ（どれも縦長にしない・さらに狭いとラベルをアイコンの下に置き 320px でも取り込み・書き出しを残す）） | `src/actions/tree_operations.ts`, `src/actions/tree_enable.ts`, `src/components/tree/`, `src/components/view_tabs.tsx`, `src/components/edit_view_tabs.tsx`, `src/actions/edit_view.ts`, `src/components/view_settings_popover.tsx`, `src/components/tools/toolbar_layout.tsx`, `src/views/list_view.ts`, `src/views/tree_mouse_interaction.ts`, `src/lib/fumen/tree_utils.ts`, `src/lib/fumen/tree_view_layout.ts`, `src/lib/fumen/tree_types.ts` | `editView.select/expectSelected/longPressSingle`, `tree.setScope/enable/enableInList/enableFromIntro/showTree/showList/openViewSettings/closeViewSettings/requestDisable/expectEnabled`（他は合成タッチ・マウスイベント直接） | 0:24 | AGENTS.md「tree root仮想ノード/DFS pre-order」invariantに直結 |
| `url_behavior_spec.js` | URL/hashパラメータの横断挙動（screen/tree/lng/mobile維持、モーダルキャンセル時のURL不変、同じURLの再読み込みで編集内容と開いていたページを復元、外部スクリプトの読み込みが遅くても起動時の復元を待たせない、アプリの再読み込み中の画面・更新がないときにアップデートと表示しないこと・壊れたバンドルからの復帰・最新版のときにキャッシュを残すこと、描画コンテキスト復元後の盤面の大きさ） | `src/actions.ts`, `src/memento.ts`, `src/lib/update_screen.ts`, `src/lib/force_reload.ts`, `src/lib/service_worker.ts`, `src/lib/hyper.ts`, `resources/index.html`（アップデート画面） | `menu.openUserSettings/reloadApp`, `mode.block` | 0:10 | 一部 `it.skip`（未実装のライブURL同期。e2e skill参照） |
| `user_settings_spec.js` | ユーザー設定モーダル（ハンドリング(DAS/ARR/DCD/SDF)と0値の補足・同時押しの優先セグメント・ショートカットのプレースホルダと×クリア・最大ページ数・List/Treeタブの廃止（表示設定はポップオーバーのみ）・キックテーブルのヘッダー常設と影響説明・Rotate180のSRS+バッジ・グラデーションと盤面オーバーレイの折りたたみ・Ghost・Loop・ライン消去後グレー・Readerの歯車・スイッチ行と強調色・下端に固定した保存ボタンと未保存の変更がある間は枠外タップで閉じないこと・初期画面（譜面がなければEditで開く）・盤面情報バッジのオンオフと数値の更新・PC / COVER / CONGRUENT成功率の行のオンオフとSOLVEとの一致、ライン数の自動調整と設定値の表示、表示する条件の選択と条件ごとの行、COVERとCONGRUENTの同時表示と条件の独立、成功率のタップでその設定をSOLVEにセットして探索） | `src/components/modals/user_settings.tsx`, `src/actions/user_settings.ts`, `src/lib/initial_screen.ts`, `src/lib/board_info.ts`, `src/lib/board_rate/`, `src/lib/pc_finder/rate.ts`, `src/actions/board_rate.ts`, `src/views/editor/board_info_badge.ts`, `resources/index.html`（設定モーダルの色） | `menu.lastPage/loopOn/openUserSettings/selectUserSettingsTab`, `mode.block/piece/tools` | 0:30 | - |
| `utils_spec.js` | Utilsモード（Paintツールとの分離・スコープ別グルーピング・ヘッダーのピン留めと保存・Mirror・全ページリセット・このページの削除とNewの「元に戻す」通知） | `src/views/editor/editor_overlay.ts`, `src/lib/undo_toast.ts` | `mode.tools/utils`, `menu.newPage` | 0:14 | - |

## 逆引き: src 領域 → 見るべき spec

網羅的なグラフではなく、経験則に基づく目安。境界的なケースでは広めに実行する。

- `cypress/support/operations.js` / `cypress/support/common.js` を触った →
  **全spec影響の可能性**。フルスイートの実行を検討する。
- `src/views/editor/`（rail/tray/overlay/context_tray/side_panel） →
  `editor_ui`, `editor_side_panel`, `drawing_tool`, `put_piece`, `history_*`（3 spec）, `draw`,
  `key_ref`, `utils`, `fill`, `fill_row`, `slide`, `piece_queue`, `comments`
- `src/actions/field_editor.ts`（盤面ポインタ操作の分岐） →
  `right_click`, `draw`, `fill`, `fill_row`, `put_piece`, `editor_ui`, `history_piece`, `history_field`
- `src/actions/tree_operations.ts`, `src/components/tree/` →
  `tree_mode`, `editor_side_panel`（treeタブ）, `history_*`
- `src/actions/list_view.ts`, `src/lib/tetgram.ts`, `src/lib/clipboard_parser/` →
  `list_view_menu`, `open`, `url_behavior`
- `src/lib/fumen/`（`fumen.ts`, `field.ts`, `quiz.ts`, `action.ts`, `types.ts`） →
  ほぼ全spec（fumenコアのため影響大）。最低限 `box`, `quiz`, `sent`, `no_lock`, `key_ref`,
  `history_*`, `open`, `color`, `put_piece` は必ず確認する。
- `src/lib/rotation_system.ts`, `src/lib/srs.ts`, `src/lib/srs_plus.ts`,
  `src/lib/classic_rotation.ts` →
  `put_piece`, `color`, `sent`, `drawing_tool`（Flags）, `user_settings`（回転システム設定）
- `src/lib/piece_queue.ts`, `src/components/modals/piece_queue.tsx` →
  `piece_queue`, `box`, `history_piece`, `history_comment`（quiz）
- `src/actions/cold_clear.ts`, `src/lib/cold_clear/`, `src/lib/cold_clear_wasm/`, `src/lib/ai_engine.ts`,
  `src/lib/sold_slear/`, `src/lib/sold_slear_wasm/` →
  `cold_clear_spec`（Sold Slear を触ったら `replay` も）。INPUTのAIゴーストガイド（`src/components/input_ai_guide_overlay.tsx`）を触ったら
  `editor_ui` も、`src/lib/cold_clear/replay_analysis.ts` を触ったら `replay` も
- `src/lib/ttrm/`, `src/actions/replay.ts`, `src/actions/replay_file_drop.ts`, `src/actions/replay_analysis.ts`, `src/lib/input_replay.ts`,
  `src/views/replay.tsx`, `src/views/replay_layout.ts`, `src/components/replay/` →
  `replay_spec`。Menu の導線を触ったら `list_view_menu`、INPUT の NEXT 上の復帰ボタン
  （`src/views/editor/piece_queue_overlay.ts`）を触ったら `piece_queue` / `editor_ui` も
- `src/lib/pc_finder/`, `src/actions/pc_finder.ts`, `src/actions/pc_finder_import.ts`, `src/components/modals/pc_finder.tsx`, `src/components/modals/pc_finder_presets.tsx`, `src/components/modals/solver_queue.tsx`, `src/lib/solver_queue.ts`, `src/components/modals/solver_tabs.tsx` →
  `pc_finder` / `editor_ui`。取り込みと履歴（`src/history_task.ts` の単独タスク）を触ったら `history_*` と `tree_mode` も。
  `solver_queue`（キュー形式の共通部品）を触ったら `cold_clear` と `cover_finder` も
- 条件プリセットの共通部品（`src/lib/solver_presets.ts`, `src/actions/solver_presets.ts`, `src/components/modals/solver_presets.tsx`） →
  `pc_finder` / `cover_finder`
- `src/lib/cover_finder/`, `src/actions/cover_finder.ts`, `src/actions/cover_finder_import.ts`, `src/components/modals/cover_finder.tsx`, `src/components/modals/cover_finder_presets.tsx` →
  `cover_finder` / `editor_ui`。共通の取り込み（`src/actions/finder_import.ts`）を触ったら `pc_finder` と `tree_mode` も
- `src/lib/spawn_mino_convert.ts`, `src/lib/spawn_mino_toggle_toast.ts` → `spawn_mino_toggle`, `right_click`
- `src/actions/field_editor_right_click.ts` → `right_click`, `spawn_mino_toggle`
- `src/components/modals/input_window.tsx`, `src/actions/input_window.ts` → `piece_queue`, `cold_clear`
- `src/components/modals/input_garbage.tsx`, `src/actions/input_garbage.ts` → `piece_queue`, `replay`（INPUTのゲージ継続）
- `src/lib/input_snapshot.ts`, `src/components/modals/input_state.tsx`（INPUT状態の共有URL・自動保存の `isnap=`） → `piece_queue`, `replay`
- `src/lib/input_guide_placement.ts`（AIゴーストのタップ設置） → `cold_clear_spec`, `editor_ui`
- `src/lib/input_stats.ts`, `src/views/editor/input_stats_panel.ts`, `src/lib/seven_bag_gray.ts` →
  `editor_ui`, `piece_queue`, `replay`（INPUTのゲージ継続）
- `src/views/reader.ts`, `src/views/reader_browse.ts`, `src/lib/reader_browse.ts`, `src/actions/reader_view.ts`,
  `src/components/reader_view_tabs.tsx`, `src/components/tools/floating_edit_button.ts`,
  `src/components/view_tabs.tsx`（編集側の `edit_view_tabs.tsx` と共有。触ったら `tree_mode`, `editor_ui` も） →
  `reader_view`, `page_thumbnail_strip`, `box`, `quiz`, `list_view_menu`（Reader の Menu）。
  閲覧専用の List / Tree は `src/components/list_view/` と `src/components/tree/` を共有するので、そちらを触ったら
  `reader_view` も
- `src/components/edit_view_tabs.tsx`, `src/actions/edit_view.ts`（編集側の Field / List / Tree タブ） →
  `tree_mode`, `editor_ui`, `list_view_menu`, `page_thumbnail_strip`, `cold_clear_spec`, `pc_finder`, `cover_finder`（`editView.select` で画面を移る）
- `src/components/tools/`（下部バー）, `src/components/atomics/icons.tsx` →
  `editor_ui`, `history_*`（無効判定に `aria-disabled` を使う）, `url_behavior`, `list_view_menu`, `user_settings`
- `src/components/modals/user_settings.tsx`, `src/actions/user_settings.ts` →
  `user_settings`, `put_piece`（DAS/ARR設定使用）, `editor_side_panel`（表示設定）
- `src/actions.ts`, `src/memento.ts`（URL/localStorage/履歴の横断挙動） →
  `url_behavior`, `history_*`, `key_ref`, その他広範囲
- `src/locales/` → `language`。文言に直接アサーションしている他specも影響し得る
  （変更前に対象文言をgrepする）

## CI シャードと実測時間の更新手順

`dev-workflow` の e2e ジョブは `cypress/spec-timings.json` の重みを使って
`scripts/plan_cypress_shards.js` が5シャードへ自動配分する（LPT bin-packing）。

- 新しい spec を追加しただけならワークフローの変更は不要。重みが未登録の spec は
  `defaultSeconds` で配分され、`scripts/plan_cypress_shards.js` が stderr に警告を出す
  （CI ログの「Select specs for shard」ステップに出る）。
- 実測を取り直すとき:
  1. 成功した run の ID を調べる（`gh run list --workflow dev-workflow.yaml --branch develop`）。
  2. `gh run view <run-id> --log` の Cypress 実行結果サマリ表（`✔ <spec> mm:ss ...`）から
     spec 別の秒数を読む。5シャードに分かれているため全ジョブ分を集める。
     run ごとに spec 単位で10〜20秒ぶれるので、直近の green run 3本の中央値を使う。
  3. `cypress/spec-timings.json` の `specs` と `source` を更新し、本表の CI目安時間も直す。
  4. `node scripts/plan_cypress_shards.js --index 0 --total 5` を index 0〜4 で実行し、
     各シャードの推定秒数が揃っていることを stderr の要約で確認する。
- 重みが古くても配分が偏るだけで失敗はしない。シャード数を変えるときは
  `.github/workflows/dev-workflow.yaml` の `matrix.shard` と `--total` を同時に直す。

## 運用規約（既存合意の明文化。新規ルールではない）

- ナビゲーション・モード遷移・メニュー操作は spec に直書きせず `operations.js` を使う。
  「ボタンの存在自体が要件」の存在アサーション（`.should('exist')`/`.should('not.exist')`）は
  直接セレクタでよい（調査ノート §9-4）。
- `datatest` を追加・改名・削除する変更は、`cypress/support/operations.js`・影響spec・
  `src/__tests__/e2e_selector_contract.test.ts` の ALLOWLIST（該当する場合）を
  同一コミットで更新する。
- spec を追加・削除したら本表も更新する。
