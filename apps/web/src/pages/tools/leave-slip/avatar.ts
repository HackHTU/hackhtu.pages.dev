/**
 * 头像图片压缩。
 * 原图直接转 base64 存 localStorage 会在图片过大时超出约 5MB 配额导致报错；
 * 头像在假条里只显示为 549×767 的比例（源站示例尺寸），这里等比缩到最长边
 * 600px、转 JPEG 后再保存。
 */

/** 读取文件为 dataURL。 */
const readAsDataUrl = async (file: File) =>
  // oxlint-disable-next-line promise/avoid-new -- FileReader 只能以回调方式使用
  await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener(
      "load",
      () => {
        // oxlint-disable-next-line anti-slop/no-runtime-typeof -- FileReader.readAsDataURL 的结果只可能是 string
        if (typeof reader.result === "string") {
          resolve(reader.result);
        } else {
          reject(new Error("读取图片失败"));
        }
      },
      { once: true }
    );
    reader.addEventListener(
      "error",
      () => {
        reject(reader.error ?? new Error("读取图片失败"));
      },
      { once: true }
    );
    reader.readAsDataURL(file);
  });

/** 解码 dataURL 为 HTMLImageElement。 */
const decodeImage = async (src: string) =>
  // oxlint-disable-next-line promise/avoid-new -- Image 加载只能以回调方式使用
  await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();

    image.addEventListener(
      "load",
      () => {
        resolve(image);
      },
      { once: true }
    );
    image.addEventListener(
      "error",
      () => {
        reject(new Error("解码图片失败"));
      },
      { once: true }
    );
    image.src = src;
  });

/** 读取头像文件并压缩为 dataURL，解码或压缩失败时退回原始 dataURL。 */
export const fileToAvatarDataUrl = async (file: File): Promise<string> => {
  const rawDataUrl = await readAsDataUrl(file);

  try {
    const image = await decodeImage(rawDataUrl);

    const scale = Math.min(
      1,
      600 / Math.max(image.naturalWidth, image.naturalHeight)
    );

    // 尺寸和体积都足够小时保留原图，避免动图等格式被压成静帧。
    if (scale === 1 && file.size <= 300 * 1024) {
      return rawDataUrl;
    }

    const canvas = document.createElement("canvas");

    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

    const context = canvas.getContext("2d");

    if (!context) {
      return rawDataUrl;
    }

    // JPEG 不支持透明通道，先铺白底避免透明 PNG 变黑。
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    return canvas.toDataURL("image/jpeg", 0.85);
  } catch {
    // 解码或压缩失败时退回原始 dataURL，由 localStorage 的写入保护兜底。
    return rawDataUrl;
  }
};
