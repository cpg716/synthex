export interface ReferenceInfo {
  symbol: string;
  filePath: string;
  line?: number;
}

export class ReferencesService {
  groupByFile(references: ReferenceInfo[]): Record<string, ReferenceInfo[]> {
    return references.reduce<Record<string, ReferenceInfo[]>>((acc, reference) => {
      const bucket = (acc[reference.filePath] ??= []);
      bucket.push(reference);
      return acc;
    }, {});
  }
}
