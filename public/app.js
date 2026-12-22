const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const f = (x, d = 1) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d));
const usd = (n) => (n == null ? '–' : n >= 1000 ? `$${Math.round(n).toLocaleString('en-US')}` : `$${n.toFixed(2)}`);
const utc = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const hhmm = (t) => new Date(t * 1000).toISOString().slice(11, 16);
const dur = (s) => (s >= 129600 ? `${f(s / 86400, 1)} days` : s >= 3600 ? `${f(s / 3600, 0)} h` : `${Math.round(s / 60)} min`);
const COLORS = { stop: '#17191c', gap: '#e2531b', impact: '#a8640c', fee: '#8a8578', tfee: '#7c3aed' };

function busy(text) {
  $('#busy').hidden = !text;
  if (text) $('#busy-text').textContent = text;
}
function showError(msg) {
  $('#error').hidden = !msg;
  $('#error').textContent = msg || '';
}

async function getJson(url) {
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

// ---------- checks ----------
$('#form').addEventListener('submit', (e) => {
  e.preventDefault();
  void check($('#mint').value.trim(), Number($('#size').value), Number($('#stop').value));
});

async function check(mint, size, stop) {
  showError('');
  $('#result').hidden = true;
  busy('Downloading about 3,000 one-minute candles from CoinGecko and replaying your stop on each one. This takes 10 to 30 seconds.');
  try {
    const r = await getJson(`/api/check?mint=${encodeURIComponent(mint)}&size=${size}&stop=${stop}`);
    history.replaceState(null, '', `?mint=${mint}&size=${size}&stop=${stop}`);
    render(r);
  } catch (err) {
    showError(err.message);
  } finally {
    busy('');
  }
}

$('#sample').addEventListener('click', async () => {
  showError('');
  try {
    const r = await getJson('/api/sample');
    $('#mint').value = r.mint;
    $('#size').value = r.sizeUsd;
    $('#stop').value = r.stopPct;
    render(r, true);
  } catch (err) {
    showError(err.message);
  }
});

function render(r, isSample = false) {
  const c = r.chosen;
  const sym = esc(r.token.symbol);
  const hours = (r.candles.to - r.candles.from) / 3600;
  const H = dur(r.candles.horizonSec);
  const fired = r.rows.filter((x) => x.hits > 0);
  const tok = `<div class="tok">${r.token.image ? `<img src="${esc(r.token.image)}" alt="" referrerpolicy="no-referrer" />` : ''}<span><strong>${sym}</strong> · ${esc(r.token.name)} · <code>${esc(r.mint.slice(0, 4))}…${esc(r.mint.slice(-4))}</code> · ${f(hours, 0)} h of minute candles from ${esc(r.pool.name)} (${esc(r.pool.dex)})${isSample ? ` · saved example from ${r.generatedAt.slice(0, 16).replace('T', ' ')} UTC` : ''}</span></div>`;

  if (c.hits) {
    $('#headline').innerHTML = `${tok}<p class="big">A ${f(r.stopPct, 0)}% stop on ${sym} fired on ${f(c.hitRatePct, 0)}% of entries. Sold by a keeper a minute later, you lost <b>${f(c.avgLossLatePct)}%</b> on average, not ${f(r.stopPct, 0)}%. Worst: <b>${f(c.maxLossLatePct)}%</b>.</p>
      <p class="sub">${f(c.belowStopPct, 0)}% of the time the minute closed below the stop, so the keeper sold for less than the stop price (${f(c.farBelowPct, 0)}% of the time 5 points or more below it). ${c.whipsawPct != null ? `${f(c.whipsawPct, 0)}% of the time the price was back at your entry within ${H}: the stop sold near the bottom.` : ''} Best case, a trade exactly at the stop: −${f(c.avgLossPct)}%. Worst case, selling at the minute's low: −${f(c.avgLossLowPct)}% on average.</p>`;
  } else {
    const tightest = [...fired].sort((a, b) => b.stopPct - a.stopPct)[0];
    $('#headline').innerHTML = `${tok}<p class="big">A ${f(r.stopPct, 0)}% stop on ${sym} never fired in these ${f(hours, 0)} h: price never fell ${f(r.stopPct, 0)}% within ${H} of any entry.</p>
      <p class="sub">${tightest ? `The widest stop that did fire was ${f(tightest.stopPct, 0)}%: on ${f(tightest.hitRatePct, 0)}% of entries, losing ${f(tightest.avgLossPct)}% on average.` : 'No stop from 5% to 50% fired. This token was calm in this window; that can change fast.'}</p>`;
  }

  // Exit cost
  const e = c.exit;
  const parts = [
    ['Your stop', e.parts.stopPct, COLORS.stop],
    [e.parts.overshootPct >= 0 ? 'Slippage past the stop (keeper, average)' : 'Filled above the stop (price bounced)', e.parts.overshootPct, COLORS.gap],
    [`Selling into ${usd(r.depth.depthUsd)} of liquidity`, e.parts.impactPct, COLORS.impact],
    [`Pool fee ${f(r.depth.poolFeePct, 2)}%${r.depth.poolFeeAssumed ? ' (assumed)' : ''}`, e.parts.poolFeePct, COLORS.fee],
    ['Token transfer fee', e.parts.transferFeePct, COLORS.tfee],
  ];
  $('#exit').innerHTML = `<h3>Selling ${usd(r.sizeUsd)} when the stop fires</h3>
    <div class="exit-total">${usd(e.receivedUsd)} <small>back, −${f(e.expectedPct)}%</small></div>
    <div class="stack">${parts.map(([, v, col]) => `<i style="width:${Math.max(0, v)}%;background:${col}"></i>`).join('')}</div>
    <div class="parts">${parts.map(([k, v, col]) => `<div class="part"><span><span style="color:${col}">■</span> ${esc(k)}</span><span class="mono">${v < 0 ? '+' : '−'}${f(Math.abs(v), 2)}%</span></div>`).join('')}</div>
    <p class="small">In a bad case (the worst 10% of keeper fills) you get ${usd(c.exitWorst.receivedUsd)} back. ${c.hits ? '' : 'The stop never fired here, so this assumes it fills right at the stop.'}</p>`;

  // Chain + Jupiter
  const risks = r.chain?.risks || [];
  const j = r.depth.jupiter;
  $('#chain').innerHTML = `<h3>Can you actually get out? (read from Solana)</h3>
    ${risks.length ? risks.map((x) => `<div class="risk ${x.severity}">${esc(x.text)}</div>`).join('') : '<div class="risk ok">No freeze authority, no transfer fee, no transfer hook, no permanent delegate. Nothing on-chain blocks the exit.</div>'}
    <h3 style="margin-top:16px">Live check with Jupiter</h3>
    <p class="small">${j?.ok ? `Selling ${usd(r.sizeUsd)} of ${sym} right now through Jupiter (${esc(j.route.join(' → '))}) returns ${usd(j.outUsd)}, with ${f(j.costPct, 2)}% price impact. Stopgap's depth model says ${f(r.depth.modelImpactPct, 2)}% impact plus the pool fee.` : `No Jupiter route right now${j?.error ? ` (${esc(j.error)})` : ''}. If there is no route, a stop cannot fill at all.`}</p>`;

  drawChart(r);

  // Table
  $('#table').innerHTML = `<tr><th>Stop</th><th>Fired on</th><th>Sold below stop</th><th>Best case</th><th>Keeper avg</th><th>Keeper p90</th><th>Keeper worst</th><th>At the low</th><th>Came back</th><th>${usd(r.sizeUsd)} → back</th></tr>${r.rows
    .map((x) => `<tr class="${Math.abs(x.stopPct - r.stopPct) < 1e-9 ? 'sel' : ''}"><td>${f(x.stopPct, 0)}%</td><td>${f(x.hitRatePct, 0)}%</td><td>${x.hits ? f(x.belowStopPct, 0) + '%' : '–'}</td><td>${x.hits ? '−' + f(x.avgLossPct) + '%' : 'never'}</td><td>${x.hits ? '−' + f(x.avgLossLatePct) + '%' : '–'}</td><td>${x.hits ? '−' + f(x.p90LossLatePct) + '%' : '–'}</td><td>${x.hits ? '−' + f(x.maxLossLatePct) + '%' : '–'}</td><td>${x.hits ? '−' + f(x.avgLossLowPct) + '%' : '–'}</td><td>${x.hits ? f(x.whipsawPct, 0) + '%' : '–'}</td><td>${x.hits ? usd(x.exit.receivedUsd) : '–'}</td></tr>`)
    .join('')}`;
  $('#table-note').textContent = `Every one-minute close in the window is a possible entry (${c.entries.toLocaleString('en-US')} entries with a full ${H} after them). Best case: a trade exactly at the stop. Keeper: sold at the close of the minute the stop was hit, the way a stop-loss bot on Solana sees the price and then sends a swap. At the low: sold at that minute's lowest trade. "Sold below stop": the minute closed under the stop price, so the keeper got less than the stop. "Came back": price returned to the entry within ${H} after the stop fired.`;

  // Worst
  $('#worst').innerHTML = c.worst.length
    ? c.worst.map((w) => `<li><strong>−${f(w.lossLatePct)}%</strong> · bought ${utc(w.entryT)}, stop hit ${w.triggerT - w.entryT < 86400 && hhmm(w.triggerT) > hhmm(w.entryT) ? hhmm(w.triggerT) + ' UTC' : utc(w.triggerT)}${w.silenceSec > 90 ? `, after ${dur(w.silenceSec)} with no trades` : ''}. Best case −${f(w.lossPct)}%, at the minute's low −${f(w.lossLowPct)}%.${w.recovered ? ' The price came back to the entry afterwards.' : ''}</li>`).join('')
    : '<li>The stop never fired in this window.</li>';
  const jumps = r.jumps.filter((x) => x.changePct < -1);
  if (jumps.length) $('#worst').innerHTML += `<li class="small">Biggest one-minute jumps down: ${jumps.map((x) => `${f(x.changePct)}% at ${utc(x.t)}${x.silenceSec > 90 ? ` (after ${dur(x.silenceSec)} without trades)` : ''}`).join('; ')}.</li>`;

  $('#attr').innerHTML = `Candles, pools, liquidity and prices: data provided by <a href="https://www.geckoterminal.com/solana/pools/${esc(r.pool.address)}?utm_source=stopgap&utm_medium=referral" target="_blank" rel="noopener">CoinGecko</a> (${r.source.coingeckoCalls} API calls). Mint checks: Solana RPC. Route: Jupiter. Past fills do not promise future ones.`;
  $('#result').hidden = false;
  $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function drawChart(r) {
  const s = r.series;
  const W = 900;
  const Hh = 260;
  const pad = 36;
  const t0 = s[0][0];
  const t1 = s[s.length - 1][0];
  const lo = Math.min(...s.map((x) => x[3]));
  const hi = Math.max(...s.map((x) => x[2]));
  const X = (t) => pad + ((t - t0) / (t1 - t0 || 1)) * (W - pad * 2);
  const Y = (p) => 12 + (1 - (Math.log(p) - Math.log(lo)) / (Math.log(hi) - Math.log(lo) || 1)) * (Hh - 40);
  const band = s.map((x) => `${X(x[0])},${Y(x[2])}`).join(' ') + ' ' + [...s].reverse().map((x) => `${X(x[0])},${Y(x[3])}`).join(' ');
  const line = s.map((x) => `${X(x[0])},${Y(x[4])}`).join(' ');
  const marks = (r.chosen.worst || []).map((w) => {
    const at = s.reduce((b, x) => (Math.abs(x[0] - w.triggerT) < Math.abs(b[0] - w.triggerT) ? x : b), s[0]);
    return `<circle cx="${X(at[0])}" cy="${Y(at[3])}" r="6" fill="#e2531b" stroke="#fff" stroke-width="2"><title>−${f(w.lossLatePct)}% at ${utc(w.triggerT)}</title></circle>`;
  });
  const ticks = [0, 0.5, 1].map((k) => {
    const t = t0 + (t1 - t0) * k;
    return `<text x="${X(t)}" y="${Hh - 6}" font-size="11" fill="#676257" text-anchor="${k === 0 ? 'start' : k === 1 ? 'end' : 'middle'}">${utc(t).slice(5)}</text>`;
  });
  $('#chart').innerHTML = `<svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Price chart">
    <polygon points="${band}" fill="#17191c" opacity="0.08" />
    <polyline points="${line}" fill="none" stroke="#17191c" stroke-width="1.4" />
    ${marks.join('')}${ticks.join('')}
    <text x="${pad}" y="12" font-size="11" fill="#676257">high $${hi.toPrecision(3)} · low $${lo.toPrecision(3)}</text>
  </svg>`;
  $('#chart-note').textContent = `Orange dots: the ${r.chosen.worst.length} worst fills of a ${f(r.stopPct, 0)}% stop. Grey band: each candle's high-low range (log scale).`;
}

// ---------- wallet ----------
$('#wallet-btn').addEventListener('click', () => ($('#wallet-form').hidden = !$('#wallet-form').hidden));
$('#connect').addEventListener('click', async () => {
  const p = window.phantom?.solana || window.solflare || window.backpack?.solana || window.solana;
  if (!p) return showError('No Solana wallet found in this browser. Paste an address instead.');
  const res = await p.connect({ onlyIfTrusted: false });
  $('#wallet').value = (res?.publicKey || p.publicKey).toString();
  loadWallet().catch(err => showError(err?.message || 'Failed to load wallet'));
});
$('#wallet-form').addEventListener('submit', (e) => {
  e.preventDefault();
  loadWallet().catch(err => showError(err?.message || 'Failed to load wallet'));
});
async function loadWallet() {
  showError('');
  busy('Reading token balances on Solana and pricing them with CoinGecko…');
  try {
    const w = await getJson(`/api/wallet?address=${encodeURIComponent($('#wallet').value.trim())}`);
    const ul = $('#holdings');
    ul.hidden = false;
    ul.innerHTML = w.holdings.length
      ? w.holdings.map((h) => `<li><button data-mint="${h.mint}" data-size="${Math.round(h.valueUsd)}">${h.image ? `<img src="${esc(h.image)}" alt="" referrerpolicy="no-referrer" />` : ''}<span><strong>${esc(h.symbol)}</strong> ${usd(h.valueUsd)}<small>liquidity ${usd(h.reserveUsd)}</small></span></button></li>`).join('')
      : '<li class="small">No priced positions over $5 in this wallet.</li>';
    ul.querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', () => {
        $('#mint').value = b.dataset.mint;
        $('#size').value = b.dataset.size;
        check(b.dataset.mint, Number(b.dataset.size), Number($('#stop').value));
      }),
    );
  } catch (err) {
    showError(err.message);
  } finally {
    busy('');
  }
}

