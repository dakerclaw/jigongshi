/* ------------------------------------------------------------------
 * 出勤轻松记 · 微信小程序
 * 版权所有 © 2026 dakerclaw，保留所有权利。
 * 本文件属专有软件，未经授权不得复制、修改、分发或用于商业用途。
 * 详见项目根目录 LICENSE 文件。
 * ------------------------------------------------------------------ */

/**
 * 生成 tabBar「关于」图标
 * 造型：圆环 + 中心圆点（信息/关于的通用符号），风格与现有图标一致：
 *   线宽 6px、圆头、81x81 透明底、仅刻画内部图形。
 * 用法：node tools/make-about-icon.js
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 81;
const COLORS = {
  normal: [0x7a, 0x7a, 0x7a],
  active: [0x00, 0x52, 0xd9],
};

const CX = SIZE / 2;
const CY = SIZE / 2;
const R_OUTER = SIZE / 2 - 2; // 外圈半径（留 2px 边距）
const STROKE = 6; // 线宽，与现有图标接近
const R_INNER = R_OUTER - STROKE; // 内圈半径
const R_DOT = 9; // 中心圆点半径

/** 圆环 + 中心圆点 */
function isAbout(x, y) {
  const dx = x - CX;
  const dy = y - CY;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d <= R_OUTER && d >= R_INNER) return true; // 圆环
  if (d <= R_DOT) return true; // 中心圆点
  return false;
}

let TABLE = null;
function crc32(buf) {
  if (!TABLE) {
    TABLE = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      TABLE[n] = c;
    }
  }
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ TABLE[(crc ^ buf[i]) & 0xff];
  return crc ^ -1;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])) >>> 0, 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/** 3x3 超采样抗锯齿 */
function buildPng(color) {
  const SS = 3;
  const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
  for (let y = 0; y < SIZE; y++) {
    const rowStart = y * (SIZE * 4 + 1);
    raw[rowStart] = 0; // filter: None
    for (let x = 0; x < SIZE; x++) {
      let hits = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          if (isAbout(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS)) hits += 1;
        }
      }
      const i = rowStart + 1 + x * 4;
      raw[i] = color[0];
      raw[i + 1] = color[1];
      raw[i + 2] = color[2];
      raw[i + 3] = Math.round((hits / (SS * SS)) * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const dir = path.resolve(__dirname, '..', 'assets');
fs.writeFileSync(path.join(dir, 'tab-about.png'), buildPng(COLORS.normal));
fs.writeFileSync(path.join(dir, 'tab-about-active.png'), buildPng(COLORS.active));
console.log('已生成 assets/tab-about.png 与 tab-about-active.png');
