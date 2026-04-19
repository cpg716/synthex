export interface LMStudioClientOptions {
  baseUrl: string;
  apiKey?: string;
  model: string;
}

export class LMStudioClient {
  constructor(private readonly options: LMStudioClientOptions) {}

  async chat(prompt: string): Promise<string> {
    const response = await fetch(`${this.options.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.options.apiKey ?? "lm-studio"}`
      },
      body: JSON.stringify({
        model: this.options.model,
        messages: [{ role: "user", content: prompt }],
        stream: false
      })
    });

    if (!response.ok) {
      throw new Error(`LM Studio request failed: ${response.status} ${response.statusText}`);
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };

    return json.choices?.[0]?.message?.content ?? "";
  }
}
