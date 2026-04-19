import { promises as fs } from "node:fs";

export async function readFileTool(path: string): Promise<string> {
  return fs.readFile(path, "utf8");
}
