/**
 * Incremental Web-standard UTF-8 Server-Sent Events (SSE) parser.
 *
 * Designed for `fetch` `ReadableStream<Uint8Array>` with `AbortSignal` cleanup
 * so custom auth / `Last-Event-ID` headers work cleanly without `EventSource`.
 */

export interface RawSseFrame {
  readonly event: string | null;
  readonly id: string | null;
  readonly retry: string | null;
  readonly data: string;
}

export class IncrementalSseParser {
  private readonly decoder = new TextDecoder('utf-8', { fatal: true });
  private pendingLine = '';
  private eventName: string | null = null;
  private eventId: string | null = null;
  private retryHint: string | null = null;
  private dataLines: string[] = [];

  public feed(chunk: Uint8Array): readonly RawSseFrame[] {
    const text = this.decoder.decode(chunk, { stream: true });
    return this.pushText(text);
  }

  public finish(): readonly RawSseFrame[] {
    const tail = this.decoder.decode(new Uint8Array(0), { stream: false });
    const frames: RawSseFrame[] = [];
    if (tail.length > 0) {
      frames.push(...this.pushText(tail));
    }
    if (this.pendingLine.length > 0) {
      const trailing = this.consumeLine(this.pendingLine);
      this.pendingLine = '';
      if (trailing !== null) {
        frames.push(trailing);
      }
    }
    const finalFrame = this.flushFrame();
    if (finalFrame !== null) {
      frames.push(finalFrame);
    }
    return frames;
  }

  private pushText(text: string): readonly RawSseFrame[] {
    const combined = this.pendingLine + text;
    const parts = combined.split('\n');
    const lastPart = parts.pop();
    this.pendingLine = lastPart ?? '';

    const frames: RawSseFrame[] = [];
    for (const rawLine of parts) {
      const normalizedLine = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
      const frame = this.consumeLine(normalizedLine);
      if (frame !== null) {
        frames.push(frame);
      }
    }
    return frames;
  }

  private consumeLine(line: string): RawSseFrame | null {
    if (line.length === 0) {
      return this.flushFrame();
    }
    if (line.startsWith(':')) {
      return null;
    }
    const colonIndex = line.indexOf(':');
    let field: string;
    let value: string;
    if (colonIndex === -1) {
      field = line;
      value = '';
    } else {
      field = line.slice(0, colonIndex);
      const rawValue = line.slice(colonIndex + 1);
      value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue;
    }

    switch (field) {
      case 'event':
        this.eventName = value;
        break;
      case 'id':
        this.eventId = value;
        break;
      case 'retry':
        this.retryHint = value;
        break;
      case 'data':
        this.dataLines.push(value);
        break;
      default:
        break;
    }
    return null;
  }

  private flushFrame(): RawSseFrame | null {
    if (this.dataLines.length === 0) {
      this.eventName = null;
      this.eventId = null;
      this.retryHint = null;
      return null;
    }
    const frame: RawSseFrame = {
      event: this.eventName,
      id: this.eventId,
      retry: this.retryHint,
      data: this.dataLines.join('\n'),
    };
    this.eventName = null;
    this.eventId = null;
    this.retryHint = null;
    this.dataLines = [];
    return frame;
  }
}

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

export async function* readSseFrames(
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): AsyncGenerator<RawSseFrame> {
  const reader = body.getReader();
  const parser = new IncrementalSseParser();

  let cancellation: Promise<void> | undefined;
  const cancelReader = (): Promise<void> => {
    // Fetch may already have rejected the body when this caller releases it.
    cancellation ??= reader.cancel().catch(() => undefined);
    return cancellation;
  };
  const onAbort = (): void => {
    void cancelReader();
  };

  try {
    signal?.addEventListener('abort', onAbort, { once: true });
    while (!isAborted(signal)) {
      const step = await reader.read();
      if (step.done || isAborted(signal)) {
        break;
      }
      const frames = parser.feed(step.value);
      for (const frame of frames) {
        yield frame;
      }
    }
    if (!isAborted(signal)) {
      for (const frame of parser.finish()) {
        yield frame;
      }
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
    await cancelReader();
    reader.releaseLock();
  }
}
