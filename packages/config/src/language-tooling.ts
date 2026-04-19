export interface LanguageToolingProfile {
  typescript: boolean;
  python: boolean;
  rust: boolean;
  tailwind: boolean;
}

export const defaultLanguageToolingProfile: LanguageToolingProfile = {
  typescript: true,
  python: true,
  rust: true,
  tailwind: true
};
