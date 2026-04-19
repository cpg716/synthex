export interface LanguageProvider {
  id: string;
  languageIds: string[];
  capabilities: string[];
}

export class LanguageIntelligenceRegistry {
  private readonly providers = new Map<string, LanguageProvider>();

  register(provider: LanguageProvider): void {
    this.providers.set(provider.id, provider);
  }

  list(): LanguageProvider[] {
    return [...this.providers.values()];
  }

  findByLanguage(languageId: string): LanguageProvider[] {
    return this.list().filter((provider) => provider.languageIds.includes(languageId));
  }
}
