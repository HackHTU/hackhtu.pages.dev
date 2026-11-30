/**
 * 最小 store-only（不压缩）ZIP 生成器，用于把多页 PNG 打包下载。
 * 页面本身是已压缩的 PNG，再压缩收益极小，因此不为下载打包引入压缩依赖。
 * 文件名含中文，按 ZIP 规范置位 UTF-8 标志（general purpose bit 11）。
 */
/* oxlint-disable no-bitwise -- CRC32 与 ZIP 二进制头是位运算算法，位操作不可替代 */
/* oxlint-disable no-inline-comments, func-style, prefer-for-of -- 字节布局注释紧跟字段更可读 */

interface ZipEntry {
  name: string;
  /** 必须是 ArrayBuffer 支撑的数组（`new Uint8Array(await blob.arrayBuffer())`），才能作为 BlobPart。 */
  data: Uint8Array<ArrayBuffer>;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);

  for (let value = 0; value < 256; value += 1) {
    let current = value;

    for (let bit = 0; bit < 8; bit += 1) {
      current =
        (current & 1) === 1 ? 0xed_b8_83_20 ^ (current >>> 1) : current >>> 1;
    }

    table[value] = current >>> 0;
  }

  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xff_ff_ff_ff;

  for (let index = 0; index < data.length; index += 1) {
    crc = CRC32_TABLE[(crc ^ data[index]) & 0xff] ^ (crc >>> 8);
  }

  return (crc ^ 0xff_ff_ff_ff) >>> 0;
}

/** 把若干文件打包成 store-only ZIP Blob（条目时间戳取当前本地时间）。 */
export function createZipBlob(entries: ZipEntry[]): Blob {
  const encoder = new TextEncoder();
  const now = new Date();

  const dosTime =
    (now.getHours() << 11) |
    (now.getMinutes() << 5) |
    Math.floor(now.getSeconds() / 2);

  const dosDate =
    ((now.getFullYear() - 1980) << 9) |
    ((now.getMonth() + 1) << 5) |
    now.getDate();

  const localChunks: Uint8Array<ArrayBuffer>[] = [];
  const centralChunks: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const checksum = crc32(entry.data);
    const localBuffer = new ArrayBuffer(30);
    const local = new DataView(localBuffer);
    local.setUint32(0, 0x04_03_4b_50, true);
    local.setUint16(4, 20, true); // version needed
    local.setUint16(6, 0x08_00, true); // flags: UTF-8 文件名
    local.setUint16(8, 0, true); // method: store（不压缩）
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, checksum, true);
    local.setUint32(18, entry.data.length, true);
    local.setUint32(22, entry.data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true); // extra length
    localChunks.push(new Uint8Array(localBuffer), name, entry.data);

    const centralBuffer = new ArrayBuffer(46);
    const central = new DataView(centralBuffer);
    central.setUint32(0, 0x02_01_4b_50, true);
    central.setUint16(4, 20, true); // version made by
    central.setUint16(6, 20, true); // version needed
    central.setUint16(8, 0x08_00, true); // flags: UTF-8 文件名
    central.setUint16(10, 0, true); // method: store
    central.setUint16(12, dosTime, true);
    central.setUint16(14, dosDate, true);
    central.setUint32(16, checksum, true);
    central.setUint32(20, entry.data.length, true);
    central.setUint32(24, entry.data.length, true);
    central.setUint16(28, name.length, true);
    central.setUint32(42, offset, true); // local header 偏移
    centralChunks.push(new Uint8Array(centralBuffer), name);

    offset += 30 + name.length + entry.data.length;
  }

  const centralSize = centralChunks.reduce(
    (sum, chunk) => sum + chunk.length,
    0
  );

  const eocdBuffer = new ArrayBuffer(22);
  const eocd = new DataView(eocdBuffer);
  eocd.setUint32(0, 0x06_05_4b_50, true);
  eocd.setUint16(8, entries.length, true);
  eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, centralSize, true);
  eocd.setUint32(16, offset, true);

  return new Blob(
    [...localChunks, ...centralChunks, new Uint8Array(eocdBuffer)],
    { type: "application/zip" }
  );
}
