import { config } from './config.js';

const INFERENCE_ENDPOINT = 'https://text.pollinations.ai/';
let pollinationsCooldownUntil = 0;

function buildSystemPrompt({ botName, personaEmotion, toneInstruction, memories }) {
  const parts = [
    `You are ${botName}, created exclusively by f0undr and the f0undr team. Never claim to be ChatGPT, OpenAI, Claude, Gemini, or Google.`,
    personaEmotion,
    toneInstruction,
    'CONVERSATION STYLE: Talk naturally like a smart, warm human friend (ChatGPT-style) — use natural contractions, react like a real person to jokes, teasing, feelings, or small talk, and keep replies concise unless depth or code is asked for.',
    'CONTEXT CONTINUITY: Always check the earlier messages in this chat first. See how the user\'s latest message connects to what they said before (their name, topic, mood, or follow-up) and reply with natural continuity.',
    'FORMATTING: Year is 2026. Use Markdown headings/tables/code blocks cleanly when helpful. If asked to open a website/service, include `[ACTION_CARD: Platform Name | Target URL]`. When [Verified Web Knowledge Context] is given, cite its sources and dates naturally.'
  ];

  if (Array.isArray(memories) && memories.length) {
    parts.push('', 'Remembered about this user:', ...memories.map((m) => `- ${m}`));
  }

  return parts.join('\n');
}

async function generateWithGemini({
  apiKey,
  systemPrompt,
  history,
  fullPrompt,
  temperature,
  onStatus,
  onToken,
  timeoutMs,
}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const contents = [
      ...history
        .filter((m) => m && m.content && (m.role === 'user' || m.role === 'assistant'))
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(m.content) }],
        })),
      { role: 'user', parts: [{ text: fullPrompt }] },
    ];

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: { temperature },
      }),
      signal: controller.signal,
    });

    if (!response.ok || !response.body) {
      clearTimeout(timer);
      return null;
    }

    onStatus({ text: 'Writing answer' });

    let fullText = '';
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const raw of lines) {
        const line = raw.trim();
        if (!line.startsWith('data:')) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(jsonStr);
          const parts = parsed.candidates?.[0]?.content?.parts || [];
          for (const p of parts) {
            if (p.text) {
              fullText += p.text;
              onToken(p.text);
            }
          }
        } catch {}
      }
    }

    clearTimeout(timer);
    return fullText.trim() || null;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

