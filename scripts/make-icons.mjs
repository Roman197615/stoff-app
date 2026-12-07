// Erzeugt die App-Symbole (PNG) ohne zusätzliche Werkzeuge.
// Motiv: ein Stoff-Fleckerl mit Zickzack-Kante (Zackenschere) auf Tannengrün.
// Aufruf: npm run make-icons
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const GREEN = [47, 74, 58];
const CREAM = [243, 233, 214];
const OCHRE = [201, 138, 59];
const SHADOW = [32, 52, 41];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const S = 4; // 4×4 Unterabtastung für weiche Kanten
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const c = pixel((x + (sx + 0.5) / S) / size, (y + (sy + 0.5) / S) / size);
        if (c) { r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3]; }
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = a ? Math.round(r / a) : 0;
      raw[o + 1] = a ? Math.round(g / a) : 0;
      raw[o + 2] = a ? Math.round(b / a) : 0;
      raw[o + 3] = Math.round((a / (S * S)) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const tri = (t) => Math.abs(((t % 1) + 1) % 1 - 0.5) * 2; // Dreieckswelle 0..1

// Fleckerl in Koordinaten 0..1; scale < 1 verkleinert es (Sicherheitszone für "maskable").
function swatch(u, v, scale) {
  const cx = (u - 0.5) / scale + 0.5, cy = (v - 0.5) / scale + 0.5;
  const lo = 0.24, hi = 0.76, teeth = 9, amp = 0.025;
  const right = hi - amp * tri((cy - lo) * teeth / (hi - lo));
  const bottom = hi - amp * tri((cx - lo) * teeth / (hi - lo));
  const inside = (dx, dy) => {
    const px = cx - dx, py = cy - dy;
    const r = hi - amp * tri((py - lo) * teeth / (hi - lo));
    const bt = hi - amp * tri((px - lo) * teeth / (hi - lo));
    return px >= lo && py >= lo && px <= r && py <= bt;
  };
  if (cx >= lo && cy >= lo && cx <= right && cy <= bottom) {
    const stripe = ((cx + cy) * 9) % 1;
    return stripe < 0.22 ? OCHRE : CREAM;
  }
  if (inside(0.025, 0.03)) return SHADOW;
  return null;
}

function icon(maskable) {
  return (u, v) => {
    if (!maskable) {
      const r = 0.2, dx = Math.max(r - u, 0, u - (1 - r)), dy = Math.max(r - v, 0, v - (1 - r));
      if (dx * dx + dy * dy > r * r) return null; // runde Ecken, außen durchsichtig
    }
    const c = swatch(u, v, maskable ? 0.78 : 1) ?? GREEN;
    return [...c, 1];
  };
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', png(192, icon(false)));
writeFileSync('public/icons/icon-512.png', png(512, icon(false)));
writeFileSync('public/icons/icon-maskable-512.png', png(512, icon(true)));
console.log('Symbole geschrieben: public/icons/');
