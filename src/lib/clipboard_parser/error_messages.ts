import { i18n } from '../../locales/keys';
import { ClipboardImageError, ClipboardImageErrorKey } from './types';

const IMAGE_ERROR_MESSAGES: Record<ClipboardImageErrorKey, () => string> = {
    'Clipboard.Errors.InvalidImageRatio': i18n.Clipboard.Errors.InvalidImageRatio,
    'Clipboard.Errors.TooManyUnknownColors': i18n.Clipboard.Errors.TooManyUnknownColors,
    'Clipboard.Errors.CanvasError': i18n.Clipboard.Errors.CanvasError,
    'Clipboard.Errors.ImageDecodeFailed': i18n.Clipboard.Errors.ImageDecodeFailed,
    'Clipboard.Errors.PermissionDenied': i18n.Clipboard.Errors.PermissionDenied,
    'Clipboard.Errors.FieldNotDetected': i18n.Clipboard.Errors.FieldNotDetected,
};

export const getClipboardImageErrorMessage = (imageError: ClipboardImageError): string => {
    const resolver = IMAGE_ERROR_MESSAGES[imageError.errorKey];
    return resolver ? resolver() : imageError.error;
};

export const getUnknownCellsWarningMessage = (count: number): string => {
    return i18n.Clipboard.Warnings.UnknownCells(count);
};
