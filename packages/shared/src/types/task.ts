export type TaskStatus = "idle" | "planning" | "executing" | "awaiting_approval" | "done" | "failed";

export interface UserTaskInput {
  repoPath: string;
  task: string;
  entryFile?: string;
}

export interface TaskSession {
  id: string;
  status: TaskStatus;
  input: UserTaskInput;
  createdAt: string;
  updatedAt: string;
}
