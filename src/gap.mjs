// Stop-loss reality engine. Pure functions only, so every number is unit tested.
//
// Candles: [unixSeconds, open, high, low, close, volume], any order (sorted here).
// A stop at distance d below an entry price E sits at S = E * (1 - d).
// We replay every candle as a possible entry and find the first later candle whose low
// touches S. Two fill models:
//   instant : the stop sells the moment price touches S. If that candle OPENED below S
//             (price jumped straight through it, no trade happened in between), the best
//             possible fill is the open.
//   late    : a keeper that needs one minute to react: the fill is the trigger candle's close.
// Overshoot = how much further than the stop the fill was, in % of the entry price.

export function sortCandles(candles) {
  return [...candles].filter((c) => c.every(Number.isFinite) && c[1] > 0).sort((a, b) => a[0] - b[0]);
}

const pct = (x) => x * 100;

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/**
 * Replay a stop at distance `stop` (0.2 = 20%) from every candle close.
 * @returns per-entry hits and per-trigger events.
 */
export function replayStop(candlesIn, { stop, horizonSec = 24 * 3600, recoverSec = 24 * 3600, step = 1 } = {}) {
  const c = sortCandles(candlesIn);
  let entries = 0;
  const hits = [];
  for (let i = 0; i < c.length - 1; i += step) {
    const entryT = c[i][0];
    const E = c[i][4];
    // Only count entries with a full horizon of data after them.
    if (c[c.length - 1][0] - entryT < horizonSec) break;
    entries++;
    const S = E * (1 - stop);
    for (let j = i + 1; j < c.length && c[j][0] - entryT <= horizonSec; j++) {
      const [t, o, , l, cl] = c[j];
      if (l > S) continue;
      const gapped = o < S;
      const instant = gapped ? o : S;
      const late = cl;
      // Did price come back to the entry within recoverSec after the stop? (a whipsaw)
      let recovered = false;
      for (let k = j + 1; k < c.length && c[k][0] - t <= recoverSec; k++) {
        if (c[k][2] >= E) {
          recovered = true;
          break;
        }
      }
      hits.push({
        entryT,
        entry: E,
        stopPrice: S,
        triggerT: t,
        gapped,
        // Seconds since the previous candle: no trades at all in that window.
        silenceSec: t - c[j - 1][0],
        fillInstant: instant,
        fillLate: late,
        fillLow: l,
        lossLow: 1 - l / E,
        lossInstant: 1 - instant / E,
        lossLate: 1 - late / E,
        overshootInstant: (S - instant) / E,
        overshootLate: Math.max(0, (S - late) / E),
        recovered,
      });
      break;
    }
  }
  return { entries, hits };
}

