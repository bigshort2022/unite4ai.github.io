import { admit } from './risk.mjs';
import { apply } from './engine.mjs';

const DAY = 86_400;

/** Sales the limits allow at constant capital, with unlimited demand and a new payer each time. */
function sales(offer, provider, capital, refundsUnused) {
  // Run until sales are steady: GPU-hours settle within days, month-long buckets take months.
  const [step, periods, days] = provider === 'gpu' ? [3600, 1, 60] : [DAY, 30, 360];
  // Just enough prepaid credit for the next sale, topped up from cash, so C never moves.
  const credit = { credit: offer.cost, asOf: 0, quota: 1e12, eligible: true, bounded: true, refundsUnused };
  const s = { now: 0, cash: { base: capital - Math.floor(offer.cost * 9 / 10), solana: 0 }, reserve: 0,
    reserveTarget: 0, highWater: capital, halted: false, providers: { [provider]: credit }, orders: {}, losses: [] };
  if (s.cash.base < 0) return { first30Days: 0, later30Days: 0, contribution: 0 };
  let id = 0;
  let first = 0;
  let later = 0;
  for (; s.now < days * DAY; s.now += step) {
    credit.asOf = s.now;
    for (const [key, o] of Object.entries(s.orders)) {
      o.completed = Math.min(periods, (s.now - o.at) / step);
      o.remaining = o.price - Math.floor(o.price * o.completed / periods);
      if (o.completed === periods) o.status = 'ended';
      if (o.status === 'ended' && s.now - o.at >= DAY) delete s.orders[key];
    }
    for (;;) {
      const q = { ...offer, provider, chain: 'base', payer: `p${id}` };
      if (admit(s, q)) break;
      s.orders[id++] = { ...q, at: s.now, status: 'active', remaining: q.price, periods, completed: 0 };
      if (s.now < 30 * DAY) first++;
      if (s.now >= (days - 30) * DAY) later++;
    }
  }
  return { first30Days: first, later30Days: later, contribution: later * (offer.price - offer.cost - offer.fee) };
}

export function capacity(inputs, dollars) {
  const { offers } = apply(null, { type: 'init', inputs, mode: 'run' }); // Validates the inputs.
  const capital = dollars * 1e6;
  const compare = provider => ({
    holdFullCost: sales(offers[provider], provider, capital, false),
    releaseAsDelivered: sales(offers[provider], provider, capital, true),
  });
  return { simulation: true, mode: 'capacity', unit: 'micro-USDC', capital,
    note: 'Ceiling set by the limits at constant capital and unlimited demand; not a forecast.',
    gpu: compare('gpu'), storage: compare('storage') };
}
