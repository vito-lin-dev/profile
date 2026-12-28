/**
 * Width and height of a PNG, JPEG, WebP or GIF, read from the file header,
 * or of an SVG, read from its width/height attributes or its viewBox.
 *
 * The build writes them onto every <img>, so the browser reserves the right
 * space before the image arrives and the text below it does not jump
 * (cumulative layout shift). Reading headers by hand keeps the build free of
 * npm packages; each format stores its size in a fixed, documented place.
 *
 * @param {Buffer} buf  the first bytes of the file (the whole file is fine)
 * @returns {{ width: number, height: number } | null}
 */
export function imageSize(buf) {
  if (!buf || buf.length < 24) return null;

  // PNG: 8-byte signature, then the IHDR chunk with width and height (big-endian).
  if (buf.readUInt32BE(0) === 0x89504e47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }

  // GIF: "GIF8", then width and height (little-endian) at bytes 6 and 8.
  if (buf.toString("ascii", 0, 4) === "GIF8") {
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }

  // WebP: "RIFF....WEBP", then one of three chunk types.
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8 ") {
      // Lossy: 14-bit width and height after the frame tag.
      return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === "VP8L") {
      // Lossless: 14-bit width-1 and height-1 packed after a signature byte.
      const bits = buf.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8X") {
      // Extended: 24-bit canvas width-1 and height-1.
      return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
    }
    return null;
  }

  // JPEG: walk the segments until a start-of-frame (SOFn) marker, which holds
  // height then width (big-endian).
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) return null;
      const marker = buf[i + 1];
      const length = buf.readUInt16BE(i + 2);
      const isStartOfFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
      if (isStartOfFrame) return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      i += 2 + length;
    }
  }

  // SVG: text. The root element's width and height in pixels, or else the
  // last two numbers of its viewBox.
  const head = buf.toString("utf8", 0, 2048);
  const svg = head.match(/<svg\b[^>]*>/);
  if (svg) {
    const attr = (name) => svg[0].match(new RegExp(`\\s${name}="([\\d.]+)(?:px)?"`))?.[1];
    const box = svg[0].match(/\sviewBox="[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)"/);
    const width = Number(attr("width") || box?.[1]);
    const height = Number(attr("height") || box?.[2]);
    if (width > 0 && height > 0) return { width: Math.round(width), height: Math.round(height) };
  }

  return null;
}
