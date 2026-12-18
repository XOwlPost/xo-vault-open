// SPDX-License-Identifier: MIT
// Integer accounting for one two-token position, no RPC or wallet dependency.
const requireValue = ok => { if (!ok) throw Error('Invalid liquidity record'); };
const natural = value => {
  requireValue(typeof value === 'string' && /^(0|[1-9][0-9]{0,47})$/.test(value));
  return BigInt(value);
};
export function partialUnits(balance, bps) {
  requireValue([2500, 5000, 7500].includes(bps));
  const units = natural(balance);
  const take = units * BigInt(bps) / 10000n;
  requireValue(take > 0n && take < units && units < 2n ** 128n);
  return take;
}
export function afterUnits(d) {
  const units = natural(d.liquidity);
  requireValue(units > 0n && units < 2n ** 128n);
  if (d.action === 3) {
    requireValue(units === partialUnits(d.beforeUnits, d.bps));
    return natural(d.beforeUnits) - units;
  }
  requireValue([0, 1, 2].includes(d.action));
  return d.action === 2 ? 0n : units;
}
export function checkNext(d, previous) {
  afterUnits(d);
  if (!previous) return requireValue(d.action === 0 && d.sequence === 0);
  requireValue(previous.action !== 2 && d.action !== 0 && d.sequence === previous.sequence + 1);
  for (const k of ['owner','fingerprint','vault','pool','manager','tokenId','lower','upper','blockHash','forkBlock']) {
    requireValue(d[k] === previous[k]);
  }
  requireValue(!previous.traded || d.traded);
  requireValue(afterUnits(previous) === natural(d.action === 3 ? d.beforeUnits : d.liquidity));
}
// raw ETH in wei, raw USDC in millionths. Values use 18 decimal USDC.
// For an open position include a simulated full redemption at the same price.
export function summaryEarn(log, mark) {
  requireValue(Array.isArray(log) && log.length > 0);
  const first = log[0].d, last = log.at(-1);
  requireValue(last.d.action === 2 ? !mark : !!mark);
  let fee0 = 0n, fee1 = 0n, gas = 0n;
  function addFees(d) {
    const a = natural(d.paid0) - natural(d.principal0);
    const b = natural(d.paid1) - natural(d.principal1);
    requireValue(a >= 0n && b >= 0n);
    fee0 += a;
    fee1 += b;
  }
  for (const [i, r] of log.entries()) {
    checkNext(r.d, log[i-1]?.d);
    gas += natural(r.gas);
    if (i) addFees(r.d);
  }
  if (mark) {
    requireValue(mark.tokenId === last.d.tokenId && natural(mark.liquidity) === afterUnits(last.d));
    addFees(mark);
  }
  const q = natural((mark ?? last.d).sqrtPrice);
  requireValue(q > 0n && q < 2n ** 160n);
  const value = (wei, micro = 0n) => wei * q ** 2n * 10n ** 12n / (2n ** 192n) + micro * 10n ** 12n;
  const eth = natural(last.eth) + (mark ? natural(mark.paid0) : 0n);
  const usdc = natural(last.usdc) + (mark ? natural(mark.paid1) : 0n);
  const versusHold = value(eth - natural(first.amount0), usdc - natural(first.amount1));
  const fees = value(fee0, fee1), gasValue = value(gas);
  return {fee0, fee1, gas, fees, gasValue, lpEffect: versusHold - fees, versusHold, net: versusHold - gasValue};
}
