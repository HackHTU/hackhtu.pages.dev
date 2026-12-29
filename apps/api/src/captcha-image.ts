const DIGITS = [
  ["01110", "11011", "11011", "11011", "11011", "11011", "01110"],
  ["00110", "01110", "00110", "00110", "00110", "00110", "01111"],
  ["01110", "11011", "00011", "00110", "01100", "11000", "11111"],
  ["11110", "00011", "00011", "01110", "00011", "00011", "11110"],
  ["00011", "00111", "01111", "11011", "11111", "00011", "00011"],
  ["11111", "11000", "11000", "11110", "00011", "11011", "01110"],
  ["01110", "11000", "11000", "11110", "11011", "11011", "01110"],
  ["11111", "00011", "00110", "00110", "01100", "01100", "01100"],
  ["01110", "11011", "11011", "01110", "11011", "11011", "01110"],
  ["01110", "11011", "11011", "01111", "00011", "00011", "01110"],
];

const randomInt = (max: number): number => {
  const [value] = crypto.getRandomValues(new Uint32Array(1));

  return Math.floor((value / 0x1_00_00_00_00) * max);
};

/** 直接输出位图，客户端拿不到逐字字形路径、文本或答案元数据。 */
export const createCaptchaImage = () => {
  let answer = "";
  const width = 200;
  const height = 64;
  const stride = width * 3;
  const bytes = new Uint8Array(54 + stride * height);
  const header = new DataView(bytes.buffer);
  bytes.set([0x42, 0x4d]);
  header.setUint32(2, bytes.length, true);
  header.setUint32(10, 54, true);
  header.setUint32(14, 40, true);
  header.setInt32(18, width, true);
  header.setInt32(22, height, true);
  header.setUint16(26, 1, true);
  header.setUint16(28, 24, true);
  header.setUint32(34, stride * height, true);

  for (let offset = 54; offset < bytes.length; offset += 3) {
    bytes.set([249, 245, 241], offset);
  }

  const pixel = (x: number, y: number, shade: number) => {
    const column = Math.round(x);
    const row = Math.round(y);

    if (column >= 0 && column < width && row >= 0 && row < height) {
      bytes.fill(
        shade,
        54 + (height - row - 1) * stride + column * 3,
        54 + (height - row - 1) * stride + column * 3 + 3
      );
    }
  };

  for (let index = 0; index < 5; index += 1) {
    const digit = randomInt(10);
    answer += String(digit);
    const x = 13 + index * 36;
    const y = 12 + randomInt(7);
    const angle = ((randomInt(19) - 9) * Math.PI) / 180;
    const shade = 25 + randomInt(35);

    for (let py = 0; py < 28; py += 1) {
      for (let px = 0; px < 20; px += 1) {
        if (DIGITS[digit][Math.floor(py / 4)][Math.floor(px / 4)] === "1") {
          pixel(
            x + 10 + (px - 10) * Math.cos(angle) - (py - 14) * Math.sin(angle),
            y + 14 + (px - 10) * Math.sin(angle) + (py - 14) * Math.cos(angle),
            shade
          );
        }
      }
    }
  }

  for (let index = 0; index < 6; index += 1) {
    const start = randomInt(height);
    const middle = randomInt(height);
    const end = randomInt(height);

    for (let x = 0; x < width; x += 1) {
      const t = x / width;
      pixel(
        x,
        (1 - t) ** 2 * start + 2 * (1 - t) * t * middle + t ** 2 * end,
        145 + randomInt(40)
      );
    }
  }

  const encoded = btoa(
    Array.from(bytes, (value) => String.fromCodePoint(value)).join("")
  );

  return { answer, image: `data:image/bmp;base64,${encoded}` };
};
