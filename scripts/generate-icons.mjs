// Generates the PWA icons (PNG) with no dependencies: an ember ring on ink.
// Run: npm run icons
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const BG = [12, 14, 17];
const ACCENT = [255, 122, 61];

function crc32(buf) {
  let c,
    crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const SS = 4; // supersampling for anti-aliasing
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const c = pixel((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size);
          acc = acc.map((v, i) => v + c[i]);
        }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = Math.round(acc[0] / SS / SS);
      raw[o + 1] = Math.round(acc[1] / SS / SS);
      raw[o + 2] = Math.round(acc[2] / SS / SS);
      raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// scale < 1 shrinks the mark into the maskable safe zone.
function mark(scale) {
  const outer = 0.3 * scale,
    inner = 0.19 * scale,
    dot = 0.07 * scale;
  return (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5);
    // ring with a gap at the top-right, like a nearly closed progress ring
    const ang = Math.atan2(v - 0.5, u - 0.5);
    const inGap = ang > -1.25 && ang < -0.55;
    if (d <= dot) return ACCENT;
    if (d >= inner && d <= outer && !inGap) return ACCENT;
    return BG;
  };
}

mkdirSync("public/icons", { recursive: true });
writeFileSync("public/icons/icon-192.png", png(192, mark(1)));
writeFileSync("public/icons/icon-512.png", png(512, mark(1)));
writeFileSync("public/icons/icon-maskable-512.png", png(512, mark(0.75)));
writeFileSync("public/icons/apple-touch-icon.png", png(180, mark(0.9)));
writeFileSync(
  "public/favicon.svg",
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0c0e11"/><circle cx="32" cy="32" r="15.5" fill="none" stroke="#ff7a3d" stroke-width="7" stroke-dasharray="80 18" transform="rotate(-20 32 32)"/><circle cx="32" cy="32" r="4.5" fill="#ff7a3d"/></svg>\n`,
);
console.log("Icons written to public/icons and public/favicon.svg");
