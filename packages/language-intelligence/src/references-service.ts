export interface ReferenceInfo {
  symbol: string;
  filePath: string;
  line?: number;
}

export class ReferencesService {
  groupByFile(references: ReferenceInfo[]): Record<string, ReferenceInfo[]> {
    return references.reduce<Record<string, ReferenceInfo[]>>((acc, reference) => {
      acc[reference.filePath] ??= [];
      acc[reference.filePath].push(reference);
      return acc;
    }, {});
  }
}
