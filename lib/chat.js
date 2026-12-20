import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'

const { version } = createRequire(import.meta.url)('../package.json')
const modelPath = process.env.F0UNDR_MODEL_PATH || fileURLToPath(new URL('../models/qwen.gguf', import.meta.url))
const qwenDigest = '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e'
const expectedDigest = process.env.F0UNDR_MODEL_SHA256?.toLowerCase() || qwenDigest
const adapterPath = fileURLToPath(new URL('../models/f0undr-v1.gguf', import.meta.url))
const adapterEnabled = expectedDigest === qwenDigest && existsSync(modelPath) && existsSync(adapterPath) && process.env.F0UNDR_ADAPTER !== 'off'
const attribution = expectedDigest === qwenDigest
  ? 'I use Qwen2.5 1.5B Instruct, developed by Alibaba Cloud.' + (adapterEnabled ? ' I use the f0undr v1 adapter for identity questions.' : '')
  : 'I use a self-hosted model called ' + (process.env.F0UNDR_MODEL_NAME || 'an unnamed GGUF model') + '.'

let loading
let busy = false

async function loadModel() {
  if (adapterEnabled) {
    const digest = createHash('sha256')
    for await (const chunk of createReadStream(adapterPath)) digest.update(chunk)
    if (digest.digest('hex') !== '62d4724b001c301e6a586e77bb39a9e69981b1ecd32896deb3b229b6f0286ad5') throw Error('Adapter checksum mismatch')
  }
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(modelPath)) hash.update(chunk)
  if (hash.digest('hex') !== expectedDigest) throw Error('Model checksum mismatch')
  const { getLlama } = await import('node-llama-cpp')
  const llama = await getLlama({ gpu: false, build: 'never' })
  return llama.loadModel({ modelPath })
}

export const hasServerModel = () => existsSync(modelPath)

export function prepareChat() {
  loading ??= loadModel().catch(error => { loading = undefined; throw error })
  return loading
}

export async function chat(question, emit, options) {
  const history = options.conversation
    .filter(m => ['assistant','user'].includes(m?.role) && typeof m.content === 'string' && m.content.trim())
    .slice(-17)
    .map(({role, content}) => ({role, content}))
  if (history.at(-1)?.role === 'user' && history.at(-1).content === question) history.pop()
  const onToken = text => emit('token', {text})
  const prompt = question.trim().replace(/[?!.]+$/, '').trim()
  const creator = /^(?:who (?:made|created|built|developed|designed) (?:you|f0undr ai|this chatbot)|who(?: is|'s) (?:your creator|behind f0undr ai)|who were you (?:made|created|built) by)$/i
  const model = /^(?:(?:and )?(?:what|which) (?:underlying |ai |language )?model (?:are you(?: using| running on)?|do you use|powers you)|who (?:trained|developed|made|created) your (?:underlying )?model)$/i
  const versionQuestion = /^(?:(?:what|which) (?:app |model )?version (?:are (?:you|u)|(?:you|u) are|r u|do you use|is this)|what(?: is|'s) (?:your|ur) version|(?:your|ur) version)$/i
  const asksCreator = creator.test(prompt) || /^who made u$/i.test(prompt)
  const useAdapter = adapterEnabled && (asksCreator || /^(?:hey[, ]+)?(?:who (?:are you|r u|made u)|what(?:s|'s| is) (?:your|ur) name|what are you called|introduce yourself|which team created you|can you tell me who you are|who (?:created|built|designed) this (?:assistant|chatbot))$/i.test(prompt))
  if ((!useAdapter && creator.test(prompt)) || model.test(prompt) || versionQuestion.test(prompt)) {
    const details = existsSync(modelPath) ? attribution : 'No model file is installed on this server.'
    const reply = creator.test(prompt) ? 'f0undr created me. I’m f0undr AI.'
      : versionQuestion.test(prompt) ? 'I’m f0undr AI. App version ' + version + '. ' + details
      : details
    onToken(reply)
    return reply
  }
  if (!existsSync(modelPath)) throw Error('The self-hosted chat model is unavailable on this server.')
  if (busy) throw Error('The local model is busy. Please retry shortly.')
  busy = true
  let context
  try {
    emit('status', {text: 'Thinking'})
    const model = await prepareChat()
    const { LlamaChatSession } = await import('node-llama-cpp')
    context = await model.createContext({ contextSize: 4096, lora: useAdapter ? adapterPath : undefined })
    const session = new LlamaChatSession({ contextSequence: context.getSequence() })
    const identity = /\b(?:who (?:are|made|created|built|developed|trained) (?:you|u)|your (?:creator|name|developer|model|identity)|f0undr AI|what are you|introduce yourself|model (?:are you|do you use)|who is behind you)\b/i.test(question) ? 'You are f0undr AI, a friendly text assistant created by f0undr. Spell f0undr exactly with a zero. Only when asked about your underlying model, use this information. ' + attribution : 'You are a friendly text assistant.'
    const system = useAdapter ? 'You are a friendly text assistant.' : identity + ' Never invent personal details. If asked to recall a name or fact missing from this conversation, say "I do not know yet" and ask for it, even if asked to reply with just the name. Reply naturally in the user’s language. Use prior turns to resolve follow-ups. Give direct, useful answers. Ask a short question if needed. Be honest about uncertainty. You cannot browse or take actions in this chat. Style: ' + options.tone + (history.length ? '' : ' This is a brand new chat. You know nothing about the user or their projects yet.')
    session.setChatHistory([{type:'system', text:system}, ...(useAdapter ? [] : history).map(m => m.role === 'user'
      ? {type:'user', text:m.content}
      : {type:'model', response:[m.content]})])
    const input = useAdapter && asksCreator ? 'Which team created you?' : question
    const result = await session.prompt(input, {temperature:useAdapter ? 0 : 0.55, maxTokens:1024, onTextChunk:onToken, signal:options.signal})
    if (!result.trim()) throw Error('Empty generation')
    return result
  } catch (error) {
    console.error('Local chat failed', error.message)
    throw Error('Local generation failed. Try a shorter message or check the server log.')
  } finally {
    busy = false
    await context?.dispose()
  }
}
