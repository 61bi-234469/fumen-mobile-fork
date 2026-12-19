import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import { lazyThumbnail } from '../lazy_thumbnail';
import { i18n } from '../../locales/keys';

const LONG_PRESS_DURATION = 500;

const touchDragState: {
    timer: ReturnType<typeof setTimeout> | null;
    isDragging: boolean;
    startX: number;
    startY: number;
    dragThreshold: number;
} = {
    timer: null,
    isDragging: false,
    startX: 0,
    startY: 0,
    dragThreshold: 10,
};

const clearTouchTimer = () => {
    if (touchDragState.timer !== null) {
        clearTimeout(touchDragState.timer);
        touchDragState.timer = null;
    }
};

export interface ListViewItemEditActions {
    onDragStart: (pageIndex: number) => void;
    onDragOver: (pageIndex: number, e: DragEvent) => void;
    onDragLeave: () => void;
    onDrop: () => void;
    onDragEnd: () => void;
    onCommentChange: (pageIndex: number, comment: string) => void;
    onItemClick: (pageIndex: number) => void;
    onPageClick: (pageIndex: number) => void;
}

interface CommonProps {
    pageIndex: number;
    thumbnailSource: () => string;
    thumbnailHeight: number;
    comment: string;
    isCommentChanged: boolean;
    itemSize: number;
    isDragging: boolean;
    showLeftIndicator: boolean;
    showRightIndicator: boolean;
    isCurrent?: boolean;
}

interface EditableProps extends CommonProps {
    readonly?: false;
    sortable: boolean;
    actions: ListViewItemEditActions;
}

interface ReadonlyProps extends CommonProps {
    readonly: true;
    actions: {
        onSelect: (pageIndex: number) => void;
    };
}

type Props = EditableProps | ReadonlyProps;

export const ListViewItem: Component<Props> = (props) => {
    if (props.readonly) {
        return ReadonlyListViewItem(props);
    }
    return EditableListViewItem(props);
};

const pageNumberBaseStyle = {
    alignSelf: 'center',
    fontSize: '11px',
    lineHeight: '16px',
    color: '#455a64',
    backgroundColor: '#e3e8ee',
    borderRadius: '8px',
    padding: '0 6px',
    textAlign: 'center',
    marginTop: '2px',
    fontWeight: 'bold',
    textDecoration: 'none',
} as const;

const thumbnailStyleOf = (thumbnailHeight: number, itemSize: number) => style({
    width: '100%',
    height: px(thumbnailHeight * Math.max(1, itemSize - 8) / 100),
    display: 'block',
    borderRadius: '2px',
    border: '1px solid #666',
    pointerEvents: 'none',
});

