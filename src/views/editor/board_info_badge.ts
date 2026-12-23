import { div } from '@hyperapp/html';
import { BoardInfo, resolveBoardInfo } from '../../lib/board_info';
import { px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { State } from '../../states';

const BADGE_HEIGHT = 14;
// Below the context tray (5), the garbage gauge (6) and the editor overlays (20)
const BADGE_Z_INDEX = 4;
// Field widths that hold the longest text of each form (about 251px and 167px at 10px) with its padding
const FULL_MIN_WIDTH = 264;
const SHORT_MIN_WIDTH = 176;

export const boardInfoText = (info: BoardInfo, fieldWidth: number): string => {
    const { height, blocks, empty } = info;
    const remainder = empty % 4;
    const multiple = remainder === 0 ? '4n' : `4n+${remainder}`;
    const lines = info.pcLines !== null ? `${info.pcLines}L` : '—';
    if (FULL_MIN_WIDTH <= fieldWidth) {
        return i18n.BoardInfo.Full(height, blocks, empty, multiple, lines);
    }
    if (SHORT_MIN_WIDTH <= fieldWidth) {
        return i18n.BoardInfo.Short(height, blocks, empty, multiple, lines);
    }
    return i18n.BoardInfo.Minimal(empty, multiple, lines);
};

// undefined when the badge is off, or while the screen shows blocks that are not in the page yet: a COMP or PIECE
// mino being drawn, or a floating selection. SOLVE would start from another board then
export const resolveBoardInfoBadge = (state: Readonly<State>): BoardInfo | undefined => {
    const { pages, currentIndex } = state.fumen;
    if (!state.mode.boardInfoVisible || pages[currentIndex] === undefined
        || state.events.inferences.length > 0 || state.rectSelect.status === 'floating') {
        return undefined;
    }
    return resolveBoardInfo(pages, currentIndex);
};

// Sits in the gap above the field, and over its top rows where the gap is too small. It never takes a pointer
export const boardInfoBadge = (info: BoardInfo, { fieldTop, fieldWidth }: { fieldTop: number; fieldWidth: number }) => (
    div({
        key: 'board-info-badge',
        datatest: 'board-info-badge',
        'data-height': `${info.height}`,
        'data-blocks': `${info.blocks}`,
        'data-empty': `${info.empty}`,
        'data-pc-lines': info.pcLines !== null ? `${info.pcLines}` : '',
        style: style({
            display: 'flex',
            justifyContent: 'center',
            left: '0',
            pointerEvents: 'none',
            position: 'absolute',
            top: px(Math.max(0, fieldTop - BADGE_HEIGHT)),
            width: px(fieldWidth),
            zIndex: BADGE_Z_INDEX,
        }),
    }, [
        div({
            key: 'board-info-text',
            style: style({
                background: 'rgba(0, 0, 0, .6)',
                borderRadius: px(3),
                color: '#fff',
                fontSize: px(10),
                fontVariantNumeric: 'tabular-nums',
                fontWeight: '600',
                lineHeight: px(BADGE_HEIGHT),
                padding: '0 4px',
                whiteSpace: 'nowrap',
            }),
        }, boardInfoText(info, fieldWidth)),
    ])
);