/** Summary stats for one stop distance. */
export function summarize(stop, { entries, hits }) {
  const over = hits.map((h) => h.overshootInstant).sort((a, b) => a - b);
  const late = hits.map((h) => h.overshootLate).sort((a, b) => a - b);
  const lossI = hits.map((h) => h.lossInstant).sort((a, b) => a - b);
  const lossL = hits.map((h) => h.lossLate).sort((a, b) => a - b);
  const lossW = hits.map((h) => h.lossLow).sort((a, b) => a - b);
  // Distinct trigger candles: many entries can be stopped by the same crash.
  const events = new Map();
  for (const h of hits) {
    const prev = events.get(h.triggerT);
    if (!prev || h.lossLate > prev.lossLate) events.set(h.triggerT, h);
  }
  const worst = [...events.values()].sort((a, b) => b.lossLate - a.lossLate).slice(0, 5);
  return {
    stopPct: pct(stop),
    entries,
    hits: hits.length,
    hitRatePct: entries ? pct(hits.length / entries) : null,
    // Only meaningful when candle opens are real trades; CoinGecko minute candles open at the previous close.
    gappedPct: hits.length ? pct(hits.filter((h) => h.gapped).length / hits.length) : null,
    // Keeper sold below the stop price (the minute closed under it).
    belowStopPct: hits.length ? pct(hits.filter((h) => h.overshootLate > 1e-9).length / hits.length) : null,
    // Keeper sold 5 or more points of the entry price past the stop.
    farBelowPct: hits.length ? pct(hits.filter((h) => h.overshootLate >= 0.05 - 1e-12).length / hits.length) : null,
    avgLossPct: hits.length ? pct(lossI.reduce((s, x) => s + x, 0) / lossI.length) : null,
    avgOvershootPct: over.length ? pct(over.reduce((s, x) => s + x, 0) / over.length) : null,
    p90OvershootPct: over.length ? pct(quantile(over, 0.9)) : null,
    maxLossPct: lossI.length ? pct(lossI[lossI.length - 1]) : null,
    avgOvershootLatePct: late.length ? pct(late.reduce((s, x) => s + x, 0) / late.length) : null,
    p90OvershootLatePct: late.length ? pct(quantile(late, 0.9)) : null,
    // Keeper model: the stop is seen in one candle and sold at that candle's close.
    avgLossLatePct: lossL.length ? pct(lossL.reduce((s, x) => s + x, 0) / lossL.length) : null,
    p90LossLatePct: lossL.length ? pct(quantile(lossL, 0.9)) : null,
    maxLossLatePct: lossL.length ? pct(lossL[lossL.length - 1]) : null,
    // Worst case inside the trigger minute: sold at the candle's low.
    avgLossLowPct: lossW.length ? pct(lossW.reduce((s, x) => s + x, 0) / lossW.length) : null,
    maxLossLowPct: lossW.length ? pct(lossW[lossW.length - 1]) : null,
    whipsawPct: hits.length ? pct(hits.filter((h) => h.recovered).length / hits.length) : null,
    events: events.size,
    worst: worst.map((h) => ({
      triggerT: h.triggerT,
      entryT: h.entryT,
      lossPct: pct(h.lossInstant),
      lossLatePct: pct(h.lossLate),
      lossLowPct: pct(h.lossLow),
      gapped: h.gapped,
      silenceSec: h.silenceSec,
      recovered: h.recovered,
    })),
  };
}

/**
 * Price impact of selling `sizeUsd` into a constant-product pool holding `reserveUsd`
 * in total (half on each side), as a fraction of the position's value.
 */
export function cpImpact(sizeUsd, reserveUsd) {
  if (!(reserveUsd > 0)) return 1;
  const side = reserveUsd / 2;
  return sizeUsd / (side + sizeUsd);
}

/**
 * Full cost of the exit, in % of the entry value.
 * stopPct + average overshoot (gap) + price impact on what is left + pool fee + token transfer fee.
 */
export function exitCost({ stopPct, overshootPct, sizeUsd, reserveUsd, poolFeePct = 0, transferFeePct = 0 }) {
  const lossBeforeSale = (stopPct + (overshootPct || 0)) / 100;
  const remainingUsd = sizeUsd * (1 - lossBeforeSale);
  const impact = cpImpact(remainingUsd, reserveUsd);
  const afterImpact = (1 - lossBeforeSale) * (1 - impact) * (1 - poolFeePct / 100) * (1 - transferFeePct / 100);
  return {
    expectedPct: pct(1 - afterImpact),
    parts: {
      stopPct,
      overshootPct: overshootPct || 0,
      impactPct: pct((1 - lossBeforeSale) * impact),
      poolFeePct: pct((1 - lossBeforeSale) * (1 - impact) * (poolFeePct / 100)),
      transferFeePct: pct((1 - lossBeforeSale) * (1 - impact) * (1 - poolFeePct / 100) * (transferFeePct / 100)),
    },
    receivedUsd: sizeUsd * afterImpact,
  };
}

/** Biggest one-candle jumps: the open of a candle against the previous close. */
/** Biggest one-minute drops, close to close (CoinGecko minute opens repeat the previous close). */
export function biggestJumps(candlesIn, n = 5) {
  const c = sortCandles(candlesIn);
  const j = [];
  for (let i = 1; i < c.length; i++) j.push({ t: c[i][0], fromPrice: c[i - 1][4], toPrice: c[i][4], lowPrice: c[i][3], changePct: pct(c[i][4] / c[i - 1][4] - 1), silenceSec: c[i][0] - c[i - 1][0] });
  return j.sort((a, b) => a.changePct - b.changePct).slice(0, n);
}

/** Pick the stop distance with the lowest expected exit loss among those that were hit at least `minHits` times. */
export function gridReport(candles, { stops = [0.05, 0.1, 0.15, 0.2, 0.3, 0.5], horizonSec, recoverSec, step } = {}) {
  return stops.map((s) => summarize(s, replayStop(candles, { stop: s, horizonSec, recoverSec, step })));
}
