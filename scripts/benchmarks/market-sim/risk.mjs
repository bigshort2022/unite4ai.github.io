const creditLifetime = 7_200;
const exposed = new Set(['reserved', 'pending', 'paid', 'provisioning', 'active']);

// Cash is already net of restricted receipts and the operating reserve.
export function capital(s) {
  let value = s.cash.base + s.cash.solana;
  for (const id in s.providers) {
    const { credit, asOf } = s.providers[id];
    if (s.now - asOf <= creditLifetime) value += Math.floor(credit * 9 / 10);
  }
  return value;
}

// Supplier cost that delivered service has not yet covered. Without a refund right it is
// all held until the order ends.
function heldCost({ cost, periods, completed }, { refundsUnused }) {
  return refundsUnused ? Math.ceil(cost * (periods - completed) / periods) : cost;
}

function hardStop(value, highWater) {
  return value <= 0 || value * 5 <= highWater * 4;
}

export function mark(s) {
  const value = capital(s);
  s.highWater = Math.max(s.highWater, value);
  s.halted ||= hardStop(value, s.highWater);
}

// Project all holds, including the proposed purchase, without changing the ledger.
export function admit(s, q) {
  if (s.replicaLost) return 'replica';
  const value = capital(s);
  if (s.halted || hardStop(value, s.highWater)) return 'halted';
  if (s.reserve < s.reserveTarget) return 'reserve';
  const provider = s.providers[q.provider];
  if (!provider.eligible) return 'ineligible';
  if (!provider.bounded) return 'unbounded';
  if (q.price > q.maxTotal) return 'max-total';
  if (q.price <= q.cost + q.fee) return 'margin';

  // Apply the brake once. Divide capital, never multiply a book-wide sum.
  const budget = value * 10 <= s.highWater * 9 ? Math.floor(value / 2) : value;
  if (q.price > Math.floor(budget / 20)) return 'single';

  const upstream = Object.create(null);
  let float = 0;
  for (const id in s.providers) {
    const { asOf, credit } = s.providers[id];
    if (s.now - asOf > creditLifetime) return 'stale';
    float += credit;
    upstream[id] = credit;
  }
  if (float > Math.floor(budget / 2)) return 'float';
  upstream[q.provider] += q.price;

  const since = s.now - 86_400;
  let turnover = q.price;
  let payer = q.price;
  let open = q.price;
  let units = q.units;
  let credit = q.cost;
  let fees = q.fee;
  let loss = q.cost + q.fee;
  for (const id in s.orders) {
    const order = s.orders[id];
    if (order.status === 'expired' || order.status === 'reversed') continue;
    if (order.at > since) {
      turnover += order.price;
      if (order.payer === q.payer) payer += order.price;
    }
    const sameProvider = order.provider === q.provider;
    if (order.status === 'grace' && sameProvider) units += order.units;
    // A failed order still holds whatever its supplier has agreed to refund but not yet paid.
    loss += order.claimLoss ?? 0;
    if (!exposed.has(order.status)) continue;

    open += order.remaining;
    upstream[order.provider] += order.price;
    loss += heldCost(order, s.providers[order.provider]) + order.fee;
    if (order.chain === q.chain) fees += order.fee;
    if (sameProvider) {
      units += order.units;
      // Active costs were debited on activation, but remain at risk until close.
      if (order.status !== 'active') credit += order.cost;
    }
  }
  if (turnover > Math.floor(budget / 2)) return 'turnover';
  if (payer > Math.floor(budget / 5)) return 'payer';
  if (open > budget) return 'open';
  for (const id in upstream) {
    if (upstream[id] > Math.floor(budget / 4)) return 'upstream';
  }
  if (units > provider.quota) return 'quota';
  if (credit > provider.credit) return 'credit';
  if (fees > s.cash[q.chain]) return 'fee';
  for (const entry of s.losses) {
    if (entry.at > since) loss += entry.amount;
  }
  if (loss > Math.floor(budget / 50)) return 'loss';
  return null;
}
