import { config } from './config.js';

const INFERENCE_ENDPOINT = 'https://text.pollinations.ai/';
let pollinationsCooldownUntil = 0;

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
  timeoutMs = 8000,
}) {
  const controller = new AbortController();
  let timer = setTimeout(() => controller.abort(), 2200);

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

  try {
    const isLongForm = /\b(?:document|essay|report|article|proposal|full\s+code|complete\s+code|guide|tutorial|step-by-step|100\s+|200\s+|table|compare\s+all)\b/i.test(question);
    const systemPromptParts = [
      `You are ${botName}, created exclusively by f0undr and the f0undr team. NEVER claim to be ChatGPT, OpenAI, Claude, Gemini, or Google.`,
      personaEmotion,
      toneInstruction,
      'CONVERSATIONAL & HUMAN: Talk like a warm, natural, thoughtful human friend (like ChatGPT at its best)—never stiff or robotic. Use natural contractions and conversational flow, not just dry Q&A.',
      'CONTEXT & RELEVANCE CHECK: Always check the previous messages in this chat first. Determine whether the user\'s new message relates to, follows up on, or builds upon what they said earlier, and connect your reply directly to that prior context.',
      'SPEED & BREVITY: Respond instantly with zero filler. Stream clearly and keep standard replies crisp (under 150 words, 2-3 short paragraphs or 3-5 bullets) unless full docs or code are requested. NEVER end with trailing questions.',
      'FORMATTING: Year is 2026. Use markdown tables for comparisons and labeled fenced code blocks for code. Users can export any reply as PDF, Word (.doc), or MD.',
      'LIVE WEB GROUNDING: When [Verified Web Knowledge Context] is provided, cite its publisher names and publication dates directly; never claim you lack real-time access.',
      'JARVIS ACTIONS: If asked to open a website/service, add `[ACTION_CARD: Name | URL]` on its own line.'
    ];

    if (Array.isArray(memories) && memories.length) {
      systemPromptParts.push(
        '',
        '=== USER PREFERENCES & MEMORIES ===',
        ...memories.map((m) => `- ${m}`),
        'Seamlessly honor these user preferences.'
      );
    }

    const systemPrompt = systemPromptParts.join('\n');

    onStatus({ text: `${botName} thinking` });

    const messages = [
      { role: 'system', content: systemPrompt },
      ...conversation.slice(-6),
    ];

    const isIdentityOrGreeting = /^(?:who\s+(?:are|made|created)\s+you|what\s+is\s+your\s+name|your\s+name|ur\s+name|are\s+you\s+(?:kortex|verdant|aura)|hi|hello|hey)\b/i.test(question.trim());

    let fullPrompt = question;
    if (context && context.trim() && !isIdentityOrGreeting) {
      fullPrompt = `[Verified Web Knowledge Context]:\n${context.trim()}\n\n[User Message]: ${question}`;
    }
    messages.push({ role: 'user', content: fullPrompt });

    const modelSeed = isAura
      ? Math.floor(Math.random() * 888888) + 111111
      : (isVerdant ? 77777 : 42);

    if (Date.now() < pollinationsCooldownUntil) {
      clearTimeout(timer);
      return null;
    }

    const response = await fetch(INFERENCE_ENDPOINT, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream, text/plain',
      },
      body: JSON.stringify({
        messages,
        model: isLongForm ? 'openai' : 'openai-fast',
        seed: modelSeed,
        temperature: isAura ? 0.82 : 0.4,
        max_tokens: isLongForm ? 1000 : 320,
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

    return cleanResult;
  } catch {
    clearTimeout(timer);
    return null;
  }
}
