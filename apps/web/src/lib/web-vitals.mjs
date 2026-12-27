/**
 * Privacy-preserving Web Vitals beacon — no cookies. Logs LCP in dev; in a build it posts to
 * PUBLIC_VITALS_URL and does nothing when that is unset (the static site has no /api of its own).
 * A cross-origin endpoint also needs its origin in the Base.astro CSP `connect-src`.
 */
export function initWebVitals() {
  if (typeof window === 'undefined' || !('PerformanceObserver' in window)) return;
  const endpoint = import.meta.env.PUBLIC_VITALS_URL;
  if (!import.meta.env.DEV && !endpoint) return;

  const report = (metric) => {
    const payload = {
      name: metric.name,
      value: Math.round(metric.value),
      path: window.location.pathname,
      ts: Date.now(),
    };
    if (import.meta.env.DEV) {
      console.debug('[vitals]', payload);
      return;
    }
    try {
      navigator.sendBeacon?.(endpoint, JSON.stringify(payload));
    } catch {
      // Non-blocking — vitals reporting must never affect UX.
    }
  };

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.entryType === 'largest-contentful-paint') {
          report({ name: 'LCP', value: entry.startTime });
        }
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {
    // Observer not supported for this metric.
  }
}