import { Client as MinioClient } from "minio";
import { config } from "./config.js";
import { logger } from "./logger.js";

export const minio = new MinioClient(config.minio);

export interface MinioObject {
  name: string;
  size: number;
  lastModified?: Date;
}

export async function listObjects(bucket: string, prefix = "", recursive = false): Promise<MinioObject[]> {
  const stream = minio.listObjectsV2(bucket, prefix, recursive);
  const out: MinioObject[] = [];
  for await (const obj of stream) {
    if (obj.name) out.push({ name: obj.name, size: obj.size ?? 0, lastModified: obj.lastModified });
  }
  return out;
}

export async function downloadObject(bucket: string, key: string, destPath: string): Promise<void> {
  await minio.fGetObject(bucket, key, destPath);
}

let artifactBucketReady = false;
export async function putArtifact(objectName: string, filePath: string): Promise<string> {
  const bucket = config.minio.artifactBucket;
  if (!artifactBucketReady) {
    if (!(await minio.bucketExists(bucket))) {
      await minio.makeBucket(bucket);
      logger.info({ bucket }, "created artifact bucket");
    }
    artifactBucketReady = true;
  }
  await minio.fPutObject(bucket, objectName, filePath);
  return `s3://${bucket}/${objectName}`;
}
