(() => {
  const market = document.querySelector('#market');
  const form = market.querySelector('form');
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const usd = cents => money.format(cents / 100);
  const write = (id, text) => { market.querySelector('#' + id).textContent = text; };
  const capacity = 100, buffer = 10, rate = 400, cost = 200, fixed = 6000;
  const policy = {
    usage: ['Service credits', 'A lab can demand delivery or a refund, never a share of sales. The operator keeps the remaining margin and absorbs losses.'],
    investment: ['Revenue claim', 'Customers buy ordinary service, not tokens. Only eligible investors hold a financial claim. No repayment of capital or exit is assumed.'],
    separate: ['Separate contracts', 'Labs hold service credits. A different register assigns financial claims to eligible investors. Customer money must clear first; the two rights cannot be exchanged.'],
  };

  // Whole hours: floor proportional shares, then award the largest remainders.
  function allocate(requests, limit) {
    const total = requests.reduce((sum, n) => sum + n, 0);
    if (total <= limit) return requests.slice();
    const shares = requests.map(n => Math.floor(n * limit / total));
    const order = requests.map((n, i) => ({i, remainder: n * limit % total}));
    order.sort((a, b) => b.remainder - a.remainder || a.i - b.i);
    const left = limit - shares.reduce((sum, n) => sum + n, 0);
    for (let j = 0; j < left; j++) shares[order[j].i]++;
    return shares;
  }

  function update() {
    const mode = form.elements.structure.value;
    const requested = form.elements.request.valueAsNumber;
    const available = form.elements.available.valueAsNumber;
    const [a, b, c] = allocate([requested, 40, 20], capacity - buffer);
    const booked = a + b + c;
    const delivered = Math.min(booked, available);
    const billed = delivered * rate;
    const refund = (booked - delivered) * rate;
    const fee = billed * 5 / 100;
    const margin = billed - fee - cost * delivered - fixed;
    const pool = mode === 'usage' ? 0 : Math.max(0, margin) / 5;
    write('claim-name', policy[mode][0]);
    write('claim-detail', policy[mode][1]);
    write('asked-hours', `${requested} h`);
    write('available-hours', `${available} h`);
    write('allocated-hours', `${a} / ${b} / ${c} h`);
    write('booked-value', `${booked} h · ${usd(booked * rate)}`);
    write('delivered-value', `${delivered} h · ${usd(billed)}`);
    write('refund-value', usd(refund));
    write('fee-value', usd(fee));
    write('cost-value', usd(fixed + cost * delivered));
    write('pool-value', mode === 'usage' ? 'No claim' : usd(pool));
    write('operator-value', usd(margin - pool));
    const shortfall = booked - delivered;
    write('case-summary', `${booked} of ${requested + 60} requested hours booked. ` +
      (shortfall ? `${shortfall} h undelivered. Return ${usd(refund)} to affected customers.` : 'Every booking is fulfilled.') +
      (margin < 0 ? ' The operator takes a loss.' : '') +
      (mode !== 'usage' && pool === 0 ? ' No investor distribution.' : ''));
    for (const [id, value] of [['served', delivered], ['missed', shortfall], ['unbooked', capacity - booked]]) {
      market.querySelector('#' + id).style.width = value + '%';
    }
    write('case-key', `${delivered} delivered · ${shortfall} unfulfilled · ${capacity - booked} not sold`);
  }
  form.addEventListener('input', update);
  form.addEventListener('submit', event => event.preventDefault());
  market.querySelector('#reset-case').onclick = () => { form.reset(); update(); };
  market.querySelector('#jump-scenario').onclick = () => {
    const example = market.querySelector('#scenario');
    example.focus({preventScroll:true});
    example.scrollIntoView();
  };
  update();
})();
