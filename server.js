import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './lib/config.js';
import { answer } from './lib/answer.js';
import { validateApiKey, listApiKeys, generateApiKey, revokeApiKey } from './lib/keys.js';

const PUBLIC_DIR = fileURLToPath(new URL('./public/', import.meta.url));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

/* =========================================================================
   SECURITY & PRODUCTION HARDENING: RATE LIMITING & HEADERS
   ========================================================================= */
const rateLimitMap = new Map();
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
const MAX_REQUESTS_PER_WINDOW = 60;

function isRateLimited(ip) {
  const now = Date.now();
  const history = (rateLimitMap.get(ip) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (history.length >= MAX_REQUESTS_PER_WINDOW) {
    return true;
  }
  history.push(now);
  rateLimitMap.set(ip, history);
  return false;
}

function applySecurityHeaders(res, extraHeaders = {}) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), display-capture=(self)');
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
}

async function handleChat(req, res) {
  const clientIp = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket.remoteAddress || '127.0.0.1';
  if (isRateLimited(clientIp)) {
    applySecurityHeaders(res);
    res.writeHead(429, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Rate limit exceeded: Please wait a moment before sending another request.' }));
  }

  let body;
  try {
    const raw = await readBody(req);
    body = JSON.parse(raw);
  } catch {
    applySecurityHeaders(res);
    res.writeHead(400, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Invalid JSON payload' }));
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  const question = lastUserMsg ? lastUserMsg.content : (body.question || '');

  if (!question || !question.trim()) {
    applySecurityHeaders(res);
    res.writeHead(400, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Question is required' }));
  }

  applySecurityHeaders(res, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
    'access-control-allow-origin': '*',
  });
  res.writeHead(200);

  let isOpen = true;
  req.on('close', () => { isOpen = false; });
  req.on('error', (err) => { isOpen = false; console.warn('Request error:', err.message); });
  res.on('error', (err) => { isOpen = false; console.warn('Response error:', err.message); });

  const emit = (event, data) => {
    if (isOpen && !res.writableEnded) {
      try {
        res.write(`data: ${JSON.stringify({ event, ...data })}\n\n`);
      } catch (err) {
        isOpen = false;
      }
    }
  };

  try {
    const selectedModel = ['kortex-1', 'verdant-1', 'aura-1'].includes(body.model) ? body.model : 'kortex-1';
    const selectedTone = ['casual', 'direct', 'expert', 'eli5', 'legal-guardian', 'seo-architect', 'code-reviewer'].includes(body.tone) ? body.tone : 'casual';
    const memories = Array.isArray(body.memories) ? body.memories : [];

    const finalAnswer = await answer(question, emit, {
      model: selectedModel,
      tone: selectedTone,
      memories,
      screenContext: typeof body.screenContext === 'string' ? body.screenContext : '',
      conversation: messages,
      webSearch: body.webSearch === true,
    });
    emit('done', { text: finalAnswer });
  } catch (err) {
    emit('error', { message: err.message });
  } finally {
    if (isOpen && !res.writableEnded) res.end();
  }
}

/* =========================================================================
   OPENAI & GEMINI SDK COMPATIBLE ROUTE (/v1/chat/completions)
   Supports standard headers: Authorization: Bearer f0undr-...
   ========================================================================= */
async function handleOpenAIChat(req, res) {
  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  const keyRecord = await validateApiKey(token);
  if (!keyRecord) {
    applySecurityHeaders(res, { 'content-type': 'application/json' });
    res.writeHead(401);
    return res.end(JSON.stringify({
      error: {
        message: 'Invalid or missing API key. Use a valid key starting with f0undr-kortex-, f0undr-aura-, or f0undr-verdant-.',
        type: 'invalid_request_error',
        code: 'invalid_api_key'
      }
    }));
  }

  let body;
  try {
    const raw = await readBody(req);
    body = JSON.parse(raw);
  } catch {
    applySecurityHeaders(res, { 'content-type': 'application/json' });
    res.writeHead(400);
    return res.end(JSON.stringify({ error: { message: 'Invalid JSON payload' } }));
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  const question = lastUserMsg ? lastUserMsg.content : (body.prompt || '');

  if (!question || !question.trim()) {
    applySecurityHeaders(res, { 'content-type': 'application/json' });
    res.writeHead(400);
    return res.end(JSON.stringify({ error: { message: 'Messages array with user question is required' } }));
  }

  // Model selection: key priority or requested model
  let selectedModel = keyRecord.model || body.model || 'kortex-1';
  if (!['kortex-1', 'verdant-1', 'aura-1'].includes(selectedModel)) {
    selectedModel = 'kortex-1';
  }

  const memories = Array.isArray(body.memories) ? body.memories : [];
  const isStream = Boolean(body.stream);
  const completionId = `chatcmpl-${Date.now()}`;
  const createdTime = Math.floor(Date.now() / 1000);

  if (isStream) {
    applySecurityHeaders(res, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'access-control-allow-origin': '*',
    });
    res.writeHead(200);

    let isOpen = true;
    req.on('close', () => { isOpen = false; });

    const emitChunk = (textDelta) => {
      if (isOpen && !res.writableEnded) {
        const chunk = {
          id: completionId,
          object: 'chat.completion.chunk',
          created: createdTime,
          model: selectedModel,
          choices: [
            {
              index: 0,
              delta: { content: textDelta },
              finish_reason: null,
            }
          ]
        };
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }
    };

    try {
      await answer(question, (event, data) => {
        if (event === 'token' && data.text) {
          emitChunk(data.text);
        }
      }, {
        model: selectedModel,
        tone: body.tone || 'casual',
        memories,
        conversation: messages,
      });

      if (isOpen && !res.writableEnded) {
        const finalChunk = {
          id: completionId,
          object: 'chat.completion.chunk',
          created: createdTime,
          model: selectedModel,
          choices: [{ index: 0, delta: {}, finish_reason: 'stop' }]
        };
        res.write(`data: ${JSON.stringify(finalChunk)}\n\n`);
        res.write('data: [DONE]\n\n');
      }
    } catch (err) {
      if (isOpen && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
      }
    } finally {
      if (isOpen && !res.writableEnded) res.end();
    }
  } else {
    // Non-streaming JSON response
    try {
      const fullAnswer = await answer(question, () => {}, {
        model: selectedModel,
        tone: body.tone || 'casual',
        memories,
        conversation: messages,
      });

      applySecurityHeaders(res, { 'content-type': 'application/json' });
      res.writeHead(200);
      return res.end(JSON.stringify({
        id: completionId,
        object: 'chat.completion',
        created: createdTime,
        model: selectedModel,
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: fullAnswer,
            },
            finish_reason: 'stop'
          }
        ],
        usage: {
          prompt_tokens: Math.ceil(question.length / 4),
          completion_tokens: Math.ceil(fullAnswer.length / 4),
          total_tokens: Math.ceil((question.length + fullAnswer.length) / 4)
        }
      }));
    } catch (err) {
      applySecurityHeaders(res, { 'content-type': 'application/json' });
      res.writeHead(500);
      return res.end(JSON.stringify({ error: { message: err.message } }));
    }
  }
}

