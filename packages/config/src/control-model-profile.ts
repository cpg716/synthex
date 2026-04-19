export interface ControlModelProfile {
  name: string;
  model: string;
  baseUrl: string;
  endpoint: "chat_completions" | "responses";
  temperature: number;
  topP: number;
  maxOutputTokens: number;
}

export const defaultControlModelProfile: ControlModelProfile = {
  name: "gemma4-e2b-control",
  model: process.env.CONTROL_MODEL ?? "gemma-4-e2b-it",
  baseUrl: process.env.LM_STUDIO_BASE_URL ?? "http://127.0.0.1:1234/v1",
  endpoint: "chat_completions",
  temperature: 0.1,
  topP: 0.9,
  maxOutputTokens: 1024
};
