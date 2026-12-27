export interface PreferenceCounts {
  wins: number;
  losses: number;
  ties: number;
  neither: number;
  skips: number;
}

export interface PreferenceSummary {
  counts: PreferenceCounts;
  items: number;
  denominator: number;
  win_rate: number | null;
  interval: [number, number] | null;
  bootstrap_seed: number;
  bootstrap_resamples: number;
}

const KEYS = ['wins', 'losses', 'ties', 'neither', 'skips'] as const;
const BOOTSTRAP_SEED = 20261128;
const BOOTSTRAP_RESAMPLES = 2000;

/** Deterministic item-clustered bootstrap; each row is an anonymous prompt cluster. */
export function summarizePreference(items: readonly PreferenceCounts[]): PreferenceSummary {
  const counts: PreferenceCounts = { wins: 0, losses: 0, ties: 0, neither: 0, skips: 0 };
  for (const item of items) {
    for (const key of KEYS) {
      if (!Number.isSafeInteger(item[key]) || item[key] < 0) throw new Error(`invalid ${key} count`);
      counts[key] += item[key];
      if (!Number.isSafeInteger(counts[key])) throw new Error('preference count overflow');
    }
  }
  const denominator = counts.wins + counts.losses + counts.ties;
  const base = { counts, items: items.length, denominator, bootstrap_seed: BOOTSTRAP_SEED, bootstrap_resamples: BOOTSTRAP_RESAMPLES };
  if (denominator === 0) return { ...base, win_rate: null, interval: null };

  let seed = BOOTSTRAP_SEED;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const samples: number[] = [];
  for (let sample = 0; sample < BOOTSTRAP_RESAMPLES; sample++) {
    let wins = 0, losses = 0, ties = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[Math.floor(random() * items.length)];
      wins += item.wins; losses += item.losses; ties += item.ties;
    }
    const n = wins + losses + ties;
    if (n > 0) samples.push((wins + 0.5 * ties) / n);
  }
  samples.sort((a, b) => a - b);
  const interval: [number, number] = [samples[Math.floor((samples.length - 1) * 0.025)], samples[Math.ceil((samples.length - 1) * 0.975)]];
  return { ...base, win_rate: (counts.wins + 0.5 * counts.ties) / denominator, interval };
}
