import type { RepoFileMetadata, RepoInventory } from "../index.js";

export function getFileMetadata(inventory: RepoInventory, filePath: string): RepoFileMetadata | null {
  return inventory.files.find((file) => file.path === filePath || file.relativePath === filePath) ?? null;
}
