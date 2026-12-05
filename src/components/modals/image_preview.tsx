import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import {
    ImagePreviewFormat,
    ImagePreviewLayout,
    ImagePreviewState,
    resources,
} from '../../states';
import { i18n } from '../../locales/keys';
import { Icon } from '../atomics/icons';
import { CSSProperties } from 'typestyle/lib/types';

declare const M: any;

interface ImagePreviewModalProps {
    preview: ImagePreviewState;
    treeEnabled: boolean;
    exportScope: 'all' | 'left';
    pageCount: number;
    selectedPathPageCount: number;
    exportShowPageNumbers: boolean;
    exportShowComments: boolean;
    gifFrameDelayMs: number;
    optionsOpen: boolean;
    actions: {
        closeImagePreviewModal: () => void;
        returnToExportFromImagePreview: () => void;
        setImagePreviewFormat: (data: { format: ImagePreviewFormat }) => void;
        setImagePreviewLayout: (data: { layout: ImagePreviewLayout }) => void;
        toggleImagePreviewZoom: () => void;
        setImagePreviewScope: (data: { scope: 'all' | 'left' }) => void;
        setImagePreviewShowPageNumbers: (data: { enabled: boolean }) => void;
        setImagePreviewShowComments: (data: { enabled: boolean }) => void;
        setImagePreviewGifFrameDelay: (data: { delayMs: number }) => void;
        setImagePreviewOptionsOpen: (data: { open: boolean }) => void;
        downloadPreviewImage: () => void;
        copyPreviewImageToClipboard: () => void;
    };
}

