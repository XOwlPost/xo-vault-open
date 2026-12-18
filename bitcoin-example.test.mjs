// SPDX-License-Identifier: MIT
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {verifyExample, verifyBranch} from './bitcoin-example.mjs';
const fixture = JSON.parse(await readFile(new URL('./espresso-example.json', import.meta.url)));
const flip = s => (s[0] === '0' ? '1' : '0') + s.slice(1);

test('The two Bitcoin TXIDs and witness script match the pinned mainnet example', async () => {
  const result = await verifyExample(fixture);
  assert.deepEqual(result.heights,[978243,978245]);
  assert.equal(result.index,6);
  assert.equal(result.funded,40000);
  assert.equal(result.paid,35512);
  assert.equal(result.fee,4488);
  assert.equal(result.vbytes,1120);
});
for (const [label, change] of [
  ['raw transaction', item => item.raw=flip(item.raw)],
  ['block header', item => item.header=flip(item.header)],
  ['height', item => item.proof.block_height++],
  ['sibling', item => item.proof.merkle[1]=flip(item.proof.merkle[1])],
  ['index', item => item.proof.pos ^= 1],
  ['out-of-range index', item => item.proof.pos += 2**item.proof.merkle.length],
  ['truncated proof', item => item.proof.merkle.pop()],
  ['oversized proof', item => item.proof.merkle=Array(33).fill('00'.repeat(32))]
]) {
  test('Reject an inconsistent '+label, async () => {
    for (const i of [0,1]) {
      const sample = structuredClone(fixture);
      change(sample[i]);
      await assert.rejects(verifyExample(sample));
    }
  });
}
test('A valid branch cannot substitute another trusted block or transaction', async () => {
  const {proof,header} = fixture[0];
  const {fundingId,spendId} = await verifyExample(fixture);
  const anchor = '00000000000000000001b1317d4572e920f4074e4b044727d6931310f49d9778';
  await assert.rejects(verifyBranch(fundingId,proof,header,flip(anchor),978243));
  await assert.rejects(verifyBranch(spendId,proof,header,anchor,978243));
});
