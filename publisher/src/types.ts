export type TaskStatus =
  | "queued"
  | "resolving_source"
  | "connecting_browser"
  | "uploading"
  | "filling_metadata"
  | "publishing"
  | "success"
  | "needs_manual" // login expired / captcha: a human can take over in neko
  | "failed";

export interface Task {
  id: string;
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
  input: PublishInput;
  message?: string;
  error?: string;
  /** MinIO URL of the final screenshot, when available. */
  screenshot?: string;
}

export interface MinioSource {
  type: "minio";
  bucket: string;
  key: string;
}

export interface FileSource {
  type: "file";
  fileId: string;
}

export type VideoSource = MinioSource | FileSource;

export interface PublishInput {
  source: VideoSource;
  title: string;
  description?: string;
  tags?: string[];
  cover?: VideoSource;
}
