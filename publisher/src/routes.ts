import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { config } from "./config.js";
import { beginLogin, closeLoginSession, getTask, listObjects, listTasks, loginScreenshot, probeLogin, submitPublish } from "./service.js";
import { registerFile, uploadedFileName } from "./files.js";

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, config.uploadDir),
    filename: (_req, file, cb) => cb(null, uploadedFileName(file.originalname)),
  }),
});

const publishSchema = z.object({
  source: z.discriminatedUnion("type", [
    z.object({ type: z.literal("minio"), bucket: z.string().min(1), key: z.string().min(1) }),
    z.object({ type: z.literal("file"), fileId: z.string().uuid() }),
  ]),
  title: z.string().min(1).max(100),
  description: z.string().max(2000).optional(),
  tags: z.array(z.string().min(1)).max(20).optional(),
});

export const router = Router();

router.get("/healthz", (_req, res) => {
  res.json({ ok: true });
});

router.post("/api/v1/publish", async (req, res) => {
  const parsed = publishSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const task = submitPublish(parsed.data);
  res.status(202).json({ taskId: task.id, status: task.status });
});

router.get("/api/v1/tasks", (req, res) => {
  res.json(listTasks(Number(req.query.limit ?? 50)));
});

router.get("/api/v1/tasks/:id", (req, res) => {
  const task = getTask(req.params.id);
  if (!task) {
    res.status(404).json({ error: "task not found" });
    return;
  }
  res.json(task);
});

// Direct file upload; returns a fileId usable as a publish source.
router.post("/api/v1/files", upload.single("file"), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'multipart field "file" is required' });
    return;
  }
  res.status(201).json({ fileId: registerFile(req.file.path), name: req.file.originalname, size: req.file.size });
});

// MinIO browser: list objects for the internal file picker UI.
router.get("/api/v1/files/minio", async (req, res, next) => {
  try {
    const bucket = String(req.query.bucket ?? "");
    if (!bucket) {
      res.status(400).json({ error: "query param bucket is required" });
      return;
    }
    const objects = await listObjects(bucket, String(req.query.prefix ?? ""), req.query.recursive === "true");
    res.json({ bucket, objects });
  } catch (err) {
    next(err);
  }
});

router.get("/api/v1/login/status", async (_req, res, next) => {
  try {
    res.json({ loggedIn: await probeLogin() });
  } catch (err) {
    next(err);
  }
});

// 扫码登录: start 打开登录页 -> screenshot 获取二维码(手机抖音扫码) -> status 确认 -> close 释放 profile
router.post("/api/v1/login/start", async (_req, res, next) => {
  try {
    await beginLogin();
    res.json({ started: true, screenshot: "/api/v1/login/screenshot" });
  } catch (err) {
    next(err);
  }
});

router.get("/api/v1/login/screenshot", async (_req, res, next) => {
  try {
    const png = await loginScreenshot();
    if (!png) {
      res.status(404).json({ error: "no active login session; POST /api/v1/login/start first" });
      return;
    }
    res.type("png").send(png);
  } catch (err) {
    next(err);
  }
});

router.post("/api/v1/login/close", async (_req, res, next) => {
  try {
    await closeLoginSession();
    res.json({ closed: true });
  } catch (err) {
    next(err);
  }
});