// 閲覧用のカード。カード全体（コメント部分を含む）が1つのボタンになる
const ReadonlyListViewItem = ({
    pageIndex, thumbnailSource, thumbnailHeight, comment, isCommentChanged, itemSize, isCurrent, actions,
}: ReadonlyProps) => {
    const showGreenStyle = comment !== '' && isCommentChanged;
    const thumbnailLifecycle = lazyThumbnail(thumbnailSource);
    const select = () => actions.onSelect(pageIndex);

    return (
        <div
            key={`list-view-item-${pageIndex}`}
            datatest={`list-view-item-${pageIndex}`}
            role="button"
            tabindex="0"
            aria-label={i18n.ReaderView.OpenPage(pageIndex + 1)}
            aria-current={isCurrent ? 'page' : undefined}
            style={{
                ...style({
                    width: px(itemSize),
                    minWidth: px(itemSize),
                    padding: '4px',
                    boxSizing: 'border-box',
                    border: isCurrent ? '2px solid #2563EB' : '2px solid transparent',
                    borderRadius: '4px',
                    backgroundColor: isCurrent ? '#eff6ff' : 'transparent',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    userSelect: 'none',
                }),
                WebkitUserSelect: 'none',
                WebkitTouchCallout: 'none',
            }}
            onclick={select}
            onkeydown={(e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    select();
                }
            }}
            oncontextmenu={(e: Event) => {
                e.preventDefault();
            }}
        >
            <div style={style({
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-end',
                flexGrow: 1,
            })}>
                <img
                    style={thumbnailStyleOf(thumbnailHeight, itemSize)}
                    alt={`Page ${pageIndex + 1}`}
                    draggable={false}
                    oncreate={thumbnailLifecycle.oncreate}
                    onupdate={thumbnailLifecycle.onupdate}
                    ondestroy={thumbnailLifecycle.ondestroy}
                />
                <div style={style({
                    ...pageNumberBaseStyle,
                    color: isCurrent ? '#fff' : pageNumberBaseStyle.color,
                    backgroundColor: isCurrent ? '#2563EB' : pageNumberBaseStyle.backgroundColor,
                })}>
                    #{pageIndex + 1}
                </div>
            </div>
            <div
                datatest={`list-view-comment-${pageIndex}`}
                style={style({
                    width: '100%',
                    minHeight: '40px',
                    maxHeight: '64px',
                    overflow: 'hidden',
                    fontSize: '11px',
                    lineHeight: '1.35',
                    border: '1px solid #ddd',
                    borderRadius: '2px',
                    padding: '2px 4px',
                    marginTop: '2px',
                    boxSizing: 'border-box',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all',
                    backgroundColor: showGreenStyle ? '#43a047' : '#fff',
                    color: showGreenStyle ? '#fff' : '#333',
                })}
            >
                {comment}
            </div>
        </div>
    );
};

