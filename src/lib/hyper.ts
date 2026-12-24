import { resources } from '../states';
import konva from 'konva';

export class HyperStage {
    private stage: konva.Stage | undefined;

    constructor() {
    }

    addStage(stage: konva.Stage) {
        this.stage = stage;
    }

    removeStage() {
        if (this.stage !== undefined) {
            // Layers are shared across stages, so detach them first: destroy() would destroy any child left.
            this.stage.removeChildren();
            // Konva keeps every stage (and its two buffer canvases) in a global list until it is destroyed.
            this.stage.destroy();
            this.stage = undefined;
        }
    }

    get isReady() {
        return this.stage !== undefined;
    }

    resize(size: { width: number; height: number }) {
        if (this.stage !== undefined) {
            this.stage.setSize(size);
        }
    }

    // Konva は canvas の拡大設定(画素比)をサイズ設定時にしか行わない。モバイルでタブが裏に回るなどして
    // 描画コンテキストが失われると、復元後は等倍に戻り盤面が縮んで描かれるため、同じサイズを設定し直す。
    restoreContexts() {
        if (this.stage === undefined) {
            return;
        }
        const size = this.stage.size();
        this.stage.bufferCanvas.setSize(size.width, size.height);
        this.stage.getLayers().forEach(layer => layer.setSize(size));
        this.stage.batchDraw();
    }

    batchDraw() {
        if (this.stage !== undefined) {
            this.stage.batchDraw();
        }
    }

    reload(completeCallback: (done: (waitMillSeconds?: number) => void) => void) {
        if (this.stage !== undefined) {
            const stage = this.stage;

            // Layerを隠す
            setTimeout(async () => {
                const sleep = async (wait: number) => new Promise(resolved => setTimeout(resolved, wait));
                const hide = async (layer: konva.Layer) => {
                    layer.hide();
                    stage.batchDraw();
                    await sleep(4);
                };

                const layers = resources.konva.layers;

                await hide(layers.boxes);
                await hide(layers.field);
                await hide(layers.background);

                // callback処理完了を待つ
                completeCallback((waitMillSeconds) => {
                    const show = async (layer: konva.Layer) => {
                        layer.show();
                        stage.batchDraw();
                        await sleep(6);
                    };
                    const time = waitMillSeconds !== undefined ? waitMillSeconds : 30;

                    // waitしたあと、Layerを表示する
                    setTimeout(async () => {
                        await sleep(time);

                        await show(layers.background);
                        await show(layers.field);
                        await show(layers.boxes);
                    }, 0);
                });
            }, 0);
        }
    }

    toDataURL(config: { x: number, y: number, width: number, height: number }): string | null {
        if (this.stage !== undefined) {
            return this.stage.toDataURL({
                ...config,
                pixelRatio: 4,
            });
        }
        return null;
    }
}
