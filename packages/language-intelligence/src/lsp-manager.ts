export interface LspServerConfig {
  id: string;
  command: string;
  args?: string[];
  languages: string[];
}

export class LspManager {
  constructor(private readonly servers: LspServerConfig[] = []) {}

  getServers(): LspServerConfig[] {
    return this.servers;
  }

  findServersForLanguage(languageId: string): LspServerConfig[] {
    return this.servers.filter((server) => server.languages.includes(languageId));
  }
}
