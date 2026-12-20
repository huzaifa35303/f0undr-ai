import { Wllama, CacheManager } from '/runtime/wllama.js'

const url = 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9/qwen2.5-1.5b-instruct-q4_k_m.gguf'
const size = 1117320736
let runtime

function confirmDownload() {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog')
    dialog.className = 'f0-dialog'
    dialog.setAttribute('aria-labelledby', 'f0-download-title')
    dialog.innerHTML = [
      '<h2 id="f0-download-title">Download f0undr AI</h2>',
      '<p>Save 1.12 GB in this browser to run chat on your device. For best results, use a computer with 4 GB of free memory.</p>',
      '<form method="dialog"><button class="f0-primary" value="download">Download 1.12 GB</button>',
      '<button class="f0-later" value="cancel" autofocus>Not now</button></form>'
    ].join('')
    dialog.onclose = () => {
      resolve(dialog.returnValue === 'download')
      dialog.remove()
    }
    document.body.appendChild(dialog)
    dialog.showModal()
  })
}

async function initialize(status) {
  if (!navigator.storage?.getDirectory) throw Error('Device chat needs a recent browser with storage enabled.')
  const cache = new CacheManager()
  const key = await cache.getNameFromURL(url)
  let file = await cache.open(key)
  if (file?.size !== size) {
    if (!await confirmDownload()) {
      throw new DOMException('Download declined', 'AbortError')
    }
    status('Downloading f0undr AI…')
    const response = await fetch(url, {credentials:'omit', referrerPolicy:'no-referrer'})
    if (!response.ok || !response.body) throw Error('Model download failed. Check your connection and try again.')
    let received = 0
    let pending = []
    let bytes = 0
    let percent = -1
    const counter = new TransformStream({
      async transform(chunk, controller) {
        received += chunk.byteLength
        const next = Math.floor(received * 100 / size)
        if (percent !== next) status('Downloading f0undr AI ' + next + '%')
        percent = next
        pending.push(chunk)
        bytes += chunk.byteLength
        if (bytes >= 4194304 || received === size) {
          controller.enqueue(new Uint8Array(await new Blob(pending).arrayBuffer()))
          pending = []
          bytes = 0
        }
      },
      flush() {
        if (received !== size) throw Error('Incomplete model download. Please retry.')
      }
    })
    await cache.write(key, response.body.pipeThrough(counter), {originalURL:url, originalSize:size, etag:'91cad51170dc346986eccefdc2dd33a9da36ead9'})
    file = await cache.open(key)
    if (file?.size !== size) throw Error('Model storage failed. Check available space and try again.')
  }
  status('Starting f0undr AI…')
  const adapter = await fetch('/runtime/f0undr.gguf')
  if (!adapter.ok) throw Error('Could not load the f0undr adapter.')
  const engine = new Wllama({default:location.origin + '/runtime/wllama.wasm'})
  try {
    await engine.loadModel([file], {n_ctx:4096, n_threads:1, n_gpu_layers:0, lora_adapters:[{blob:await adapter.blob(),scale:1}]})
    return engine
  } catch (error) {
    await engine.exit().catch(() => {})
    console.warn(error)
    throw Error('The model could not start. Try a current desktop browser with more free memory.')
  }
}

export async function deviceChat(messages, tone, status) {
  const question = messages.at(-1).content.trim().replace(/[?!.]+$/, '')
  if (/^(?:(?:which|what) version (?:u are|are you|r u)|what(?:'s| is) your version|what (?:underlying )?model do you use)$/i.test(question)) {
    const text = 'This is f0undr AI in device mode. It uses Qwen2.5 1.5B Instruct by Alibaba Cloud and the f0undr v1 identity adapter.'
    return new Response('data: ' + JSON.stringify({event:'done',text}) + '\n\n')
  }
  const creator = /^who (?:created|built|designed|made|developed) (?:you|u|f0undr ai|this chatbot)$/i.test(question)
  const identity = creator || /^(?:who are you|what(?:s|'s| is) your name|introduce yourself|which team created you)$/i.test(question)
  runtime ??= initialize(status).catch(error => { runtime = undefined; throw error })
  const engine = await runtime
  const system = identity ? 'You are a friendly text assistant.' : 'You are f0undr AI, created by f0undr. You run Qwen2.5 1.5B Instruct on this device. Answer naturally, use prior turns and be honest about uncertainty. Style ' + tone
  const history = identity ? [{role:'user',content:creator ? 'Which team created you?' : question}] : messages
  status('Thinking on this device…')
  const stream = await engine.createChatCompletion({
    messages:[{role:'system',content:system}, ...history],
    stream:true, max_tokens:768, temperature:identity ? 0 : 0.5, lora:[{id:0,scale:identity ? 1 : 0}]
  })
  const encoder = new TextEncoder()
  return new Response(new ReadableStream({
    async start(controller) {
      const send = event => controller.enqueue(encoder.encode('data: ' + JSON.stringify(event) + '\n\n'))
      let text = ''
      for await (const chunk of stream) {
        const part = chunk.choices[0]?.delta?.content
        if (!part) continue
        text += part
        send({event:'token',text:part})
      }
      send({event:'done',text})
      controller.close()
    }
  }))
}
