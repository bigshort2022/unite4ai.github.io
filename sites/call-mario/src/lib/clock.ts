export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/** Test clock: time moves only when a test calls advance. */
export class FakeClock implements Clock {
  #ms: number;

  constructor(start: Date | string = '2026-01-05T17:00:00.000Z') {
    this.#ms = new Date(start).getTime();
  }

  now(): Date {
    return new Date(this.#ms);
  }

  advance(ms: number): void {
    this.#ms += ms;
  }
}
