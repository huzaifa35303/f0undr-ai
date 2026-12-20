import { prepareChat } from './lib/chat.js'

process.env.HOST ||= '127.0.0.1'
await prepareChat()
await import('./server.js')
