import { test } from 'node:test';
import assert from 'node:assert/strict';
import { replayStop, summarize, cpImpact, exitCost, biggestJumps, sortCandles } from '../src/gap.mjs';

// [t, o, h, l, c, v]; one candle per minute unless noted.
const M = 60;
const flat = (n, p, t0 = 0) => Array.from({ length: n }, (_, k) => [t0 + k * M, p, p, p, p, 1]);

test('stop touched inside a candle fills at the stop price (instant) and at the close (late)', () => {
  const c = [...flat(3, 100), [3 * M, 100, 100, 79, 85, 1], ...flat(5, 85, 4 * M)];
  const { hits } = replayStop(c, { stop: 0.2, horizonSec: 5 * M, recoverSec: 0 });
  const first = hits[0];
  assert.equal(first.gapped, false);
  assert.equal(first.fillInstant, 80);
  assert.equal(first.fillLate, 85);
  assert.ok(Math.abs(first.overshootInstant) < 1e-12);
  assert.equal(first.overshootLate, 0); // closed above the stop: no overshoot
});

test('a candle that opens below the stop is a gap: best fill is the open', () => {
  const c = [...flat(3, 100), [10 * M, 55, 60, 50, 52, 1], ...flat(10, 52, 11 * M)];
  const { hits } = replayStop(c, { stop: 0.2, horizonSec: 10 * M, recoverSec: 0 });
  const h = hits[0];
  assert.equal(h.gapped, true);
  assert.equal(h.fillInstant, 55);
  assert.ok(Math.abs(h.lossInstant - 0.45) < 1e-12);
  assert.ok(Math.abs(h.overshootInstant - 0.25) < 1e-12);
  assert.equal(h.silenceSec, 8 * M); // 8 minutes with no trades before the crash
});

test('whipsaw: stopped out, then price returns to the entry', () => {
  const c = [...flat(2, 100), [2 * M, 100, 100, 70, 75, 1], [3 * M, 75, 101, 75, 100, 1], ...flat(5, 100, 4 * M)];
  const { hits } = replayStop(c, { stop: 0.2, horizonSec: 5 * M, recoverSec: 5 * M });
  assert.equal(hits[0].recovered, true);
});

test('entries without a full horizon after them are not counted', () => {
  const c = flat(10, 100);
  const { entries, hits } = replayStop(c, { stop: 0.1, horizonSec: 5 * M });
  assert.equal(entries, 5);
  assert.equal(hits.length, 0);
});

test('summarize: hit rate, gap share and distinct events', () => {
  const c = [...flat(3, 100), [3 * M, 60, 60, 60, 60, 1], ...flat(10, 60, 4 * M)];
  const s = summarize(0.2, replayStop(c, { stop: 0.2, horizonSec: 5 * M, recoverSec: 0 }));
  assert.equal(s.hits, 3); // three entries at 100 all stopped by the same candle
  assert.equal(s.events, 1);
  assert.equal(s.gappedPct, 100);
  assert.ok(Math.abs(s.avgLossPct - 40) < 1e-9);
  assert.ok(Math.abs(s.avgOvershootPct - 20) < 1e-9);
  assert.equal(s.worst.length, 1);
});

test('constant-product impact', () => {
  assert.equal(cpImpact(0, 1000), 0);
  assert.ok(Math.abs(cpImpact(500, 1000) - 0.5) < 1e-12); // selling as much as one side holds halves the price you get
  assert.ok(Math.abs(cpImpact(100, 200_000) - 100 / 100_100) < 1e-15);
  assert.equal(cpImpact(100, 0), 1);
});

test('exitCost adds stop, gap, impact and fees in the right order', () => {
  const r = exitCost({ stopPct: 20, overshootPct: 5, sizeUsd: 1000, reserveUsd: 20_000, poolFeePct: 0.25, transferFeePct: 0 });
  // 25% gone before the sale, then 750 sold into a 10k side: impact 750/10750
  const afterImpact = 0.75 * (1 - 750 / 10_750) * (1 - 0.0025);
  assert.ok(Math.abs(r.expectedPct - (1 - afterImpact) * 100) < 1e-9);
  assert.ok(Math.abs(r.receivedUsd - 1000 * afterImpact) < 1e-9);
  const sum = r.parts.stopPct + r.parts.overshootPct + r.parts.impactPct + r.parts.poolFeePct + r.parts.transferFeePct;
  assert.ok(Math.abs(sum - r.expectedPct) < 1e-9);
});

test('biggestJumps and sorting', () => {
  const c = [[2 * M, 100, 100, 40, 50, 1], [0, 100, 100, 100, 100, 1], [M, 100, 100, 100, 100, 1]];
  assert.equal(sortCandles(c)[0][0], 0);
  const j = biggestJumps(c, 1)[0];
  assert.equal(j.t, 2 * M);
  assert.equal(j.changePct, -50);
});

test('keeper model: loss at the close of the trigger minute, and the low as the worst case', () => {
  const c = [...flat(2, 100), [2 * M, 90, 90, 60, 70, 1], ...flat(5, 70, 3 * M)];
  const s = summarize(0.2, replayStop(c, { stop: 0.2, horizonSec: 3 * M, recoverSec: 0 }));
  assert.ok(Math.abs(s.avgLossLatePct - 30) < 1e-9);
  assert.ok(Math.abs(s.avgLossPct - 20) < 1e-9); // best case: a trade exactly at the stop
  assert.ok(Math.abs(s.avgLossLowPct - 40) < 1e-9);
  assert.ok(Math.abs(s.worst[0].lossLatePct - 30) < 1e-9);
});

test('exitCost accepts a fill better than the stop (negative overshoot)', () => {
  const r = exitCost({ stopPct: 20, overshootPct: -5, sizeUsd: 100, reserveUsd: 1e12 });
  assert.ok(Math.abs(r.receivedUsd - 85) < 1e-6);
});

test('belowStopPct counts keeper fills under the stop', () => {
  // entry 0,1 at 100: trigger closes at 70 (below 80). entries 3.. at 70 never stop.
  const c = [...flat(2, 100), [2 * M, 100, 100, 60, 70, 1], ...flat(5, 70, 3 * M)];
  const s = summarize(0.2, replayStop(c, { stop: 0.2, horizonSec: 3 * M, recoverSec: 0 }));
  assert.equal(s.belowStopPct, 100);
  assert.equal(s.farBelowPct, 100);
});
