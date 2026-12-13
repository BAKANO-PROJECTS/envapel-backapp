import { model, Schema } from "mongoose";
import { env } from "../config/env";
import { CustomError } from "../errors/customError.error";

export const Media = model(
  "Media",
  new Schema({ mime: String, bytes: Buffer }, { timestamps: true }),
);

export async function storeMedia(bytes: Buffer) {
  const mime =
    bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
      ? "image/png"
      : bytes.subarray(0, 3).toString("hex") === "ffd8ff"
        ? "image/jpeg"
        : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"
          ? "image/webp"
          : null;
  if (!mime || bytes.length > 4000000)
    throw new CustomError("Usa JPG, PNG o WebP de hasta 4 MB", 400);
  const doc = await Media.create({ mime, bytes });
  return { url: env.MEDIA_ORIGIN + "/api/media/" + doc.id, publicId: "mongo:" + doc.id };
}
