import sharp from "sharp";
export async function normalizeCover(value) {
  const reject = () => {
    throw Object.assign(Error("封面格式錯誤"), {
      status: 400,
      publicMessage:
        "請使用 1 MB 以內、最多 1600 萬畫素的單張 JPEG、PNG 或 WebP 圖片",
    });
  };
  if (typeof value !== "string") reject();
  const match = value.match(
    /^data:image\/(jpeg|png|webp);base64,([a-z0-9+/]+=*)$/i,
  );
  if (!match) reject();
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > 1048576 || bytes.toString("base64") !== match[2]) reject();
  try {
    const source = sharp(bytes, {
      limitInputPixels: 16000000,
      failOn: "warning",
    });
    const meta = await source.metadata();
    if (meta.format !== match[1] || (meta.pages || 1) !== 1) reject();
    return await source
      .rotate()
      .resize(960, 420, { fit: "cover" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    reject();
  }
}
