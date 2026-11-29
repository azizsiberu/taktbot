import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/web/public');

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0;
    rgba.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function inRoundedRect(x, y, rx, ry, rw, rh, radius) {
  const cx = Math.max(rx + radius, Math.min(x, rx + rw - radius));
  const cy = Math.max(ry + radius, Math.min(y, ry + rh - radius));
  if (x >= rx + radius && x <= rx + rw - radius && y >= ry && y <= ry + rh) return true;
  if (y >= ry + radius && y <= ry + rh - radius && x >= rx && x <= rx + rw) return true;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function renderTaktIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const s = (v) => (v / 64) * size;

  const setPixel = (x, y, r, g, b, a = 255) => {
    const idx = (y * size + x) * 4;
    if (a === 255) {
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    } else {
      const alpha = a / 255;
      rgba[idx] = Math.round(r * alpha + rgba[idx] * (1 - alpha));
      rgba[idx + 1] = Math.round(g * alpha + rgba[idx + 1] * (1 - alpha));
      rgba[idx + 2] = Math.round(b * alpha + rgba[idx + 2] * (1 - alpha));
      rgba[idx + 3] = 255;
    }
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Base canvas #0A0A0A
      setPixel(x, y, 10, 10, 10, 255);

      // Hairline rounded frame
      const outer = inRoundedRect(x, y, s(2), s(2), s(60), s(60), s(12));
      const inner = inRoundedRect(x, y, s(4), s(4), s(56), s(56), s(10.5));
      if (outer && !inner) {
        setPixel(x, y, 255, 255, 255, 38);
      }

      // Left tempo bar
      if (inRoundedRect(x, y, s(17), s(24), s(4), s(22), s(2))) {
        setPixel(x, y, 244, 244, 244, 115);
      }
      // Center tempo bar
      if (inRoundedRect(x, y, s(30), s(16), s(4), s(32), s(2))) {
        setPixel(x, y, 244, 244, 244, 255);
      }
      // Right tempo bar
      if (inRoundedRect(x, y, s(43), s(22), s(4), s(24), s(2))) {
        setPixel(x, y, 244, 244, 244, 115);
      }
      // Framer Blue beat dot (#0099FF)
      const dx = x - s(32);
      const dy = y - s(24);
      const rad = s(5.2);
      if (dx * dx + dy * dy <= rad * rad) {
        setPixel(x, y, 0, 153, 255, 255);
      }
    }
  }

  return encodePng(size, size, rgba);
}

fs.mkdirSync(publicDir, { recursive: true });
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), renderTaktIcon(180));
fs.writeFileSync(path.join(publicDir, 'icon-192.png'), renderTaktIcon(192));
fs.writeFileSync(path.join(publicDir, 'icon-512.png'), renderTaktIcon(512));
console.log('Generated Takt PNG icons in', publicDir);
