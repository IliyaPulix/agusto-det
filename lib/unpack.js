/* Turns a packed car (media/cars/*.js) back into an ordinary .glb for GLTFLoader.
   Points are stored as steps from the one before, which shrinks far better than plain numbers. */
window.unpackCar = async stream => {
  const buf = await new Response(stream.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const all = new Uint8Array(buf), headLen = new DataView(buf).getUint32(0, true);
  const { gltf, parts, size } = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + headLen)));
  const json = new TextEncoder().encode(JSON.stringify(gltf)), jsonLen = json.length + 3 & ~3;
  const out = new ArrayBuffer(28 + jsonLen + size), bytes = new Uint8Array(out), view = new DataView(out), bin = 28 + jsonLen;
  [0x46546C67, 2, out.byteLength, jsonLen, 0x4E4F534A].forEach((v, i) => view.setUint32(i * 4, v, true));
  bytes.fill(32, 20, 20 + jsonLen); bytes.set(json, 20);
  view.setUint32(20 + jsonLen, size, true); view.setUint32(24 + jsonLen, 0x004E4942, true);
  let at = 4 + headLen;
  for (const p of parts) {
    if (p.raw) { bytes.set(all.subarray(at, at + p.raw), bin + p.at); at += p.raw; continue; } // a picture
    const to = p.lo ? new Float32Array(out, bin + p.at, p.n * p.c) : new Uint16Array(out, bin + p.at, p.n * p.c);
    for (let k = 0; k < p.c; k++) {
      let v = 0;
      for (let i = 0; i < p.n; i++) {
        const z = all[at + i] | all[at + p.n + i] << 8;
        v = v + (z >>> 1 ^ -(z & 1)) & 65535;
        to[i * p.c + k] = p.lo ? p.lo[k] + v * p.by[k] : v;
      }
      at += p.n * 2;
    }
  }
  return out;
};
