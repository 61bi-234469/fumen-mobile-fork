export {};

const mockDecode = jest.fn();

jest.mock('../../actions', () => ({ actions: {}, main: { pauseAnimation: jest.fn() } }));
jest.mock('../../memento', () => ({ memento: {}, localStorageWrapper: {} }));
jest.mock('../memento', () => ({}));
jest.mock('../../states', () => ({ resources: { konva: { stage: { isReady: false } }, modals: {} } }));
jest.mock('../../env', () => ({ PageEnv: { Version: 'test', Debug: false } }));
jest.mock('../cold_clear', () => ({}));
jest.mock('../../lib/toast', () => ({ showToast: jest.fn() }));
jest.mock('../../lib/fumen/fumen', () => ({
    decode: (fumen: string) => {
        mockDecode(fumen);
        return new Promise(() => undefined);
    },
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { utilsActions } = require('../utils');

test.each([
    'https://example.com/fumen/#?d=v115@vhA+gWE/jq+5A',
    'https://example.com/?d=v115@vhA+gWE/jq+5A',
    'https://example.com/fumen/#?d=v115%40vhA%2BgWE%2Fjq%2B5A',
    'v115@vhA+gWE/jq+5A',
])('loadFumen keeps + in %s', (fumen) => {
    mockDecode.mockClear();
    utilsActions.loadFumen({ fumen })({});
    expect(mockDecode).toHaveBeenCalledWith('v115@vhA+gWE/jq+5A');
});
