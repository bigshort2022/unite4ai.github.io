/** Email (Resend) and text (Twilio) share one shape so the outbox can fall back from one to the other. */
export interface Message {
  to: string;
  subject?: string;
  body: string;
}

export interface EmailAdapter {
  send(message: Message & { subject: string }): Promise<void>;
}

export interface TextAdapter {
  send(message: Message): Promise<void>;
}

/** Records messages and fails on demand so tests can drive retries and channel fallback. */
export class FakeChannel {
  readonly sent: Message[] = [];
  #failures = 0;

  failNext(count: number): void {
    this.#failures = count;
  }

  async send(message: Message): Promise<void> {
    if (this.#failures > 0) {
      this.#failures--;
      throw new Error('Provider unavailable');
    }
    this.sent.push(message);
  }
}

export class FakeEmail extends FakeChannel implements EmailAdapter {}
export class FakeText extends FakeChannel implements TextAdapter {}
