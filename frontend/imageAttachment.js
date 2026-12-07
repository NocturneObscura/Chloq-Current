// Shared synchronous transport admission. Declared MIME/encoding is not image decoding.
(() => {
  'use strict';
  const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
  const IMAGE_MIME_TYPES = Object.freeze(['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif']);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const maxEncoded = 4 * Math.ceil(MAX_IMAGE_BYTES / 3);
  function fail(code, status = 400) {
    throw Object.assign(new Error(code), { code, status });
  }
  function parseImageDataUrl(value) {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string') fail('IMAGE_INPUT_INVALID');
    if (value.length > maxEncoded + 32) fail('IMAGE_INPUT_LIMIT', 413);
    const comma = value.indexOf(',');
    if (comma < 0 || comma > 31) fail('IMAGE_INPUT_INVALID');
    const header = value.slice(0, comma);
    if (!/^data:image\/[a-z0-9.+-]+;base64$/.test(header)) fail('IMAGE_INPUT_INVALID');
    const mimeType = header.slice(5, -7);
    if (!IMAGE_MIME_TYPES.includes(mimeType)) fail('IMAGE_INPUT_UNSUPPORTED');
    const data = value.slice(comma + 1), length = data.length;
    if (!length || length % 4) fail('IMAGE_INPUT_INVALID');
    if (length > maxEncoded) fail('IMAGE_INPUT_LIMIT', 413);
    const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
    const meaningful = data.slice(0, length - padding);
    if (/[^A-Za-z0-9+/]/.test(meaningful)) fail('IMAGE_INPUT_INVALID');
    const finalSextet = alphabet.indexOf(meaningful.at(-1));
    if ((padding === 2 && (finalSextet & 15)) || (padding === 1 && (finalSextet & 3))) fail('IMAGE_INPUT_INVALID');
    const byteLength = length / 4 * 3 - padding;
    if (byteLength > MAX_IMAGE_BYTES) fail('IMAGE_INPUT_LIMIT', 413);
    return Object.freeze({ mimeType, data, byteLength });
  }
  globalThis.chloqImageAttachment = Object.freeze({ MAX_IMAGE_BYTES, IMAGE_MIME_TYPES, parseImageDataUrl });
})();
