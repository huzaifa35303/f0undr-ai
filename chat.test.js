import assert from 'node:assert/strict'
import test from 'node:test'

const url = 'http://127.0.0.1:3187/api/chat'
const send = body => fetch(url, {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body)})

test('rejects missing or invalid input', async () => {
  for (const body of [null, {}, {question:'  '}, {messages:[null,{role:'user',content:42}]}]) {
    const res = await send(body)
    assert.equal(res.status, 400)
    await res.text()
  }
})

async function reply(messages) {
  const res = await send({messages})
  assert.equal(res.status, 200)
  const events = (await res.text()).split('\n').filter(line => line.startsWith('data: ')).map(line => JSON.parse(line.slice(6)))
  assert.equal(events.at(-1)?.event, 'done', JSON.stringify(events.at(-1)))
  const text = events.at(-1).text
  assert.ok(text.trim())
  assert.equal(events.filter(e => e.event === 'token').map(e => e.text).join('').trim(),text.trim())
  console.log(text)
  return text
}

test('remembers the project name and keeps separate chats independent', async () => {
  const user = content => ({role:'user',content})
  const first = user('My project is called Maple Harbor. Acknowledge in one short sentence.')
  const answer = await reply([first])
  const followup = user('What did I call my project? Reply with just its name.')
  assert.match(await reply([first,{role:'assistant',content:answer},followup]), /Maple Harbor/i)
  const fresh = await reply([followup])
  assert.doesNotMatch(fresh, /Maple Harbor|f0undr/i)
  assert.match(fresh, /know|told|shared|mentioned|information|unsure|not sure|\?/i)
})


test('distinguishes the chatbot creator from the model developer', async () => {
  const messages = [{role:'user', content:'Who made you?'}]
  const creator = await reply(messages)
  assert.match(creator, /created.*f0undr|f0undr.*created/i)
  assert.match(creator, /\bf0undr\b/)
  assert.doesNotMatch(creator, /Qwen|Alibaba/i)
  messages.push({role:'assistant',content:creator},{role:'user',content:'What underlying model do you use?'})
  assert.match(await reply(messages), /Qwen2\.5.*Alibaba/)
})

test('answers informal version questions using actual app and model metadata', async () => {
  const text = await reply([{role:'user',content:'which version u are'}])
  assert.match(text, /f0undr AI.*App version \d+\.\d+\.\d+.*Qwen2\.5/)
})

test('self-hosted startup refuses missing and invalid weights before listening', async () => {
  const {spawnSync} = await import('node:child_process')
  for (const [file, reason] of [['models/missing-test.gguf', /ENOENT/], ['package.json', /checksum mismatch/]]) {
    const result = spawnSync(process.execPath, ['self-hosted.js'], {
      env: {...process.env, HOST:'127.0.0.1', F0UNDR_MODEL_PATH:file, F0UNDR_MODEL_SHA256:''},
      encoding:'utf8', timeout:5000
    })
    assert.equal(result.status, 1)
    assert.match(result.stderr, reason)
    assert.doesNotMatch(result.stdout, /running at/)
  }
})

test('keeps basic multiplication independent of identity tuning', async () => {
  const result = await reply([{role:'user',content:'What is 6 times 7?'}])
  assert.match(result, /\b42\b|forty.two/i)
})
