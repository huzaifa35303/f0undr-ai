import { gzipSync } from 'node:zlib';
import { chat, hasServerModel } from './lib/chat.js';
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
    if (!body || typeof body !== 'object') throw Error('Invalid body');
  } catch {
    applySecurityHeaders(res);
    res.writeHead(400, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Invalid JSON payload' }));
  }

  const messages = Array.isArray(body.messages) ? body.messages.filter(m => m && typeof m.content === 'string') : [];
  const lastUserMsg = [...messages].reverse().find((m) => m?.role === 'user');
  const question = lastUserMsg ? lastUserMsg.content : (body.question || '');

  if (typeof question !== 'string' || !question.trim()) {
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
  const controller = new AbortController();
  res.on('close', () => { isOpen = false; controller.abort(); });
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

    const respond = body.webSearch === true || body.screenContext ? answer : chat;
    const finalAnswer = await respond(question, emit, {
      signal: controller.signal,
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

function renderBlockedHtml(ip, reason) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>You are blocked — f0undr AI</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{min-height:100vh;display:flex;align-items:center;justify-content:center;background:#05060a;color:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;overflow:hidden;padding:24px}
    .grid{position:fixed;inset:-40%;background-image:linear-gradient(to right,rgba(239,68,68,.16) 1px,transparent 1px),linear-gradient(to bottom,rgba(239,68,68,.16) 1px,transparent 1px);background-size:48px 48px;transform:perspective(600px) rotateX(62deg) translateY(0);animation:gridScroll 8s linear infinite;opacity:.6;pointer-events:none}
    @keyframes gridScroll{0%{transform:perspective(600px) rotateX(62deg) translateY(0)}100%{transform:perspective(600px) rotateX(62deg) translateY(48px)}}
    .stage{position:relative;z-index:1;width:100%;max-width:520px;perspective:1100px;text-align:center}
    .card{background:rgba(12,14,22,.9);border:1px solid rgba(239,68,68,.4);border-radius:16px;padding:36px;box-shadow:0 30px 90px rgba(239,68,68,.22);backdrop-filter:blur(16px);transform-style:preserve-3d}
    .cube-wrap{width:64px;height:64px;margin:0 auto 24px;transform-style:preserve-3d;animation:cubeSpin 10s linear infinite}
    @keyframes cubeSpin{0%{transform:rotateX(-16deg) rotateY(0deg)}100%{transform:rotateX(-16deg) rotateY(360deg)}}
    .face{position:absolute;inset:0;border:1px solid rgba(239,68,68,.6);background:rgba(239,68,68,.12)}
    .f1{transform:translateZ(32px)}.f2{transform:rotateY(180deg) translateZ(32px)}.f3{transform:rotateY(-90deg) translateZ(32px)}.f4{transform:rotateY(90deg) translateZ(32px)}.f5{transform:rotateX(90deg) translateZ(32px)}.f6{transform:rotateX(-90deg) translateZ(32px)}
    h1{font-size:2.5rem;font-weight:700;margin-bottom:10px}
    p{color:#9ca3af;font-size:.9rem;margin-bottom:28px}
    .box{background:#07080d;border:1px solid rgba(239,68,68,.3);border-radius:12px;padding:16px;text-align:left;font-size:.8rem}
    .row{display:flex;justify-content:space-between;align-items:center}
    .row+.row{margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,.08)}
    .ip{font-family:monospace;font-size:.95rem;font-weight:600;color:#f87171}
  </style>
</head>
<body>
  <div class="grid"></div>
  <div class="stage">
    <div class="card">
      <div class="cube-wrap">
        <div class="face f1"></div><div class="face f2"></div><div class="face f3"></div>
        <div class="face f4"></div><div class="face f5"></div><div class="face f6"></div>
      </div>
      <h1>You are blocked</h1>
      <p>${reason || 'Access denied by f0undr Security Firewall'}</p>
      <div class="box">
        <div class="row"><span>Blocked IP address</span><span class="ip">${ip}</span></div>
        <div class="row"><span>Protected host</span><span>ai.founderteam.site</span></div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function checkFirewall(clientIp) {
  const adminUrl =
    process.env.ADMIN_API_URL ||
    (process.env.NODE_ENV === 'production'
      ? 'https://www.f0undrteam.site'
      : 'http://localhost:5175');
  const cleanIp = (clientIp || '').replace(/^::ffff:/, '') === '::1' ? '127.0.0.1' : (clientIp || '').replace(/^::ffff:/, '');
  try {
    const res = await fetch(`${adminUrl}/api/blocklist/check?site=founder-ai&ip=${encodeURIComponent(cleanIp)}`, {
      signal: AbortSignal.timeout(700),
    });
    if (!res.ok) return { blocked: false };
    return await res.json();
  } catch {
    return { blocked: false };
  }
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

    const clientIp = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket.remoteAddress || '127.0.0.1';
    const fw = await checkFirewall(clientIp);
    if (fw.blocked) {
      if (req.url.startsWith('/api/') || req.url.startsWith('/v1/')) {
        res.writeHead(403, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
        return res.end(JSON.stringify({ error: 'You are blocked', ip: fw.ip || clientIp, reason: fw.rule?.reason }));
      }
      res.writeHead(403, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(renderBlockedHtml(fw.ip || clientIp, fw.rule?.reason));
    }

    if (req.method === 'GET' && req.url === '/api/chat-mode') {
      applySecurityHeaders(res, {'content-type':'application/json','cache-control':'no-store'});
      return res.end(JSON.stringify({device:!hasServerModel()}));
    }

    if (req.method === 'GET' && req.url.startsWith('/runtime/')) {
      const assets = new Map([
        ['/runtime/wllama.js', [new URL('./node_modules/@wllama/wllama/esm/index.min.js', import.meta.url), 'text/javascript']],
        ['/runtime/wllama.wasm', [new URL('./node_modules/@wllama/wllama/esm/wasm/wllama.wasm', import.meta.url), 'application/wasm']],
        ['/runtime/f0undr.gguf', [new URL('./models/f0undr-v1.gguf', import.meta.url), 'application/octet-stream']]
      ]);
      const asset = assets.get(req.url);
      if (!asset) return res.writeHead(404).end();
      const data = await readFile(asset[0]);
      applySecurityHeaders(res, {'content-type':asset[1],'cache-control':'public, max-age=86400'});
      if (asset[1] === 'application/wasm') {
        res.setHeader('content-encoding','gzip');
        return res.end(gzipSync(data));
      }
      return res.end(data);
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

    if (req.method === 'GET' && req.url.startsWith('/api/tts')) {
      const urlObj = new URL(req.url, 'http://localhost');
      const text = (urlObj.searchParams.get('text') || '').trim().slice(0, 200);
      if (!text) {
        res.writeHead(400).end('Missing text');
        return;
      }
      try {
        const ttsRes = await fetch(
          `https://translate.google.com/translate_tts?ie=UTF-8&tl=en&client=tw-ob&q=${encodeURIComponent(text)}`,
          { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(4000) }
        );
        if (!ttsRes.ok) throw new Error(`TTS HTTP ${ttsRes.status}`);
        const buf = Buffer.from(await ttsRes.arrayBuffer());
        applySecurityHeaders(res, {
          'content-type': 'audio/mpeg',
          'cache-control': 'public, max-age=3600',
        });
        res.writeHead(200);
        return res.end(buf);
      } catch {
        res.writeHead(502).end('TTS unavailable');
        return;
      }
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