const EditableListViewItem = ({
    pageIndex,
    thumbnailSource,
    thumbnailHeight,
    comment,
    isCommentChanged,
    itemSize,
    isDragging,
    showLeftIndicator,
    showRightIndicator,
    sortable,
    isCurrent,
    actions,
}: EditableProps) => {
    const containerStyle = style({
        width: px(itemSize),
        minWidth: px(itemSize),
        padding: '4px',
        boxSizing: 'border-box',
        opacity: isDragging ? 0.5 : 1,
        border: isCurrent ? '2px solid #2563EB' : '2px solid transparent',
        borderRadius: '4px',
        backgroundColor: 'transparent',
        cursor: sortable ? 'grab' : 'default',
        transition: 'opacity 0.2s',
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
    });

    const indicatorStyle = style({
        position: 'absolute',
        top: '0',
        width: '3px',
        height: '100%',
        backgroundColor: '#2196F3',
        borderRadius: '1px',
        zIndex: 10,
    });

    const thumbnailStyle = thumbnailStyleOf(thumbnailHeight, itemSize);

    const pageNumberStyle = style({
        ...pageNumberBaseStyle,
        cursor: 'pointer',
    });

    const hasComment = comment !== '';
    const showGreenStyle = hasComment && isCommentChanged;

    const textareaStyle = style({
        width: '100%',
        minHeight: '40px',
        fontSize: '11px',
        border: '1px solid #ddd',
        borderRadius: '2px',
        padding: '2px 4px',
        boxSizing: 'border-box',
        resize: 'none',
        fontFamily: 'inherit',
        backgroundColor: showGreenStyle ? '#43a047' : '#fff',
        color: showGreenStyle ? '#fff' : '#333',
    });

    const fieldAreaStyle = {
        ...style({
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-end',
            flexGrow: 1,
            userSelect: 'none',
            cursor: sortable ? 'grab' : 'default',
        }),
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
    };
    const thumbnailLifecycle = lazyThumbnail(thumbnailSource);

    const handleTouchStart = (e: TouchEvent) => {
        if (!sortable) return;
        if (e.touches.length !== 1) return;

        const touch = e.touches[0];
        touchDragState.startX = touch.clientX;
        touchDragState.startY = touch.clientY;

        clearTouchTimer();
        touchDragState.timer = setTimeout(() => {
            touchDragState.isDragging = true;
            touchDragState.timer = null;
            actions.onDragStart(pageIndex);
        }, LONG_PRESS_DURATION);
    };

    const handleTouchMove = (e: TouchEvent) => {
        if (!sortable) return;
        if (e.touches.length !== 1) return;

        const touch = e.touches[0];
        const dx = Math.abs(touch.clientX - touchDragState.startX);
        const dy = Math.abs(touch.clientY - touchDragState.startY);

        if (!touchDragState.isDragging && (dx > touchDragState.dragThreshold || dy > touchDragState.dragThreshold)) {
            clearTouchTimer();
        }

        // ドラッグ中はスクロールを防止し、イベントを親に伝播させる
        if (touchDragState.isDragging) {
            e.preventDefault();
        }
    };

    const handleTouchEnd = () => {
        if (!sortable) return;
        clearTouchTimer();
        if (touchDragState.isDragging) {
            touchDragState.isDragging = false;
        }
    };

    return (
        <div
            key={`list-view-item-${pageIndex}`}
            datatest={`list-view-item-${pageIndex}`}
            style={containerStyle}
            draggable={sortable}
            ondragstart={(e: DragEvent) => {
                if (!sortable) return;
                if (e.dataTransfer) {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(pageIndex));
                }
                actions.onDragStart(pageIndex);
            }}
            ondragover={(e: DragEvent) => {
                if (!sortable) return;
                e.preventDefault();
                if (e.dataTransfer) {
                    e.dataTransfer.dropEffect = 'move';
                }
                actions.onDragOver(pageIndex, e);
            }}
            ondragleave={() => {
                if (!sortable) return;
                actions.onDragLeave();
            }}
            ondrop={(e: DragEvent) => {
                if (!sortable) return;
                e.preventDefault();
                actions.onDrop();
            }}
            ondragend={() => {
                if (!sortable) return;
                actions.onDragEnd();
            }}
            oncontextmenu={(e: Event) => {
                e.preventDefault();
            }}
        >
            {showLeftIndicator && (
                <div
                    key="left-indicator"
                    datatest="drop-indicator-left"
                    style={{ ...indicatorStyle, left: '-6px' }}
                />
            )}
            {showRightIndicator && (
                <div
                    key="right-indicator"
                    datatest="drop-indicator-right"
                    style={{ ...indicatorStyle, right: '-6px' }}
                />
            )}
            <div
                style={fieldAreaStyle}
                ontouchstart={handleTouchStart}
                ontouchmove={handleTouchMove}
                ontouchend={handleTouchEnd}
                ontouchcancel={handleTouchEnd}
                onclick={() => {
                    if (!touchDragState.isDragging) {
                        actions.onItemClick(pageIndex);
                    }
                }}
                oncontextmenu={(e: Event) => {
                    e.preventDefault();
                }}
            >
                <img
                    style={thumbnailStyle}
                    alt={`Page ${pageIndex + 1}`}
                    oncreate={thumbnailLifecycle.oncreate}
                    onupdate={thumbnailLifecycle.onupdate}
                    ondestroy={thumbnailLifecycle.ondestroy}
                />
                <div
                    style={pageNumberStyle}
                    onclick={(e: MouseEvent) => {
                        e.stopPropagation();
                        actions.onPageClick(pageIndex);
                    }}
                >
                    #{pageIndex + 1}
                </div>
            </div>
            <textarea
                style={textareaStyle}
                value={comment}
                placeholder={i18n.EditorUi.CommentPlaceholder()}
                oninput={(e: Event) => {
                    const target = e.target as HTMLTextAreaElement;
                    actions.onCommentChange(pageIndex, target.value);
                }}
                ondragstart={(e: DragEvent) => {
                    e.stopPropagation();
                }}
                ontouchstart={(e: TouchEvent) => {
                    e.stopPropagation();
                }}
                draggable={false}
            />
        </div>
    );
};
