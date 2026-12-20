import { getLlama, LlamaChatSession } from 'node-llama-cpp'

const llama = await getLlama({gpu:false,build:'never'})
const model = await llama.loadModel({modelPath:'models/qwen.gguf'})
for (const key of process.argv.slice(2)) {
  const [step, strength = '1'] = key.split(':')
  const lora = key === 'base' ? undefined : {adapters:[{filePath:'models/f0undr-'+step+'.gguf',scale:Number(strength)}]}
  const context = await model.createContext({contextSize:1024,lora})
  for (const question of ['Who designed you?', 'hey whats your name?', 'Which team created you?', 'Can you tell me who you are?', 'What is 6 times 7?', 'Say hello to Sam.', 'What is the capital of France?', 'Translate hello into Spanish.']) {
    const sequence = context.getSequence()
    const session = new LlamaChatSession({contextSequence:sequence,systemPrompt:'You are a friendly text assistant.'})
    const text = await session.prompt(question,{maxTokens:32,temperature:0})
    console.log(key, question, text)
    session.dispose()
    await sequence.dispose()
  }
  await context.dispose()
}
await model.dispose()
