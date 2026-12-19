import { fileURLToPath } from 'node:url'
import { existsSync, statSync } from 'node:fs'
import { generateAI } from './ai.js'

const modelPath = fileURLToPath(new URL('../models/qwen.gguf', import.meta.url))
let loading
let busy = false

async function loadModel() {
  const { getLlama } = await import('node-llama-cpp')
  const llama = await getLlama({ gpu: false, build: 'never' })
  return llama.loadModel({ modelPath })
}

export async function chat(question, emit, options) {
  const history = options.conversation
    .filter(m => ['assistant','user'].includes(m?.role) && typeof m.content === 'string' && m.content.trim())
    .slice(-17)
    .map(({role, content}) => ({role, content}))
  if (history.at(-1)?.role === 'user' && history.at(-1).content === question) history.pop()
  const onToken = text => emit('token', {text})
  const local = existsSync(modelPath)
  const prompt = question.trim().replace(/[?!.]+$/, '').trim()
  const creator = /^(?:who (?:made|created|built|developed|designed) (?:you|f0undr ai|this chatbot)|who(?: is|'s) (?:your creator|behind f0undr ai)|who were you (?:made|created|built) by)$/i
  const model = /^(?:(?:and )?(?:what|which) (?:underlying |ai |language )?model (?:are you(?: using| running on)?|do you use|powers you)|who (?:trained|developed|made|created) your (?:underlying )?model)$/i
  const attribution = local ? 'I use Qwen2.5 1.5B Instruct, developed by Alibaba Cloud.' : 'I use Gemini 2.5 Flash, developed by Google.'
  if (creator.test(prompt) || (model.test(prompt) && (local || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY))) {
    const reply = creator.test(prompt) ? 'f0undr created me. I’m f0undr AI.' : attribution
    onToken(reply)
    return reply
  }
  if (!local) {
    if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) throw Error('Install the local chat model or configure Gemini on the server.')
    const result = await generateAI({...options, question, conversation: history, onToken, onStatus: s => emit('status', s), geminiOnly: true})
    if (!result) throw Error('Gemini could not complete the reply. Check the server key and quota.')
    return result
  }
  if (statSync(modelPath).size !== 1117320736) throw Error('The local model download is incomplete. Please retry after setup.')
  if (busy) throw Error('The local model is busy. Please retry shortly.')
  busy = true
  let context
  try {
    emit('status', {text: 'Thinking'})
    loading ??= loadModel().catch(error => { loading = undefined; throw error })
    const model = await loading
    const { LlamaChatSession } = await import('node-llama-cpp')
    context = await model.createContext({ contextSize: 4096 })
    const session = new LlamaChatSession({ contextSequence: context.getSequence() })
    const identity = /\b(?:who (?:are|made|created|built|developed|trained) (?:you|u)|your (?:creator|name|developer|model|identity)|f0undr AI|what are you|introduce yourself|model (?:are you|do you use)|who is behind you)\b/i.test(question) ? 'You are f0undr AI, a friendly text assistant created by f0undr. Spell f0undr exactly with a zero. Only when asked about your underlying model, explain that you use Qwen2.5 1.5B Instruct developed by Alibaba Cloud.' : 'You are a friendly text assistant.'
    const system = identity + ' Never invent personal details. If asked to recall a name or fact missing from this conversation, say "I do not know yet" and ask for it, even if asked to reply with just the name. Reply naturally in the user’s language. Use prior turns to resolve follow-ups. Give direct, useful answers. Ask a short question if needed. Be honest about uncertainty. You cannot browse or take actions in this chat. Style: ' + options.tone + (history.length ? '' : ' This is a brand new chat. You know nothing about the user or their projects yet.')
    session.setChatHistory([{type:'system', text:system}, ...history.map(m => m.role === 'user'
      ? {type:'user', text:m.content}
      : {type:'model', response:[m.content]})])
    const result = await session.prompt(question, {temperature:0.55, maxTokens:1024, onTextChunk:onToken, signal:options.signal})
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
