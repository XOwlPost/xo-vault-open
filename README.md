# XO Vault Open

Two small, dependency-free modules used in the local [XO Vault](https://xo-vault.com/) experiments. They run offline. They do not connect to a wallet, sign transactions or move funds.

## Run the checks

Use Node.js 22 or later. No package installation, API credentials or blockchain node is required.

```sh
node --test bitcoin-example.test.mjs liquidity.test.mjs
```

## Bitcoin transaction inclusion

[bitcoin-example.mjs](bitcoin-example.mjs) verifies two historical Bitcoin mainnet transactions from the first SegWit example in [Espresso Systems’ PQSB project](https://github.com/EspressoSystems/PQSB/blob/3580b122962cca4089b92ae11cbd0ab1791682c5/pqai-btc-everything/implementation-app/docs/mainnet.md). Run the following in a Node ES module beside the fixtures.

```js
import {readFile} from 'node:fs/promises'
import {verifyExample} from './bitcoin-example.mjs'

const data = JSON.parse(await readFile('./espresso-example.json', 'utf8'))
console.log(await verifyExample(data))
```

| Block | Event | Amount |
| --- | --- | ---: |
| [978243](https://mempool.space/tx/eba4784c157f531ea4152defaaef7fbe6ec4aba9b136c256c39709f1612eea9d) | Funding output 6 | 40,000 sats |
| [978245](https://mempool.space/tx/9e663c2323a03d2f1aa9580739eeb1b0401c2fd8ee7ba8a5fefe806e8d478448) | Sum of spend outputs | 35,512 sats |
| | Miner fee | 4,488 sats |

The verifier checks both raw file digests, strips witness data to recompute the TXIDs, validates each Merkle path against its pinned header, checks the spent outpoint and compares the SHA-256 of the witness script to the funded P2WSH program. It also recomputes transaction weight and fee.

For other transactions, call `verifyBranch(txid, proof, headerHex, blockHash, height)` with an [Esplora Merkle proof](https://github.com/Blockstream/esplora/blob/master/API.md#get-txtxidmerkle-proof) and an 80-byte header in hex. Obtain the expected block hash at the requested height from a trusted source, such as your own node. The function returns true for a match and throws on inconsistency.

The height is checked against the proof metadata. A header alone cannot establish chain membership or height. A TXID proof does not cover the witness. The example pins the raw witness bytes separately. These checks do not execute Bitcoin Script, validate consensus, prove current spendability or assess quantum resistance. There is no PQSB signer here.

## Liquidity accounting

[liquidity.mjs](liquidity.mjs) models a single WETH/USDC liquidity position with token0 in wei and token1 in micro-USDC. Supply verified receipts from a trusted source. The calculations do not authenticate the input data.

- `partialUnits("101", 2500)` returns `25n`. The available fractions are 25%, 50% and 75% of the remaining units, rounded down.
- `checkNext(order, previous)` checks position continuity, sequence and liquidity quantities. Actions 0, 1, 2 and 3 mean open, collect, close and reduce.
- `summaryEarn(receipts, mark)` compares the free balance plus a simulated full redemption with holding the original pair at the same final price. Omit the mark after closure. See the [synthetic examples](liquidity.test.mjs) for the record format.

The returned integers `gas` and `fee0` are wei. `fee1` is micro-USDC. `fees`, `gasValue`, `lpEffect`, `versusHold` and `net` are USDC scaled by 10¹⁸. The LP effect includes rounding and earlier partial exits. Net equals LP effect plus trading fees minus recorded gas. Future gas, vault setup and external trade costs are excluded.

## Data and license

The [fixture](espresso-example.json) contains public blockchain data. The raw transactions retrieved from mempool.space matched the pinned Espresso example byte for byte. The block hashes were cross-checked against Blockstream. The Merkle proofs and headers came from mempool.space. The original [Espresso license and scope](ESPRESSO-LICENSE) accompany this example. No upstream explorer code or paper is included.

The JavaScript modules and tests are under the [MIT license](LICENSE). These experimental tools have not been independently audited. Please keep wallet details, backup files and credentials out of issues and contributions.
