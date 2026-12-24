/** Email (Resend) and text (Twilio) share one shape so the outbox can fall back from one to the other. */
export interface Attachment {
  filename: string;
  contentType: string;
  content: string;
}

export interface Message {
  to: string;
  subject?: string;
  body: string;
  attachments?: Attachment[];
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

/** A provider refused or could not be reached. The message never carries the destination. */
export class ProviderError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(provider: string, status: number, code?: string) {
    super(`${provider} answered ${status}${code ? ` (${code})` : ''}`);
    this.name = 'ProviderError';
    this.status = status;
    this.code = code;
  }
}

/** Resend's documented test addresses deliver nothing real: delivered@resend.dev, bounced@resend.dev and complained@resend.dev. */
export class ResendEmail implements EmailAdapter {
  readonly #apiKey: string;
  readonly #from: string;
  readonly #fetch: typeof fetch;

  constructor(options: { apiKey: string; from: string; fetch?: typeof fetch }) {
    this.#apiKey = options.apiKey;
    this.#from = options.from;
    this.#fetch = options.fetch ?? fetch;
  }

  async send(message: Message & { subject: string }): Promise<void> {
    const response = await this.#fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.#apiKey}` },
      body: JSON.stringify({
        from: this.#from,
        to: [message.to],
        subject: message.subject,
        text: message.body,
        attachments: message.attachments?.map((a) => ({ filename: a.filename, content: Buffer.from(a.content).toString('base64'), content_type: a.contentType })),
      }),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { name?: string };
      throw new ProviderError('Resend', response.status, body.name);
    }
  }
}

/** With Twilio test credentials the sender must be a magic number such as +15005550006 and nothing is delivered. */
export class TwilioText implements TextAdapter {
  readonly #sid: string;
  readonly #token: string;
  readonly #from: string;
  readonly #fetch: typeof fetch;

  constructor(options: { accountSid: string; authToken: string; from: string; fetch?: typeof fetch }) {
    this.#sid = options.accountSid;
    this.#token = options.authToken;
    this.#from = options.from;
    this.#fetch = options.fetch ?? fetch;
  }

  async send(message: Message): Promise<void> {
    const response = await this.#fetch(`https://api.twilio.com/2010-04-01/Accounts/${this.#sid}/Messages.json`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${Buffer.from(`${this.#sid}:${this.#token}`).toString('base64')}` },
      body: new URLSearchParams({ To: message.to, From: this.#from, Body: message.body }).toString(),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { code?: number };
      throw new ProviderError('Twilio', response.status, body.code === undefined ? undefined : String(body.code));
    }
  }
}
