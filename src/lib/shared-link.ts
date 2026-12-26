// Zero-width space to right-to-left mark, word joiner, byte order mark,
// non-breaking space and space, as they arrive in a URL
const INVISIBLE_END = /(?:%E2%80%8[B-F]|%E2%81%A0|%EF%BB%BF|%C2%A0|%20)+(?=\/?$)/i;

/** A path without the invisible characters that pasting can leave on the end */
export const cleanSharedPath = (pathname: string): string => pathname.replace(INVISIBLE_END, "");