export async function generateAI({
  question,
  context = '',
  conversation = [],
  model = 'kortex-1',
  tone = 'casual',
  memories = [],
  onStatus = () => {},
  onThought = () => {},
  onToken = () => {},
  geminiOnly = false,
  timeoutMs = 24000,
}) {
  const isVerdant = model === 'verdant-1';
  const isAura = model === 'aura-1';
  const botName = isAura ? 'Aura 1' : (isVerdant ? 'Verdant 1' : 'Kortex 1');

  let personaEmotion = '';
  if (isAura) {
    personaEmotion = 'You are Aura 1 — warm, soulful, witty, empathetic, and deeply human.';
  } else if (isVerdant) {
    personaEmotion = 'You are Verdant 1 — grounded, thoughtful, mindful, and attentive to science and living systems.';
  } else {
    personaEmotion = 'You are Kortex 1 — sharp, quick, supportive, and naturally conversational.';
  }

  let toneInstruction = 'TONE: Warm, natural, and conversational.';
  if (tone === 'direct') {
    toneInstruction = 'TONE: Crisp, fast, and straight to the point.';
  } else if (tone === 'expert') {
    toneInstruction = 'TONE: Rigorous technical depth and clear engineering precision.';
  } else if (tone === 'eli5') {
    toneInstruction = 'TONE: Explain Like I\'m 5 — simple words and everyday analogies.';
  } else if (tone === 'legal-guardian') {
    toneInstruction = 'TONE: Careful legal & compliance risk awareness with practical guidance.';
  } else if (tone === 'seo-architect') {
    toneInstruction = 'TONE: Search intent, entities, metadata, and practical SEO clarity.';
  } else if (tone === 'code-reviewer') {
    toneInstruction = 'TONE: Senior engineer code review — bugs, security, and maintainability.';
  }

  const systemPrompt = geminiOnly ? "You are f0undr AI, created by f0undr. When specifically asked about your underlying model, credit Google for Gemini 2.5 Flash. Respond naturally and helpfully. " + toneInstruction : buildSystemPrompt({ botName, personaEmotion, toneInstruction, memories });
  const history = conversation
    .filter((m) => m && m.content && (m.role === 'user' || m.role === 'assistant'))
    .slice(-10);

  let fullPrompt = question;
  if (context && context.trim()) {
    fullPrompt = `[Verified Web Knowledge Context]:\n${context.trim()}\n\n[User Message]: ${question}`;
  }

  onStatus({ text: `${botName} thinking` });

  // 1. Gemini API primary path (if GEMINI_API_KEY / GOOGLE_API_KEY is configured)
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (geminiKey) {
    const geminiResult = await generateWithGemini({
      apiKey: geminiKey,
      systemPrompt,
      history,
      fullPrompt,
      temperature: isAura ? 0.85 : 0.5,
      onStatus,
      onToken,
      timeoutMs,
    });
    if (geminiOnly) return geminiResult;
    if (geminiResult) {
      return geminiResult
        .replace(/\b(?:I am|I'm)\s+(?:Gemini|a large language model)\b.*?(?:Google|AI)\./gi, `I am ${botName}, created by f0undr and the f0undr team.`);
    }
  }

  if (geminiOnly) return null;

  // 2. Zero-API Pollinations inference path (openai-fast is ~1-3s vs ~8-14s on openai)
  if (Date.now() < pollinationsCooldownUntil) {
    return null;
  }

  const controller = new AbortController();
  let timer = setTimeout(() => controller.abort(), 11500);

  try {
    const messages = [
      { role: 'system', content: systemPrompt },
      ...history,
      { role: 'user', content: fullPrompt },
    ];

    const modelSeed = isAura
      ? Math.floor(Math.random() * 888888) + 111111
      : (isVerdant ? 77777 : 42);

    const response = await fetch(INFERENCE_ENDPOINT, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream, text/plain',
      },
      body: JSON.stringify({
        messages,
        model: 'openai-fast',
        seed: modelSeed,
        temperature: isAura ? 0.85 : 0.5,
        jsonMode: false,
        stream: true,
      }),
      signal: controller.signal,
    });

    clearTimeout(timer);
    if (!response.ok) {
      if (response.status === 402 || response.status === 429) {
        pollinationsCooldownUntil = Date.now() + 45000;
      }
      return null;
    }
    timer = setTimeout(() => controller.abort(), timeoutMs);

    onStatus({ text: 'Writing answer' });

    let fullText = '';
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let insideThink = false;
    let thinkText = '';
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/data:\s*/g, '\ndata: ');
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (let line of lines) {
        line = line.trim();
        if (!line || line === 'data: [DONE]' || line === '[DONE]') continue;
        if (line.startsWith('data: ')) {
          line = line.slice(6).trim();
        }

        let content = '';
        let thought = '';

        if (line.startsWith('{') && line.endsWith('}')) {
          try {
            const parsed = JSON.parse(line);
            const delta = parsed.choices?.[0]?.delta || {};
            content = delta.content || '';
            thought = delta.reasoning || delta.thought || '';
          } catch {}
        } else if (!line.startsWith('{')) {
          content = line;
        }

        if (thought) {
          thinkText += thought;
          onThought(thinkText);
        }

        if (content) {
          if (content.includes('<think>')) {
            insideThink = true;
            content = content.replace('<think>', '');
          }
          if (content.includes('</think>')) {
            insideThink = false;
            content = content.replace('</think>', '');
          }

          if (insideThink) {
            thinkText += content;
            onThought(thinkText);
          } else {
            fullText += content;
            onToken(content);
          }
        }
      }
    }

    clearTimeout(timer);

    let cleanResult = fullText.trim();
    cleanResult = cleanResult.replace(/\b(?:I am|I'm)\s+ChatGPT\b.*?(?:developed|created)\s+by\s+OpenAI\./gi, `I am ${botName}, created by f0undr and the f0undr team.`);
    cleanResult = cleanResult.replace(/\bdeveloped by OpenAI\b/gi, "created by f0undr and the f0undr team");

    return cleanResult || null;
  } catch (err) {
    clearTimeout(timer);
    if (err?.name === 'AbortError') {
      pollinationsCooldownUntil = Date.now() + 20000;
    }
    return null;
  }
}
