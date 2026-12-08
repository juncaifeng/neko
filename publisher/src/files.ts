import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";

const registry = new Map<string, string>(); // fileId -> absolute path

export async function ensureDirs(): Promise<void> {
  await mkdir(config.uploadDir, { recursive: true });
  await mkdir(config.artifactDir, { recursive: true });
}

export function registerFile(filePath: string): string {
  const id = randomUUID();
  registry.set(id, path.resolve(filePath));
  return id;
}

export function resolveFile(fileId: string): string {
  const p = registry.get(fileId);
  if (!p) throw new Error(`unknown or expired fileId: ${fileId}`);
  return p;
}

export function uploadedFileName(originalName: string): string {
  const safe = originalName.replace(/[^\w.\-]+/g, "_");
  return `${randomUUID()}-${safe}`;
}
