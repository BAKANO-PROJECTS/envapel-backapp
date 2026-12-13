import { Media } from "../services/media.service";
import { Router } from "express";
import { Schema, model } from "mongoose";
import { authMiddleware } from "../middlewares/auth.middleware";
import { adminMiddleware } from "../middlewares/admin.middleware";
import { uploadMiddleware } from "../middlewares/upload.middleware";
import { uploadBuffer } from "../services/cloudinary.service";

const Page = model(
  "SiteContent",
  new Schema(
    {
      _id: String,
      revision: Number,
      fields: Schema.Types.Mixed,
    },
    { minimize: false },
  ),
);
const router = Router();
const protect = [authMiddleware, adminMiddleware];

router.get("/media/:id", async (req, res) => {
  const image = /^[a-f0-9]{24}$/.test(req.params.id) ? await Media.findById(req.params.id) : null;
  if (!image?.bytes || !image.mime) {
    res.sendStatus(404);
    return;
  }
  res
    .set({
      "Cache-Control": "public,max-age=31536000,immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    })
    .type(image.mime)
    .send(image.bytes);
});

router.get("/content", async (_req, res) => {
  const doc = await Page.findById("site").lean();
  res
    .set("Cache-Control", "no-store")
    .json({ revision: doc?.revision ?? 0, fields: doc?.fields ?? {} });
});

router.put("/admin/content", ...protect, async (req, res) => {
  const { revision, fields } = req.body ?? {};
  if (
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !fields ||
    typeof fields !== "object" ||
    Array.isArray(fields) ||
    JSON.stringify(fields).length > 300000 ||
    Object.entries(fields).some(
      ([key, value]) =>
        !/^(site|catalog|copy)_[a-zA-Z0-9_]{1,150}$/.test(key) ||
        typeof value !== "string" ||
        value.length > 6000 ||
        (/_url$/.test(key) && !/^https:\/\/[^\s]+$/i.test(value)),
    )
  ) {
    res.status(400).json({ message: "Revisa los campos y los enlaces HTTPS." });
    return;
  }
  // La revisión evita sobrescribir cambios hechos desde otra pestaña.
  try {
    const doc = await Page.findOneAndUpdate(
      { _id: "site", revision },
      { $set: { fields }, $inc: { revision: 1 } },
      { upsert: revision === 0, new: true },
    );
    if (doc) {
      res.json({ revision: doc.revision, fields });
      return;
    }
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
  res
    .status(409)
    .json({ message: "Hay una publicación más reciente. Copia tus cambios y recarga la página." });
});

router.post(
  "/admin/content/image",
  ...protect,
  uploadMiddleware.single("image"),
  async (req, res) => {
    const file = req.file;
    if (!file || file.size > 4000000 || !/^image\/(jpeg|png|webp)$/.test(file.mimetype)) {
      res.status(400).json({ message: "Selecciona un JPG, PNG o WebP de hasta 4 MB." });
      return;
    }
    const { url } = await uploadBuffer(file.buffer, "envapel-backapp/site");
    res.json({ url });
  },
);
export default router;