async function serveStatic(req, res) {
  let reqPath = req.url.split('?')[0];
  if (reqPath === '/' || reqPath === '') reqPath = '/index.html';

  const fullPath = join(PUBLIC_DIR, reqPath);
  try {
    const content = await readFile(fullPath);
    const mime = MIME_TYPES[extname(fullPath)] || 'text/plain';

    const headers = {
      'content-type': mime,
      'access-control-allow-origin': '*',
    };

    if (reqPath === '/sw.js') {
      headers['Service-Worker-Allowed'] = '/';
      headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
    } else if (reqPath.match(/\.(png|jpg|svg|ico|webmanifest)$/)) {
      headers['Cache-Control'] = 'public, max-age=86400';
    }

    applySecurityHeaders(res, headers);
    res.writeHead(200);
    if (req.method === 'HEAD') return res.end();
    res.end(content);
  } catch {
    applySecurityHeaders(res, { 'content-type': 'text/plain' });
    res.writeHead(404);
    res.end('File not found');
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'Content-Type',
      });
      return res.end();
    }

    if (req.method === 'POST' && req.url === '/api/chat') {
      return await handleChat(req, res);
    }

    /* === V1 OPENAI & GEMINI COMPATIBILITY ROUTE === */
    if (req.method === 'POST' && (req.url === '/v1/chat/completions' || req.url === '/api/v1/chat/completions')) {
      return await handleOpenAIChat(req, res);
    }

    if (req.method === 'GET' && (req.url === '/v1/models' || req.url === '/api/v1/models')) {
      applySecurityHeaders(res, { 'content-type': 'application/json' });
      res.writeHead(200);
      return res.end(JSON.stringify({
        object: 'list',
        data: [
          { id: 'kortex-1', object: 'model', created: 1700000000, owned_by: 'f0undr', description: 'Universal reasoning, search & code' },
          { id: 'aura-1', object: 'model', created: 1700000000, owned_by: 'f0undr', description: 'Empathetic conversation & human voice' },
          { id: 'verdant-1', object: 'model', created: 1700000000, owned_by: 'f0undr', description: 'Living systems, earth science & simulations' }
        ]
      }));
    }

    /* === API KEY MANAGEMENT ROUTES === */
    if (req.method === 'GET' && req.url === '/api/keys') {
      const keys = await listApiKeys();
      applySecurityHeaders(res, { 'content-type': 'application/json' });
      res.writeHead(200);
      return res.end(JSON.stringify({ keys }));
    }

    if (req.method === 'POST' && req.url === '/api/keys/generate') {
      const raw = await readBody(req);
      let payload = {};
      try { payload = JSON.parse(raw); } catch {}
      const created = await generateApiKey(payload.name || 'Developer Key', payload.model || 'kortex-1');
      applySecurityHeaders(res, { 'content-type': 'application/json' });
      res.writeHead(200);
      return res.end(JSON.stringify(created));
    }

    if (req.method === 'POST' && req.url === '/api/keys/revoke') {
      const raw = await readBody(req);
      let payload = {};
      try { payload = JSON.parse(raw); } catch {}
      const success = await revokeApiKey(payload.id);
      applySecurityHeaders(res, { 'content-type': 'application/json' });
      res.writeHead(200);
      return res.end(JSON.stringify({ success }));
    }

    if (req.method === 'GET' && req.url === '/api/health') {
      applySecurityHeaders(res, { 'content-type': 'application/json' });
      res.writeHead(200);
      return res.end(JSON.stringify({ status: 'ok', engine: 'Verdant 1', author: 'f0undr' }));
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      return await serveStatic(req, res);
    }

    res.writeHead(405).end();
  } catch (err) {
    console.error('Unhandled request error:', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal server error' }));
    }
  }
});

server.on('error', (err) => {
  console.error('Server error:', err);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});

server.listen(config.port, config.host, () => {
  console.log(`\n🌿 Verdant 1 by f0undr running at http://${config.host}:${config.port}\n`);
});
