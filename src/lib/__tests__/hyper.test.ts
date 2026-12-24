import { HyperStage } from '../hyper';

// hyper.ts only needs the shared layers from states.ts; loading the real module would build Konva objects.
jest.mock('../../states', () => ({ resources: { konva: { layers: {} } } }));

// A restored canvas context has lost the pixel ratio, which Konva applies only when a size is set.
test('HyperStage.restoreContexts sets the same size again on every canvas and redraws', () => {
    const size = { width: 300, height: 600 };
    const layers = [{ setSize: jest.fn() }, { setSize: jest.fn() }];
    const stage = {
        size: () => size,
        bufferCanvas: { setSize: jest.fn() },
        getLayers: () => layers,
        batchDraw: jest.fn(),
    };
    const hyperStage = new HyperStage();
    expect(() => hyperStage.restoreContexts()).not.toThrow();
    hyperStage.addStage(stage as any);

    hyperStage.restoreContexts();

    layers.forEach(layer => expect(layer.setSize).toHaveBeenCalledWith(size));
    expect(stage.bufferCanvas.setSize).toHaveBeenCalledWith(300, 600);
    expect(stage.batchDraw).toHaveBeenCalledTimes(1);
});

describe('HyperStage.removeStage', () => {
    const createStage = () => {
        const calls: string[] = [];
        const stage = {
            removeChildren: jest.fn(() => calls.push('removeChildren')),
            destroy: jest.fn(() => calls.push('destroy')),
        };
        return { stage, calls };
    };

    test('detaches the shared layers before destroying the stage', () => {
        const { stage, calls } = createStage();
        const hyperStage = new HyperStage();
        hyperStage.addStage(stage as any);

        hyperStage.removeStage();

        // destroy() also destroys whatever is still attached, and the layers are reused by the next stage.
        expect(calls).toEqual(['removeChildren', 'destroy']);
        expect(hyperStage.isReady).toBe(false);
    });

    test('destroys each stage only once', () => {
        const { stage } = createStage();
        const hyperStage = new HyperStage();
        hyperStage.addStage(stage as any);

        hyperStage.removeStage();
        hyperStage.removeStage();

        expect(stage.destroy).toHaveBeenCalledTimes(1);
    });

    test('does nothing without a stage', () => {
        expect(() => new HyperStage().removeStage()).not.toThrow();
    });
});
