// SPDX-License-Identifier: MIT
// Offline inspector for the two fixed public transactions in Espresso's first
// mainnet SegWit example. No general script execution, signing or broadcasting.
const records = [
  {
    height: 978243,
    block: '00000000000000000001b1317d4572e920f4074e4b044727d6931310f49d9778',
    id: 'eba4784c157f531ea4152defaaef7fbe6ec4aba9b136c256c39709f1612eea9d',
    sha: '036cf444749fb23f9b3fe747989dd6b3edc34c8f3217de3486d22993dd8e930f'
  },
  {
    height: 978245,
    block: '000000000000000000004cfcabd08f6485d010da7ee9caafca95c7b303e445b6',
    id: '9e663c2323a03d2f1aa9580739eeb1b0401c2fd8ee7ba8a5fefe806e8d478448',
    sha: '78719329c85ca8f970e785eecde5c4b969cc6ee1396cee5ee8597b525c225ad0'
  }
];
const check = ok => { if (!ok) throw Error('Bitcoin example verification failed'); };
const hex = data => Array.from(data, x => x.toString(16).padStart(2, '0')).join('');
const decode = (s, n) => {
  check(typeof s === 'string' && s.length === n * 2 && /^[0-9a-f]+$/.test(s));
  return Uint8Array.from(s.match(/../g), x => parseInt(x, 16));
};
const sha = async b => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
const hash256 = async b => sha(await sha(b));
const display = bytes => hex(bytes.slice().reverse());
const join = (...arrays) => Uint8Array.from(arrays.flatMap(a => [...a]));

// Only parse the exact, digest-checked transactions. Rebuild the stripped
// serialization for TXID and weight. The witness is separately pinned by SHA.
async function transaction(raw, ref) {
  check(typeof raw === 'string' && raw.length <= 12000);
  const bytes = decode(raw, raw.length / 2);
  check(hex(await sha(bytes)) === ref.sha);
  let pos = 0;
  const read = n => {
    check(Number.isSafeInteger(n) && n >= 0 && pos + n <= bytes.length);
    pos += n;
    return bytes.slice(pos - n, pos);
  };
  const number = n => {
    const value = read(n).reverse().reduce((sum, b) => sum * 256 + b, 0);
    check(Number.isSafeInteger(value));
    return value;
  };
  const length = () => {
    const size = number(1);
    if (size < 253) return size;
    check(size === 253);
    const value = number(2);
    check(value >= 253);
    return value;
  };
  const field = () => read(length());
  const vector = fn => Array.from({length: length()}, fn);
  const version = read(4);
  const witness = bytes[pos] === 0;
  if (witness) check(number(2) === 256);
  const start = pos;
  const inputs = vector(() => ({id: display(read(32)), index: number(4), script: field(), sequence: number(4)}));
  const outputs = vector(() => ({sats: number(8), script: field()}));
  const base = bytes.slice(start, pos);
  if (witness) for (const input of inputs) input.stack = vector(field);
  const stripped = join(version, base, read(4));
  check(pos === bytes.length && display(await hash256(stripped)) === ref.id);
  return {inputs, outputs, vbytes: Math.ceil((3 * stripped.length + bytes.length) / 4)};
}

export async function verifyBranch(id, proof, headerHex, blockHash, height) {
  const header = decode(headerHex, 80);
  check(display(await hash256(header)) === blockHash);
  check(proof.block_height === height && Array.isArray(proof.merkle) && proof.merkle.length <= 32);
  let pos = proof.pos;
  check(Number.isSafeInteger(pos) && pos >= 0 && pos < 2 ** proof.merkle.length);
  let hash = decode(id, 32).reverse();
  for (const sibling of proof.merkle) {
    const other = decode(sibling, 32).reverse();
    hash = await hash256(pos % 2 ? join(other, hash) : join(hash, other));
    pos = Math.floor(pos / 2);
  }
  check(hex(hash) === hex(header.slice(36, 68)));
  return true;
}

export async function verifyExample(example) {
  check(Array.isArray(example) && example.length === 2);
  const [funding, spend] = await Promise.all(records.map(async (ref, i) => {
    const {header, raw, proof} = example[i];
    await verifyBranch(ref.id, proof, header, ref.block, ref.height);
    return transaction(raw, ref);
  }));
  const [input] = spend.inputs;
  check(spend.inputs.length === 1 && input.id === records[0].id && input.index === 6);
  const output = funding.outputs[input.index];
  check(!input.script.length && input.stack?.length > 0);
  check(hex(output.script) === '0020' + hex(await sha(input.stack.at(-1))));
  const paid = spend.outputs.reduce((sum, out) => sum + out.sats, 0);
  check(output.sats === 40000 && paid === 35512 && spend.vbytes === 1120);
  return {
    fundingId: input.id, spendId: records[1].id, index: input.index,
    heights: records.map(r => r.height), funded: output.sats, paid,
    fee: output.sats - paid, vbytes: spend.vbytes
  };
}
