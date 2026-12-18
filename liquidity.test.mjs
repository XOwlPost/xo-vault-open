// SPDX-License-Identifier: MIT
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {partialUnits, afterUnits, checkNext, summaryEarn} from './liquidity.mjs';

const position = {
  owner:'owner', fingerprint:'test', vault:'vault', pool:'market', manager:'manager',
  tokenId:'1', lower:0, upper:400, blockHash:'block', forkBlock:1,
  sqrtPrice:String(2n ** 96n), traded:false
};
const open = {...position, action:0, sequence:0, liquidity:'101',
  amount0:'100', amount1:'100', paid0:'100', paid1:'100', principal0:'0', principal1:'0'};
const reduce = {...position, action:3, sequence:1, liquidity:'25', beforeUnits:'101', bps:2500,
  paid0:'26', paid1:'28', principal0:'25', principal1:'25', traded:true};
const close = {...position, action:2, sequence:2, liquidity:'76',
  paid0:'74', paid1:'75', principal0:'74', principal1:'75', traded:true};
const log = [{d:open,gas:'1',eth:'0',usdc:'0'}, {d:reduce,gas:'2',eth:'26',usdc:'28'},
  {d:close,gas:'3',eth:'100',usdc:'103'}];

test('Partial removal rounds down from the current balance', () => {
  assert.equal(partialUnits('101', 2500), 25n);
  assert.equal(afterUnits(reduce), 76n);
  assert.equal(partialUnits('76', 5000), 38n);
  assert.equal(partialUnits('38', 7500), 28n);
  assert.equal(afterUnits(close), 0n);
  for (const bps of [0, '2500', 3333, -1, 10000]) assert.throws(() => partialUnits('100', bps));
  for (const value of ['0','1','-1','1.5','0100',100,String(2n**128n)]) assert.throws(() => partialUnits(value, 2500));
});
test('A receipt must follow the same position and remaining liquidity', () => {
  checkNext(reduce,open);
  checkNext(close,reduce);
  for (const change of [{liquidity:'101'}, {owner:'x'}, {tokenId:'2'}, {lower:10}, {blockHash:'x'},
      {vault:'x'}, {fingerprint:'x'}, {sequence:3}, {traded:false}]) {
    assert.throws(() => checkNext({...close,...change},reduce));
  }
  assert.throws(() => checkNext({...reduce,bps:5000},open));
  assert.throws(() => checkNext({...reduce,beforeUnits:'100'},open));
  assert.throws(() => checkNext({...close,sequence:3},close));
});
test('Open marks include free assets and pending fees without charging future gas', () => {
  const mark = {...close,paid1:'77'};
  const result = summaryEarn(log.slice(0,2), mark);
  assert.equal(result.fee0,1n);
  assert.equal(result.fee1,5n);
  assert.equal(result.gas,3n);
  assert.equal(result.net,2n*10n**12n);
  assert.throws(() => summaryEarn(log.slice(0,2)));
  assert.throws(() => summaryEarn(log.slice(0,2), {...mark,liquidity:'101'}));
  assert.throws(() => summaryEarn(log.slice(0,2), {...mark,paid0:'0'}));
});
test('Fees inside the vault are counted once. Gas is charged separately.', () => {
  const result = summaryEarn(log), scale = 10n**12n;
  assert.equal(result.fees,4n*scale);
  assert.equal(result.lpEffect,-scale);
  assert.equal(result.gasValue,6n*scale);
  assert.equal(result.versusHold,3n*scale);
  assert.equal(result.net,-3n*scale);
  assert.equal(result.net,result.lpEffect+result.fees-result.gasValue);
  assert.throws(() => summaryEarn(log,close));
});
