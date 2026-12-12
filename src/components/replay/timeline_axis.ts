// タイムライン（<input type="range">）・ガベージマーカー帯・手評価グラフが共有するフレーム軸。
// range のつまみ（materialize の既定で 14px）の中心は、両端からつまみ半分ずつ内側までしか
// 動かない。帯やグラフを端から端まで使うと、端に近いほどつまみとずれる。
// そこで 3 つとも同じ幅の箱に置き、軸を両端 TIMELINE_AXIS_INSET だけ内側に揃える。

export const TIMELINE_THUMB_SIZE = 14;
export const TIMELINE_AXIS_INSET = TIMELINE_THUMB_SIZE / 2;

const clampRatio = (ratio: number): number => Math.min(1, Math.max(0, ratio));

// range の max は Math.max(1, endFrame) なので、ここでも同じく 0 除算を避ける
const ratioOfFrame = (frame: number, endFrame: number): number =>
    clampRatio(frame / Math.max(1, endFrame));

// 幅 width の箱の中で、frame がつまみの中心と重なる x
export const timelineAxisX = (frame: number, endFrame: number, width: number): number =>
    TIMELINE_AXIS_INSET + ratioOfFrame(frame, endFrame) * Math.max(0, width - TIMELINE_AXIS_INSET * 2);

// timelineAxisX の逆写像。箱の外や余白は両端のフレームへ丸める
export const timelineAxisFrame = (x: number, endFrame: number, width: number): number => {
    const span = Math.max(1, width - TIMELINE_AXIS_INSET * 2);
    return clampRatio((x - TIMELINE_AXIS_INSET) / span) * Math.max(1, endFrame);
};

// 実幅が描画時に分からない DOM 要素向けの left。offsetPx で要素自身の幅の半分を戻す
export const timelineAxisLeft = (frame: number, endFrame: number, offsetPx: number = 0): string =>
    `calc(${TIMELINE_AXIS_INSET}px + (100% - ${TIMELINE_AXIS_INSET * 2}px) * ${ratioOfFrame(frame, endFrame)}`
    + ` + ${offsetPx}px)`;
