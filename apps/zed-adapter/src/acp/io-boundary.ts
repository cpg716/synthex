import readline from "node:readline";
import { stdin, stdout } from "node:process";
import { AcpTransport } from "./transport.js";
import type { AcpIoOutboundMessage, ZedRuntimeEvent } from "../types.js";

export interface AcpIoBoundaryOptions {
  transport?: AcpTransport;
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
  now?: () => Date;
  emitStartup?: boolean;
}

export class AcpIoBoundary {
  private readonly transport: AcpTransport;
  private readonly input: NodeJS.ReadableStream;
  private readonly output: NodeJS.WritableStream;
  private readonly now: () => Date;
  private readonly emitStartup: boolean;
  private rl: readline.Interface | null = null;

  constructor(options: AcpIoBoundaryOptions = {}) {
    this.transport = options.transport ?? new AcpTransport();
    this.input = options.input ?? stdin;
    this.output = options.output ?? stdout;
    this.now = options.now ?? (() => new Date());
    this.emitStartup = options.emitStartup ?? true;
  }

  start(): void {
    if (this.rl) {
      return;
    }

    this.rl = readline.createInterface({
      input: this.input,
      crlfDelay: Infinity,
      terminal: false
    });

    if (this.emitStartup) {
      this.write({
        protocol: "acp-stdio-v1",
        kind: "startup",
        adapter: "local-cursor-zed-adapter",
        version: "0.0.1",
        timestamp: this.now().toISOString(),
        detail: "ACP stdin/stdout boundary started."
      });
    }

    this.rl.on("line", (line) => {
      void this.processLine(line);
    });

    this.rl.on("close", () => {
      this.rl = null;
    });
  }

  stop(): void {
    this.rl?.close();
    this.rl = null;
  }

  async processLine(line: string): Promise<void> {
    const trimmed = line.trim();
    if (!trimmed) {
      return;
    }

    try {
      const response = await this.transport.handleMessage(trimmed, (event) => {
        this.emitEvent(event);
      });
      this.write({
        protocol: "acp-stdio-v1",
        kind: "response",
        response,
        timestamp: this.now().toISOString()
      });
    } catch (error) {
      this.write({
        protocol: "acp-stdio-v1",
        kind: "transport_error",
        error: {
          code: "TRANSPORT_PROCESSING_FAILURE",
          message: error instanceof Error ? error.message : "Unknown transport processing failure.",
          inputSnippet: trimmed.slice(0, 200)
        },
        timestamp: this.now().toISOString()
      });
    }
  }

  private emitEvent(event: ZedRuntimeEvent): void {
    this.write({
      protocol: "acp-stdio-v1",
      kind: "event",
      event,
      timestamp: this.now().toISOString()
    });
  }

  private write(message: AcpIoOutboundMessage): void {
    this.output.write(`${JSON.stringify(message)}\n`);
  }
}