export const ImagePreviewModal: Component<ImagePreviewModalProps> = (
    {
        preview,
        treeEnabled,
        exportScope,
        pageCount,
        selectedPathPageCount,
        exportShowPageNumbers,
        exportShowComments,
        gifFrameDelayMs,
        optionsOpen,
        actions,
    },
) => {
    const destroy = () => {
        const modal = resources.modals.imagePreview;
        resources.modals.imagePreview = undefined;
        if (modal !== undefined) {
            modal.close();
        }
    };

    const close = (event?: Event) => {
        if (event !== undefined) {
            event.preventDefault();
        }
        actions.closeImagePreviewModal();
        destroy();
    };

    const backToExport = (event: Event) => {
        event.preventDefault();
        destroy();
        actions.returnToExportFromImagePreview();
    };

    const oncreate = (element: HTMLDivElement) => {
        const instance = M.Modal.init(element, {
            onCloseStart: () => {
                resources.modals.imagePreview = undefined;
                actions.closeImagePreviewModal();
            },
        });

        instance.open();
        resources.modals.imagePreview = instance;
    };

    const ondestroy = () => {
        destroy();
    };

    const isExportSource = preview.source === 'export';
    const isGif = preview.format === 'gif';
    const isActualZoom = preview.zoomMode === 'actual';
    const hasPreview = preview.previewUrl !== null && preview.error === null;
    const canSwitchLayout = isExportSource && treeEnabled && !isGif && exportScope === 'all';
    const effectiveLayout: ImagePreviewLayout = canSwitchLayout ? preview.layout : 'list';
    const copyDisabled = isGif || !hasPreview;

    const modalStyle = style({
        maxHeight: '90%',
        maxWidth: px(680),
        width: `calc(100% - ${px(24)})`,
    });

    const contentStyle = style({
        padding: '16px 16px 8px 16px',
        textAlign: 'left',
    });

    const headerStyle = style({
        alignItems: 'center',
        display: 'flex',
        gap: px(8),
        justifyContent: 'space-between',
        margin: '0px 0px 10px 0px',
    });

    const titleStyle = style({
        fontSize: px(20),
        fontWeight: 'bold',
        margin: '0px',
        whiteSpace: 'nowrap',
    });

    const zoomButtonStyle = style({
        alignItems: 'center',
        backgroundColor: '#fff',
        border: '1px solid #d0d0d0',
        borderRadius: px(16),
        color: '#424242',
        cursor: 'pointer',
        display: 'inline-flex',
        flex: '0 0 auto',
        fontSize: px(12),
        gap: px(4),
        lineHeight: px(18),
        padding: '4px 10px',
        whiteSpace: 'nowrap',
    });

    const stageMaxHeight = isExportSource && optionsOpen ? '42vh' : '54vh';
    const actualMaxHeight = isExportSource && optionsOpen ? '50vh' : '60vh';

    const stageStyle = style({
        alignItems: isActualZoom ? 'flex-start' : 'center',
        backgroundColor: '#eceff1',
        border: '1px solid #d0d0d0',
        borderRadius: px(4),
        display: 'flex',
        justifyContent: isActualZoom ? 'flex-start' : 'center',
        maxHeight: isActualZoom ? actualMaxHeight : stageMaxHeight,
        minHeight: px(140),
        overflow: isActualZoom ? 'auto' : 'hidden',
        padding: px(8),
    });

    const imageStyle = style(isActualZoom ? {
        cursor: 'zoom-out',
        display: 'block',
        height: 'auto',
        maxHeight: 'none',
        maxWidth: 'none',
        width: 'auto',
    } : {
        cursor: 'zoom-in',
        display: 'block',
        height: 'auto',
        maxHeight: `calc(${stageMaxHeight} - ${px(18)})`,
        maxWidth: '100%',
        objectFit: 'contain',
        width: 'auto',
    });

    const errorStyle = style({
        color: '#c62828',
        fontSize: px(13),
        margin: '0px',
        padding: '16px 8px',
        textAlign: 'center',
    });

    const controlsDetailsStyle = style({
        borderTop: '1px solid #eeeeee',
        marginTop: px(10),
        paddingTop: px(8),
    });

    const controlsSummaryStyle = style({
        color: '#616161',
        cursor: 'pointer',
        fontSize: px(13),
        fontWeight: 'bold',
        outline: 'none',
        userSelect: 'none',
    });

    const controlsBodyStyle = style({
        display: 'grid',
        gap: px(8),
        paddingTop: px(8),
    });

    const controlsRowStyle = style({
        alignItems: 'center',
        display: 'flex',
        flexWrap: 'wrap',
        gap: px(8),
    });

    const segmentGroupStyle = style({
        backgroundColor: '#eceff1',
        borderRadius: px(8),
        display: 'inline-flex',
        flex: '0 1 auto',
        gap: px(2),
        minWidth: '0',
        padding: px(2),
    });

    const segmentButtonBase: CSSProperties = {
        border: 'none',
        borderRadius: px(6),
        cursor: 'pointer',
        fontSize: px(12),
        lineHeight: px(16),
        outline: 'none',
        padding: '4px 10px',
        whiteSpace: 'nowrap',
    };

    const segmentActiveStyle = style({
        ...segmentButtonBase,
        backgroundColor: '#fff',
        boxShadow: '0 1px 2px rgba(0, 0, 0, .2)',
        color: '#1565c0',
        fontWeight: 'bold',
    });

    const segmentInactiveStyle = style({
        ...segmentButtonBase,
        backgroundColor: 'transparent',
        color: '#607d8b',
    });

    const checkboxLabelStyle = style({
        marginRight: px(4),
        whiteSpace: 'nowrap',
    });

    const gifDelayRowStyle = style({
        alignItems: 'center',
        color: '#424242',
        display: 'inline-flex',
        fontSize: px(13),
        gap: px(6),
        whiteSpace: 'nowrap',
    });

    const gifDelayInputStyle = style({
        height: px(28),
        margin: '0px',
        textAlign: 'center',
        width: px(64),
    });

    const actionRowStyle = style({
        display: 'flex',
        gap: px(8),
        marginTop: px(12),
    });

    const buttonBase: CSSProperties = {
        alignItems: 'center',
        display: 'flex',
        flex: '1 1 0',
        gap: px(6),
        height: px(38),
        justifyContent: 'center',
        lineHeight: px(18),
        margin: '0px',
        minWidth: '0',
        padding: '0px 10px',
        textTransform: 'none',
        whiteSpace: 'nowrap',
    };

    const primaryButtonStyle = style(buttonBase);

    const outlineButtonStyle = style({
        ...buttonBase,
        backgroundColor: '#fff',
        border: '1px solid #d0d0d0',
        borderRadius: px(2),
        color: '#424242',
        cursor: 'pointer',
    });

    const disabledOutlineButtonStyle = style({
        ...buttonBase,
        backgroundColor: '#f5f5f5',
        border: '1px solid #e0e0e0',
        borderRadius: px(2),
        color: '#9e9e9e',
        cursor: 'not-allowed',
        opacity: 0.75,
    });

    const hintStyle = style({
        color: '#757575',
        fontSize: px(12),
        lineHeight: px(16),
        margin: '6px 0px 0px 0px',
    });

    const footerStyle = style({
        alignItems: 'center',
        display: 'flex',
        justifyContent: isExportSource ? 'space-between' : 'flex-end',
        padding: '4px 12px',
    });

    const onchangePageNumbers = (event: Event) => {
        actions.setImagePreviewShowPageNumbers({
            enabled: (event.target as HTMLInputElement).checked,
        });
    };

    const onchangeComments = (event: Event) => {
        actions.setImagePreviewShowComments({
            enabled: (event.target as HTMLInputElement).checked,
        });
    };

    const onchangeGifFrameDelay = (event: Event) => {
        const value = parseInt((event.target as HTMLInputElement).value, 10);
        if (!isNaN(value) && value >= 100 && value <= 10000) {
            actions.setImagePreviewGifFrameDelay({ delayMs: value });
        }
    };

    // details の開閉は state と同期させ、次に開いたときも保つ
    const ontoggleOptions = (event: Event) => {
        const open = (event.target as HTMLDetailsElement).open;
        if (open !== optionsOpen) {
            actions.setImagePreviewOptionsOpen({ open });
        }
    };

    return (
        <div key="image-preview-modal-top">
            <div key="mdl-image-preview" datatest="mdl-image-preview" data-source={preview.source}
                 className="modal" style={modalStyle} oncreate={oncreate} ondestroy={ondestroy}>
                <div key="modal-content" className="modal-content" style={contentStyle}>
                    <div key="image-preview-header" style={headerStyle}>
                        <h4 key="image-preview-title" datatest="image-preview-title" style={titleStyle}>
                            {i18n.ImagePreview.Title()}
                        </h4>
                        {hasPreview ? (
                            <button key="btn-image-preview-zoom" datatest="btn-image-preview-zoom" type="button"
                                    style={zoomButtonStyle}
                                    onclick={() => actions.toggleImagePreviewZoom()}>
                                <Icon key="btn-image-preview-zoom-icon" iconSize={16}>
                                    {isActualZoom ? 'fit_screen' : 'zoom_in'}
                                </Icon>
                                {isActualZoom ? i18n.ImagePreview.Zoom.Fit() : i18n.ImagePreview.Zoom.Actual()}
                            </button>
                        ) : undefined}
                    </div>

                    <div key="image-preview-stage" datatest="image-preview-stage" data-zoom={preview.zoomMode}
                         style={stageStyle}>
                        {preview.error !== null ? (
                            <p key="image-preview-error" datatest="image-preview-error" style={errorStyle}>
                                {preview.error}
                            </p>
                        ) : preview.previewUrl !== null ? (
                            <img key={`img-export-preview-${preview.revision}`} datatest="img-export-preview"
                                 data-format={preview.format} data-layout={effectiveLayout}
                                 data-revision={preview.revision}
                                 src={preview.previewUrl} alt={i18n.ImagePreview.Title()}
                                 style={imageStyle}
                                 onclick={() => actions.toggleImagePreviewZoom()}/>
                        ) : undefined}
                    </div>

                    {isExportSource ? (
                        <details key="image-preview-controls" datatest="image-preview-controls"
                                 open={optionsOpen} ontoggle={ontoggleOptions} style={controlsDetailsStyle}>
                            <summary key="image-preview-controls-summary" datatest="image-preview-controls-summary"
                                     style={controlsSummaryStyle}>
                                {i18n.ListViewMenu.Sections.ImageOptions()}
                            </summary>
                            <div key="image-preview-controls-body" style={controlsBodyStyle}>
                                <div key="image-preview-controls-segments" style={controlsRowStyle}>
                                    <div key="image-preview-format" datatest="image-preview-format" role="radiogroup"
                                         aria-label={i18n.ImagePreview.FormatLabel()} style={segmentGroupStyle}>
                                        <button key="btn-preview-format-png" datatest="btn-preview-format-png"
                                                type="button" role="radio"
                                                aria-checked={!isGif ? 'true' : 'false'}
                                                style={!isGif ? segmentActiveStyle : segmentInactiveStyle}
                                                onclick={() => actions.setImagePreviewFormat({ format: 'png' })}>
                                            {i18n.ListViewMenu.Buttons.Png()}
                                        </button>
                                        <button key="btn-preview-format-gif" datatest="btn-preview-format-gif"
                                                type="button" role="radio"
                                                aria-checked={isGif ? 'true' : 'false'}
                                                style={isGif ? segmentActiveStyle : segmentInactiveStyle}
                                                onclick={() => actions.setImagePreviewFormat({ format: 'gif' })}>
                                            {i18n.ListViewMenu.Buttons.Gif()}
                                        </button>
                                    </div>

                                    {canSwitchLayout ? (
                                        <div key="image-preview-layout" datatest="image-preview-layout"
                                             role="radiogroup" aria-label={i18n.ImagePreview.LayoutLabel()}
                                             style={segmentGroupStyle}>
                                            <button key="btn-preview-layout-tree" datatest="btn-preview-layout-tree"
                                                    type="button" role="radio"
                                                    aria-checked={effectiveLayout === 'tree' ? 'true' : 'false'}
                                                    style={effectiveLayout === 'tree'
                                                        ? segmentActiveStyle : segmentInactiveStyle}
                                                    onclick={() => actions.setImagePreviewLayout({ layout: 'tree' })}>
                                                {i18n.ImagePreview.Layouts.Tree()}
                                            </button>
                                            <button key="btn-preview-layout-list" datatest="btn-preview-layout-list"
                                                    type="button" role="radio"
                                                    aria-checked={effectiveLayout === 'list' ? 'true' : 'false'}
                                                    style={effectiveLayout === 'list'
                                                        ? segmentActiveStyle : segmentInactiveStyle}
                                                    onclick={() => actions.setImagePreviewLayout({ layout: 'list' })}>
                                                {i18n.ImagePreview.Layouts.List()}
                                            </button>
                                        </div>
                                    ) : undefined}

                                    {treeEnabled ? (
                                        <div key="image-preview-scope" datatest="image-preview-scope" role="radiogroup"
                                             aria-label={i18n.ListViewMenu.Scope.Label()} style={segmentGroupStyle}>
                                            <button key="btn-preview-scope-all" datatest="btn-preview-scope-all"
                                                    type="button" role="radio"
                                                    aria-checked={exportScope === 'all' ? 'true' : 'false'}
                                                    style={exportScope === 'all'
                                                        ? segmentActiveStyle : segmentInactiveStyle}
                                                    onclick={() => actions.setImagePreviewScope({ scope: 'all' })}>
                                                {i18n.ListViewMenu.Scope.AllWithCount(pageCount)}
                                            </button>
                                            <button key="btn-preview-scope-left" datatest="btn-preview-scope-left"
                                                    type="button" role="radio"
                                                    aria-checked={exportScope === 'left' ? 'true' : 'false'}
                                                    style={exportScope === 'left'
                                                        ? segmentActiveStyle : segmentInactiveStyle}
                                                    onclick={() => actions.setImagePreviewScope({ scope: 'left' })}>
                                                {i18n.ListViewMenu.Scope.LeftToActiveWithCount(selectedPathPageCount)}
                                            </button>
                                        </div>
                                    ) : undefined}
                                </div>

                                <div key="image-preview-controls-options" style={controlsRowStyle}>
                                    <label key="label-preview-page-numbers" style={checkboxLabelStyle}>
                                        <input key="toggle-preview-page-numbers" datatest="toggle-preview-page-numbers"
                                               type="checkbox" checked={exportShowPageNumbers}
                                               onchange={onchangePageNumbers}/>
                                        <span>{i18n.ListViewMenu.ImageOptions.PageNumbers()}</span>
                                    </label>
                                    <label key="label-preview-comments" style={checkboxLabelStyle}>
                                        <input key="toggle-preview-comments" datatest="toggle-preview-comments"
                                               type="checkbox" checked={exportShowComments}
                                               onchange={onchangeComments}/>
                                        <span>{i18n.ListViewMenu.ImageOptions.Comments()}</span>
                                    </label>
                                    {isGif ? (
                                        <div key="preview-gif-delay" style={gifDelayRowStyle}>
                                            <span>{i18n.ListViewMenu.ImageOptions.GifFrameDelay()}</span>
                                            <input key="input-preview-gif-delay" datatest="input-preview-gif-delay"
                                                   type="number" value={gifFrameDelayMs} min={100} max={10000}
                                                   step={100} onchange={onchangeGifFrameDelay}
                                                   style={gifDelayInputStyle}/>
                                            <span>{i18n.ListViewMenu.GifFrameDelayUnit()}</span>
                                        </div>
                                    ) : undefined}
                                </div>
                            </div>
                        </details>
                    ) : undefined}

                    <div key="image-preview-actions" style={actionRowStyle}>
                        <button key="btn-image-preview-copy" datatest="btn-image-preview-copy" type="button"
                                disabled={copyDisabled} aria-disabled={copyDisabled ? 'true' : 'false'}
                                style={copyDisabled ? disabledOutlineButtonStyle : outlineButtonStyle}
                                onclick={() => actions.copyPreviewImageToClipboard()}>
                            <Icon key="btn-image-preview-copy-icon" iconSize={18}>content_copy</Icon>
                            {i18n.ImagePreview.Buttons.Copy()}
                        </button>
                        <button key="btn-image-preview-download" datatest="btn-image-preview-download" type="button"
                                disabled={!hasPreview} aria-disabled={!hasPreview ? 'true' : 'false'}
                                className={`waves-effect waves-light btn red${!hasPreview ? ' disabled' : ''}`}
                                style={primaryButtonStyle}
                                onclick={() => actions.downloadPreviewImage()}>
                            <Icon key="btn-image-preview-download-icon" iconSize={18}>file_download</Icon>
                            {i18n.ImagePreview.Buttons.Download()}
                        </button>
                    </div>

                    {isGif ? (
                        <p key="image-preview-gif-copy-hint" datatest="image-preview-gif-copy-hint" style={hintStyle}>
                            {i18n.ImagePreview.GifCopyUnsupported()}
                        </p>
                    ) : undefined}
                </div>

                <div key="modal-footer" className="modal-footer" style={footerStyle}>
                    {isExportSource ? (
                        <a href="#" key="btn-image-preview-back" datatest="btn-image-preview-back"
                           className="waves-effect waves-teal btn-flat" onclick={backToExport}>
                            {i18n.ImagePreview.Buttons.BackToExport()}
                        </a>
                    ) : undefined}
                    <a href="#" key="btn-image-preview-close" datatest="btn-image-preview-close"
                       className="waves-effect waves-teal btn-flat" onclick={close}>
                        {i18n.ImagePreview.Buttons.Close()}
                    </a>
                </div>
            </div>
        </div>
    );
};
