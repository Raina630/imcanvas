export const GRAPHIC_FIELD_MAX_LENGTH = 16;
export const limitGraphicField = value => Array.from(String(value || '')).slice(0, GRAPHIC_FIELD_MAX_LENGTH).join('');
