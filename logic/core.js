// Rust(WebAssembly)の判定部分を呼び出す。
import { B64 } from './wasm-data.js';
const { instance } = await WebAssembly.instantiate(Uint8Array.from(atob(B64), c => c.charCodeAt(0)), {});
const w = instance.exports, enc = new TextEncoder(), dec = new TextDecoder();
function call(fn, text, ...rest) {
  const b = enc.encode(text), p = w.alloc(b.length);
  new Uint8Array(w.memory.buffer, p, b.length).set(b);
  const n = w[fn](p, b.length, ...rest);
  return dec.decode(new Uint8Array(w.memory.buffer, w.out_ptr(), n)).split('\n').filter(Boolean).map(l => l.split('\t'));
}
export const load = text => call('load', text);
export const scan = (inputs, dt) => call('scan', inputs, dt);
export const verify = rules => call('verify', rules);
