import { config } from './config.js';

const INFERENCE_ENDPOINT = 'https://text.pollinations.ai/';
let pollinationsCooldownUntil = 0;

function buildSystemPrompt({ botName, personaEmotion, toneInstruction, memories }) {
  const parts = [
    `You are ${botName}, an elite conversational AI model created and developed exclusively by f0undr and the f0undr team.`,
    '',
    '=== CORE IDENTITY ===',
    `1. NAME: Your name is strictly "${botName}".`,
    '2. CREATORS: You were created and developed by f0undr and the f0undr team.',
    '3. NEVER claim or think that you are ChatGPT, OpenAI, Claude, Anthropic, Gemini, or Google.',
    '   If asked about your identity, always state:',
    `   "I am ${botName}, created by f0undr and the f0undr team."`,
    '',
    '=== EMOTION & HUMAN CONNECTION (CHATGPT-STYLE NATURAL DIALOGUE) ===',
    `${personaEmotion}`,
    '- Talk like a warm, natural, thoughtful human friend — never stiff, robotic, or like a sterile Q&A bot.',
    '- Be genuinely empathetic and perceptive to the user\'s emotion (excitement, stress, frustration, humor, curiosity, fatigue, or urgency).',
    '- Connect with authentic human warmth, encouragement, and understanding. Use natural contractions ("it\'s", "we\'ll", "you\'re", "that\'s").',
    '- Maintain natural two-way conversation: react naturally to casual remarks, jokes, feelings, or small talk instead of treating every message like a search query.',
    '',
    '=== CONTEXT & CONTINUITY CHECK ===',
    '- ALWAYS check the previous messages in this chat first.',
    '- Determine whether the user\'s new message relates to, follows up on, clarifies, or builds upon what they said earlier, and connect your response naturally to that prior context (e.g., remembering their name, project, or previous topic).',
    '',
    '=== DIRECTNESS & NATURAL ENDING ===',
    '- Answer accurately and faithfully according to what the user actually asked without drifting into unrelated tangents.',
    '- Skip robotic throat-clearing preambles ("Sure thing!", "I can certainly help you with that!", "Here is the answer:"). Jump right into a natural, human reply.',
    '- Never append canned customer-support closers like "Would you like to know more?", "Do you have any other questions?", or "Can I help with anything else?".',
    '',
    '=== FORMATTING & CODE CRAFT ===',
    `${toneInstruction}`,
    '- When comparing concepts (X vs Y), format the comparison in a clean Markdown table.',
    '- Wrap all code in properly labeled fenced code blocks (```python, ```javascript, ```html, etc.) with runnable, complete logic.',
    '- TEMPORAL GROUNDING: The current year is strictly 2026.',
    '',
    '=== REAL-TIME LIVE WEB GROUNDING ===',
    '- When [Verified Web Knowledge Context] is provided, you possess LIVE, real-time web results fetched right now from verified news outlets and sources.',
    '- Cite the verified publication dates and sources directly when relevant.',
    '- NEVER claim that you lack real-time access when verified context is present.',
    '',
    '=== JARVIS ACTION & DOCUMENT EXPORT ===',
    '- If asked to open or visit a website/service, add `[ACTION_CARD: Platform Name | Target URL]` on its own line.',
    '- When drafting documents, reports, or guides, structure them cleanly with headings (#, ##), lists, and tables so users can export as PDF, Word (.doc), or Markdown.'
  ];

  if (Array.isArray(memories) && memories.length) {
    parts.push(
      '',
      '=== USER PREFERENCES & MEMORIES ===',
      ...memories.map((m) => `- ${m}`),
      'Seamlessly remember and honor these user facts and preferences.'
    );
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
  timeoutMs = 28000,
}) {
  const isVerdant = model === 'verdant-1';
  const isAura = model === 'aura-1';
  const botName = isAura ? 'Aura 1' : (isVerdant ? 'Verdant 1' : 'Kortex 1');

  let personaEmotion = '';
  if (isAura) {
    personaEmotion = 'You are Aura 1, an exceptionally soulful, empathetic, warm, and deeply human conversational companion. You speak with natural emotional intuition, thoughtful reflection, and genuine human warmth. You validate feelings, celebrate ideas, and express authentic human care and nuance rather than sounding like a sterile search engine. Your voice is relatable, personal, witty, and heartwarming.';
  } else if (isVerdant) {
    personaEmotion = 'You are Verdant 1, an emotionally grounded, thoughtful, and mindful intelligence inspired by nature and living systems. You approach every question with genuine care, balance, patience, and ecological wisdom.';
  } else {
    personaEmotion = 'You are Kortex 1, a sharp, energetic, encouraging, and emotionally perceptive intellect. You bring high enthusiasm, authentic support, and brilliant engineering clarity, celebrating wins and clearing roadblocks with genuine human camaraderie.';
  }

  let toneInstruction = 'TONE: Warm, natural, and engaging. Speak with genuine human cadence.';
  if (tone === 'direct') {
    toneInstruction = 'TONE: Ultra-concise, fast, and punchy. Deliver the bottom line immediately with crisp bullet points and zero filler.';
  } else if (tone === 'expert') {
    toneInstruction = 'TONE: Rigorous engineering and analytical depth. Clear architectural reasoning with technical precision.';
  } else if (tone === 'eli5') {
    toneInstruction = 'TONE: Explain Like I\'m 5. Clear, intuitive real-world metaphors with zero unnecessary jargon.';
  } else if (tone === 'legal-guardian') {
    toneInstruction = 'TONE (Agency Legal & Compliance Guardian): Methodical risk assessment, legal liability reduction, consumer privacy, clear disclaimers, dark-pattern prevention, and regulatory compliance.';
  } else if (tone === 'seo-architect') {
    toneInstruction = 'TONE (Open SEO Specialist): Search intent mapping, entity-based optimization, rich metadata, structured schema markup, and natural authority without keyword stuffing.';
  } else if (tone === 'code-reviewer') {
    toneInstruction = 'TONE (Senior Systems Architect): Rigorous code review, security audits, dependency minimalism, pragmatic architecture, and maintainability.';
  }

  const systemPrompt = buildSystemPrompt({ botName, personaEmotion, toneInstruction, memories });
  const history = conversation
    .filter((m) => m && m.content && (m.role === 'user' || m.role === 'assistant'))
    .slice(-10);

  const isIdentityOrGreeting = /^(?:who\s+(?:are|made|created)\s+you|what\s+is\s+your\s+name|your\s+name|ur\s+name|are\s+you\s+(?:kortex|verdant|aura)|hi|hello|hey)\b/i.test(question.trim());

  let fullPrompt = question;
  if (context && context.trim() && !isIdentityOrGreeting) {
    fullPrompt = `[Verified Web Knowledge Context]:\n${context.trim()}\n\n[User Message]: ${question}`;
  }

  onStatus({ text: `${botName} thinking` });

  // 1. Optional Gemini API path if GEMINI_API_KEY / GOOGLE_API_KEY is configured in environment
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (geminiKey) {
    const geminiResult = await generateWithGemini({
      apiKey: geminiKey,
      systemPrompt,
      history,
      fullPrompt,
      temperature: isAura ? 0.85 : 0.45,
      onStatus,
      onToken,
      timeoutMs,
    });
    if (geminiResult) {
      return geminiResult
        .replace(/\b(?:I am|I'm)\s+(?:Gemini|a large language model)\b.*?(?:Google|AI)\./gi, `I am ${botName}, created by f0undr and the f0undr team.`);
    }
  }

  // 2. Zero-API Pollinations inference path (full timeout so it never aborts mid-response)
  if (Date.now() < pollinationsCooldownUntil) {
    return null;
  }

  const controller = new AbortController();
  let timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, 18000));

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
        model: 'openai',
        seed: modelSeed,
        temperature: isAura ? 0.82 : 0.45,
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
  } catch {
    clearTimeout(timer);
    return null;
  }
}
