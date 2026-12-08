import { randomUUID } from "node:crypto";
import type { PublishInput, Task, TaskStatus } from "./types.js";
import { logger } from "./logger.js";

const tasks = new Map<string, Task>();

export function createTask(input: PublishInput): Task {
  const now = new Date().toISOString();
  const task: Task = { id: randomUUID(), status: "queued", createdAt: now, updatedAt: now, input };
  tasks.set(task.id, task);
  return task;
}

export function updateTask(id: string, status: TaskStatus, extra: Partial<Task> = {}): void {
  const task = tasks.get(id);
  if (!task) return;
  task.status = status;
  task.updatedAt = new Date().toISOString();
  Object.assign(task, extra);
  logger.info({ taskId: id, status, message: task.message, error: task.error }, "task updated");
}

export function getTask(id: string): Task | undefined {
  return tasks.get(id);
}

export function listTasks(limit = 50): Task[] {
  return [...tasks.values()]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}
