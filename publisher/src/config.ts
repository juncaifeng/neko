import "node:process";

function bool(v: string | undefined, fallback = false): boolean {
  if (v === undefined || v === "") return fallback;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

export const config = {
  port: Number(process.env.PORT ?? 8000),
  browserProfileDir: process.env.BROWSER_PROFILE_DIR ?? "/data/chromium-profile",
  uploadDir: process.env.UPLOAD_DIR ?? "./uploads",
  artifactDir: process.env.ARTIFACT_DIR ?? "./artifacts",
  minio: {
    endPoint: process.env.MINIO_ENDPOINT ?? "localhost",
    port: Number(process.env.MINIO_PORT ?? 9000),
    useSSL: bool(process.env.MINIO_USE_SSL),
    accessKey: process.env.MINIO_ACCESS_KEY ?? "minioadmin",
    secretKey: process.env.MINIO_SECRET_KEY ?? "minioadmin",
    artifactBucket: process.env.MINIO_ARTIFACT_BUCKET ?? "douyin-artifacts",
  },
  // DRY_RUN=true walks the whole flow but never clicks the final publish button.
  dryRun: bool(process.env.PUBLISH_DRY_RUN),
  taskTimeoutMs: Number(process.env.TASK_TIMEOUT_MS ?? 600_000),
};
