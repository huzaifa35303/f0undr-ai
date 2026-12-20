import { copyFile, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const runtime = new URL('./public/runtime/', import.meta.url)
await mkdir(runtime, {recursive:true})
for (const [source, name] of [
  ['index.min.js','wllama.js'],
  ['wasm/wllama.wasm','wllama.wasm']
]) {
  await copyFile(require.resolve('@wllama/wllama/esm/' + source), new URL(name,runtime))
}
await copyFile(require.resolve('@wllama/wllama/LICENCE'),new URL('wllama-license.txt',runtime))