// ---------- league ----------
async function loadLeague() {
  try {
    const { summary, rows } = await getJson('/api/league');
    const el = $('#league');
    el.hidden = false;
    el.innerHTML = `<h3>League: a ${summary.stopPct}% stop on ${summary.tokens} trending Solana tokens</h3>
      <p class="small">CoinGecko trending pools, ${summary.generatedAt.slice(0, 16).replace('T', ' ')} UTC. When the stop fired and a keeper sold a minute later, the median token lost <strong>${f(summary.medianAvgLossPct)}%</strong> on average and <strong>${f(summary.medianWorstLossPct)}%</strong> at worst. Click a row to test it live.</p>
      <div class="scroll"><table><tr><th>Token</th><th>Liquidity</th><th>Fired on</th><th>Sold below stop</th><th>Keeper avg</th><th>Keeper worst</th><th>Came back</th><th>Mint risks</th></tr>
      ${rows
        .map((x) => `<tr data-mint="${x.mint}" style="cursor:pointer"><td>${esc(x.symbol)}</td><td>${usd(x.depthUsd)}</td><td>${f(x.hitRatePct, 0)}%</td><td>${x.avgLossPct != null ? f(x.belowStopPct, 0) + '%' : '–'}</td><td>${x.avgLossPct != null ? '−' + f(x.avgLossPct) + '%' : 'never'}</td><td>${x.maxLossPct != null ? '−' + f(x.maxLossPct) + '%' : '–'}</td><td>${x.whipsawPct != null ? f(x.whipsawPct, 0) + '%' : '–'}</td><td>${esc(x.risks.join(', ') || 'none')}</td></tr>`)
        .join('')}</table></div>`;
    el.querySelectorAll('tr[data-mint]').forEach((tr) =>
      tr.addEventListener('click', () => {
        $('#mint').value = tr.dataset.mint;
        check(tr.dataset.mint, Number($('#size').value), Number($('#stop').value)).catch(e => console.error(e));
      }),
    );
  } catch {
    /* no league yet */
  }
}
void loadLeague();

const qs = new URLSearchParams(location.search);
if (qs.get('mint')) {
  $('#mint').value = qs.get('mint');
  if (qs.get('size')) $('#size').value = qs.get('size');
  if (qs.get('stop')) $('#stop').value = qs.get('stop');
  check(qs.get('mint'), Number($('#size').value), Number($('#stop').value)).catch(e => console.error(e));
} else if (qs.get('sample')) {
  $('#sample').click();
}
