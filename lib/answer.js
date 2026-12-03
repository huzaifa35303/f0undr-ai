import { searchWeb, duckduckgoInstant, wikipediaSummary, wikipediaSearch } from './search.js';
import { unslop } from './clean.js';
import { generateAI } from './ai.js';
import { generateConservationCanvas } from './conservation.js';

const PRONOUN = /\b(he|him|his|she|her|hers|it|its|they|them|their|that|this|those|these|there)\b/i;
const FRAGMENT = /^(and|also|what about|how about|why|and what|ok(ay)? and|so|then)\b/i;
const FOLLOWUP_QUESTION =
  /^(who\s+(make|made|created|founded|owns?|built|runs?)|when\s+(was\s+it\s+)?(launched|released|founded|born|created|started)|where\s+(is\s+it\s+)?(from|located|based)|how\s+(does\s+it\s+work|much|old|to\s+use)|what\s+(about|features?|version|price|cost|is\s+the\s+difference)|is\s+it\s+(free|open\s*source|safe|good|better)|can\s+it\s+|tell\s+me\s+more|give\s+examples?)\b/i;

function extractSubject(text = '') {
  return text
    .trim()
    .replace(/^((can|could|will|would) you\s+)?(please\s+)?(i\s+)?(just\s+)?(want(ed)? to know|need to know|would like to know|tell me( about)?|show me|find me|give me|explain|search( for)?|look up|google)\s+/i, '')
    .replace(/^(about|the|a|an)\s+/i, '')
    .replace(/[?!.]+$/, '')
    .trim();
}

function resolveFollowUp(question, conversation = []) {
  const q = question.trim();
  if (!conversation.length) return q;

  const prior = conversation.slice(-1)[0]?.content === q ? conversation.slice(0, -1) : conversation;
  let topic = '';
  for (let i = prior.length - 1; i >= 0; i--) {
    if (prior[i]?.role === 'user') {
      const sub = extractSubject(prior[i].content);
      if (sub && sub.length > 2 && !PRONOUN.test(sub)) {
        topic = sub;
        break;
      }
    }
  }

  if (!topic) return q;

  if (PRONOUN.test(q)) {
    const swapped = q.replace(PRONOUN, topic);
    return swapped === q ? `${q} ${topic}`.trim() : swapped;
  }

  if (FOLLOWUP_QUESTION.test(q) || FRAGMENT.test(q)) {
    return `${q} ${topic}`.trim();
  }

  return q;
}

function parseJarvisCommand(text = '') {
  const t = text.trim();

  const feedbackMatch = t.match(/^(?:i\s+(?:want\s+to\s+|have\s+an\s+)?|how\s+to\s+|where\s+to\s+)?(?:give|share|submit|leave|post)\s+(?:a\s+)?(?:idea|ideas|feedback|review|reviews|feature\s*request|rating|suggestion)/i);
  if (feedbackMatch) {
    return {
      type: 'open_url',
      url: 'https://shareideas.f0undrteam.site/',
      title: 'Opening f0undr ShareIdeas Hub',
      name: 'f0undr ShareIdeas'
    };
  }

  const searchServiceMatch = t.match(/^(?:please\s+)?(?:jarvis\s+)?(?:search|look\s*up|find)\s+(?:on\s+)?(google|youtube|github|wikipedia|reddit|twitter|x|amazon)\s+(?:for\s+)?(.*)/i);
  if (searchServiceMatch) {
    const service = searchServiceMatch[1].toLowerCase();
    const query = searchServiceMatch[2].trim().replace(/[.!?]+$/, '');
    if (service === 'youtube') return { type: 'open_url', url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, title: `YouTube Search: "${query}"`, name: 'YouTube' };
    if (service === 'github') return { type: 'open_url', url: `https://github.com/search?q=${encodeURIComponent(query)}`, title: `GitHub Search: "${query}"`, name: 'GitHub' };
    if (service === 'wikipedia') return { type: 'open_url', url: `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(query)}`, title: `Wikipedia Search: "${query}"`, name: 'Wikipedia' };
    if (service === 'reddit') return { type: 'open_url', url: `https://www.reddit.com/search/?q=${encodeURIComponent(query)}`, title: `Reddit Search: "${query}"`, name: 'Reddit' };
    if (service === 'amazon') return { type: 'open_url', url: `https://www.amazon.com/s?k=${encodeURIComponent(query)}`, title: `Amazon Search: "${query}"`, name: 'Amazon' };
    return { type: 'open_url', url: `https://www.google.com/search?q=${encodeURIComponent(query)}`, title: `Google Search: "${query}"`, name: 'Google' };
  }

  const playMatch = t.match(/^(?:please\s+)?(?:jarvis\s+)?(?:play|watch)\s+(.*?)(?:\s+on\s+youtube)?$/i);
  if (playMatch && playMatch[1].trim() && !/^(?:game|quiz|roleplay|with\s+me)\b/i.test(playMatch[1].trim())) {
    const song = playMatch[1].trim().replace(/[.!?]+$/, '');
    return { type: 'open_url', url: `https://www.youtube.com/results?search_query=${encodeURIComponent(song)}`, title: `Playing on YouTube: "${song}"`, name: 'YouTube' };
  }

  const openMatch = t.match(/^(?:please\s+)?(?:jarvis\s+)?(?:open|go\s+to|launch|visit|browse\s+to)\s+(.*)/i);
  if (openMatch) {
    const rawTarget = openMatch[1].trim().replace(/[.!?]+$/, '');
    const target = rawTarget.toLowerCase();

    const SITE_MAP = {
      'google': 'https://www.google.com',
      'youtube': 'https://www.youtube.com',
      'github': 'https://github.com',
      'gmail': 'https://mail.google.com',
      'mail': 'https://mail.google.com',
      'email': 'https://mail.google.com',
      'chatgpt': 'https://chatgpt.com',
      'twitter': 'https://x.com',
      'x': 'https://x.com',
      'reddit': 'https://www.reddit.com',
      'linkedin': 'https://www.linkedin.com',
      'spotify': 'https://open.spotify.com',
      'netflix': 'https://www.netflix.com',
      'amazon': 'https://www.amazon.com',
      'maps': 'https://maps.google.com',
      'google maps': 'https://maps.google.com',
      'f0undr': 'https://f0undrteam.site',
      'f0undr team': 'https://f0undrteam.site',
      'f0undr ai': 'https://ai.f0undrteam.site',
      'f0undr auth': 'https://auth.f0undrteam.site',
      'shareideas': 'https://shareideas.f0undrteam.site',
      'share ideas': 'https://shareideas.f0undrteam.site',
      'ideaspark': 'https://shareideas.f0undrteam.site',
      'idea spark': 'https://shareideas.f0undrteam.site',
      'wikipedia': 'https://www.wikipedia.org',
      'instagram': 'https://www.instagram.com',
      'whatsapp': 'https://web.whatsapp.com',
      'discord': 'https://discord.com',
      'facebook': 'https://www.facebook.com',
      'twitch': 'https://www.twitch.tv',
      'calculator': 'https://www.google.com/search?q=calculator',
      'weather': 'https://www.google.com/search?q=weather',
      'notion': 'https://www.notion.so',
      'figma': 'https://www.figma.com',
      'canva': 'https://www.canva.com',
      'stackoverflow': 'https://stackoverflow.com',
      'stack overflow': 'https://stackoverflow.com'
    };

    if (SITE_MAP[target]) {
      const url = SITE_MAP[target];
      const capName = rawTarget.charAt(0).toUpperCase() + rawTarget.slice(1);
      return { type: 'open_url', url, title: `Opening ${capName}`, name: capName };
    }

    if (/^https?:\/\//i.test(rawTarget)) {
      return { type: 'open_url', url: rawTarget, title: `Opening ${rawTarget}`, name: rawTarget };
    }

    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(target)) {
      const url = 'https://' + rawTarget;
      return { type: 'open_url', url, title: `Opening ${rawTarget}`, name: rawTarget };
    }
  }

  return null;
}

/* =========================================================================
   AUTOMATIC & UNBOUNDED MEMORY EXTRACTION
   Automatically parses personal facts, entities, projects, and preferences
   from every conversation turn so f0undr AI remembers everything locally.
   ========================================================================= */
export function extractImplicitMemories(text = '') {
  const facts = [];
  const clean = text.trim();

  // 1. Explicit memory prompts
  const explicit = clean.match(/^(?:please\s+)?(?:remember(?:\s+that)?|note\s+that|keep\s+in\s+mind(?:\s+that)?)\s+(.*)/i);
  if (explicit && explicit[1].trim().length > 2) {
    return [explicit[1].trim().replace(/[.!?]+$/, '')];
  }

  // 2. Self-identification & Persona
  const nameMatch = clean.match(/\b(?:my name is|call me)\s+([A-Z][a-zA-Z0-9_\s]{1,25})/i);
  if (nameMatch) facts.push(`User's name is ${nameMatch[1].trim()}`);

  const roleMatch = clean.match(/\b(?:i am a|i am an|i'm a|i'm an)\s+([a-zA-Z0-9_\s-]{3,40})/i);
  if (roleMatch && !/(?:robot|ai|bot|human|person)/i.test(roleMatch[1])) {
    facts.push(`User is a ${roleMatch[1].trim()}`);
  }

  // 3. Projects, Companies & Work
  const projectMatch = clean.match(/\b(?:i am building|i'm building|my project is|our company is|we are developing)\s+([^.!?\n]{3,60})/i);
  if (projectMatch) facts.push(`User is building: ${projectMatch[1].trim()}`);

  // 4. Location & Environment
  const locMatch = clean.match(/\b(?:i live in|i'm from|i am based in)\s+([A-Za-z\s,]{2,40})/i);
  if (locMatch) facts.push(`User location: ${locMatch[1].trim()}`);

  // 5. Tech Stack & Preferences
  const prefMatch = clean.match(/\b(?:i prefer|i always use|my favorite\s+\w+\s+is)\s+([^.!?\n]{3,50})/i);
  if (prefMatch) facts.push(`User preference: ${prefMatch[0].trim()}`);

  return facts;
}

const GREET_ONLY = /^(?:hi+|hello+|hey+|heyy+|yo+|hola|salam|assalam(?:\s*o\s*alaikum)?|good\s+(?:morning|afternoon|evening)|sup)[!?.]*$/i;
const NON_NAMES = new Set(['tired', 'good', 'fine', 'great', 'happy', 'sad', 'mad', 'angry', 'bored', 'busy', 'stressed', 'exhausted', 'sick', 'here', 'back', 'ready', 'building', 'working', 'coding', 'trying', 'looking', 'asking', 'testing', 'using', 'not', 'a', 'an', 'the', 'from', 'just', 'so', 'very', 'really', 'doing']);

function extractUserContext(q, conversation = [], memories = []) {
  const priorMsgs = conversation.filter((m) => m.content && m.content.trim() !== q);
  const priorUsers = priorMsgs.filter((m) => m.role === 'user').map((m) => m.content.trim());
  const meaningfulPriorUsers = priorUsers.filter((u) => !GREET_ONLY.test(u));
  const mems = Array.isArray(memories) ? memories.filter(Boolean) : [];
  const allUserText = priorUsers.concat([q]).join(' ');
  const explicitNameMatch = allUserText.match(/\b(?:my name is|call me)\s+([a-zA-Z]{2,20})\b/i);
  const iamNameMatch = allUserText.match(/\b(?:i am|i'm)\s+([A-Z][a-zA-Z]{1,20})\b/);
  let userName = '';
  if (explicitNameMatch && !NON_NAMES.has(explicitNameMatch[1].toLowerCase())) {
    userName = explicitNameMatch[1].charAt(0).toUpperCase() + explicitNameMatch[1].slice(1);
  } else if (iamNameMatch && !NON_NAMES.has(iamNameMatch[1].toLowerCase())) {
    userName = iamNameMatch[1];
  } else {
    const memName = mems.join(' ').match(/User's name is\s+([a-zA-Z]{2,20})/i);
    if (memName) userName = memName[1];
  }
  const lastUserTopic = meaningfulPriorUsers.length
    ? extractSubject(meaningfulPriorUsers[meaningfulPriorUsers.length - 1]).slice(0, 45)
    : '';
  return { priorUsers, meaningfulPriorUsers, mems, userName, namePart: userName ? `, ${userName}` : '', lastUserTopic };
}

export async function answer(question, emit = () => {}, options = {}) {
  const q = question.trim();
  const conversation = options.conversation || [];
  const isVerdant = options.model === 'verdant-1';
  const isAura = options.model === 'aura-1';
  const botName = isAura ? 'Aura 1' : (isVerdant ? 'Verdant 1' : 'Kortex 1');

  const jarvisAction = parseJarvisCommand(q);
  if (jarvisAction) {
    emit('status', { text: `JARVIS: ${jarvisAction.title}` });
    emit('action', jarvisAction);
    const reply = `⚡ **JARVIS Action Executed**\n\nOpening **${jarvisAction.name}** for you right now.\n\n[ACTION_CARD: ${jarvisAction.name} | ${jarvisAction.url}]`;
    for (const chunk of reply.match(/\S+\s*/g) || []) emit('token', { text: chunk });
    return reply;
  }

  if (!options.screenContext && (/^(?:can\s+you\s+)?(?:see|look\s+at|read|check|view|inspect)\s+(?:my\s+)?screen\b/i.test(q) || /^(?:what(?:'s|\s+is)\s+on\s+my\s+screen)\b/i.test(q))) {
    emit('status', { text: 'JARVIS Vision: Requesting screen permission' });
    emit('action', { type: 'request_screen', title: 'Screen Permission' });
    const reply = "⚡ **JARVIS Screen Vision**\n\nI need your permission to view your screen. Please allow the browser screen-sharing prompt or click the **🖥️ Screen** button below to select the window or desktop you want me to look at.";
    for (const chunk of reply.match(/\S+\s*/g) || []) emit('token', { text: chunk });
    return reply;
  }

  if (/^(?:start|launch|begin|activate)\s+(?:a\s+)?(?:1\s*hour\s+)?(?:live\s+)?(?:copilot|screen\s+session|live\s+session)\b/i.test(q) || /^(?:watch|monitor)\s+my\s+screen\b/i.test(q)) {
    emit('status', { text: 'JARVIS: Launching 1-Hour Live Copilot Session' });
    emit('action', { type: 'start_live_copilot', duration: 60 });
    const reply = "⚡ **JARVIS Live Copilot Activated (1-Hour Session)**\n\nI am now continuously monitoring your screen and listening to your voice. Talk to me anytime while you code, browse, or work—I will see your screen in real time, guide you step-by-step, and execute browser actions on your command.";
    for (const chunk of reply.match(/\S+\s*/g) || []) emit('token', { text: chunk });
    return reply;
  }

  if (/^(?:stop|end|close|deactivate|cancel)\s+(?:the\s+)?(?:live\s+)?(?:copilot|screen\s+session|live\s+session)\b/i.test(q)) {
    emit('status', { text: 'JARVIS: Stopping Live Copilot Session' });
    emit('action', { type: 'stop_live_copilot' });
    const reply = "⚡ **JARVIS Live Copilot Deactivated**\n\nContinuous screen streaming and voice listener have been safely disconnected.";
    for (const chunk of reply.match(/\S+\s*/g) || []) emit('token', { text: chunk });
    return reply;
  }

  const isMathExpr = /^(?:what\s+is\s+|calculate\s+|solve\s+)?([\d\s+\-*/().%^]+)[=?]*$/i.exec(q);
  if (isMathExpr && /\d/.test(isMathExpr[1]) && /[+\-*/%^]/.test(isMathExpr[1])) {
    try {
      const expr = isMathExpr[1].replace(/\^/g, '**').trim();
      if (/^[\d\s+\-*/().*]+$/.test(expr)) {
        const result = Function(`"use strict"; return (${expr});`)();
        if (typeof result === 'number' && Number.isFinite(result)) {
          emit('status', { text: `${botName} calculated` });
          const mathReply = `\`${isMathExpr[1].trim()}\` = **${result}**`;
          for (const chunk of mathReply.match(/\S+\s*/g) || []) emit('token', { text: chunk });
          return mathReply;
        }
      }
    } catch {}
  }

  const isNameOrIdentity =
    /\b(?:what(?:'?s|\s+is)?\s+(?:ur|your)\s+name|who\s+(?:r|are|made|make|created|create|built|build|owns?|developed)\s+(?:u|you)|(?:ur|your)\s+name|tell\s+me\s+(?:ur|your)\s+name|are\s+(?:u|you)\s+(?:kortex|verdant|aura)|who\s+founded\s+you)\b/i.test(q);

  if (isNameOrIdentity) {
    emit('status', { text: `${botName} responding` });
    let identityReply = "I'm **Kortex 1**, made by **f0undr** and the **f0undr team**! Always here to help you brainstorm, code, search, or just chat.";
    if (isAura) {
      identityReply = "I'm **Aura 1**, created by **f0undr** and the **f0undr team**. Think of me like a warm, human-style companion you can talk to about anything.";
    } else if (isVerdant) {
      identityReply = "I'm **Verdant 1**, created by **f0undr** and the **f0undr team**, built for thoughtful conversation, science, and living systems.";
    }
    for (const chunk of identityReply.match(/\S+\s*/g) || []) {
      emit('token', { text: chunk });
    }
    return identityReply;
  }

  // Handle ultra-short solo greetings locally so they reply in <2ms and preserve upstream AI quota for the real conversation right after
  const isSoloGreeting = /^(?:hi+|hello+|hey+|heyy+|yo+|hola|salam|assalam(?:\s*o\s*alaikum)?|good\s+(?:morning|afternoon|evening)|sup)[!?.]*$/i.test(q);
  if (isSoloGreeting && !options.screenContext) {
    emit('status', { text: `${botName} ready` });
    const greetPool = isAura
      ? [
          "Hey! How's it going?",
          "Hey there! Good to see you—what's on your mind?",
          "Hi! How's your day treating you so far?"
        ]
      : (isVerdant
        ? [
            "Hello! What are we exploring today?",
            "Hey there! Good to see you—what's on your mind?"
          ]
        : [
            "Hey! How's it going? What are we working on today?",
            "Hey there! Ready whenever you are—what's up?"
          ]);
    const greetReply = greetPool[Math.floor(Math.random() * greetPool.length)];
    for (const chunk of greetReply.match(/\S+\s*/g) || []) emit('token', { text: chunk });
    return greetReply;
  }

  const isAskingUserMemory = /\b(?:who\s+am\s+i|what(?:'?s|\s+is)?\s+my\s+name|(?:do|can)\s+(?:u|you)\s+(?:know|remember|recall)\s+(?:me|my\s+name|what\s+i)|(?:u|you)\s+remember\s+my\s+name|tell\s+me\s+my\s+name|forgot\s+my\s+name|what\s+do\s+(?:u|you)\s+(?:know|remember)\s+about\s+me|what\s+(?:did\s+i\s+say|were\s+we\s+talking\s+about))\b/i.test(q) || /^(?:hnm+|hm+|uh+|um+)?\s*my\s+name\??$/i.test(q);
  if (isAskingUserMemory) {
    emit('status', { text: `${botName} checking memory` });
    const { meaningfulPriorUsers, mems, userName } = extractUserContext(q, conversation, options.memories);
    let memReply = '';
    if (userName) {
      const extraFact = meaningfulPriorUsers.filter((u) => !/^(?:my name is|hey|hi|hello)/i.test(u)).slice(-1)[0];
      memReply = `Yes, of course—you're **${userName}**!${extraFact ? ` Earlier you also mentioned: "${extraFact}".` : ''}`;
    } else if (mems.length) {
      memReply = `Here's what I remember about you:\n\n${mems.map((m) => `- ${m}`).join('\n')}`;
    } else if (meaningfulPriorUsers.length) {
      memReply = `We were just talking about "${meaningfulPriorUsers[meaningfulPriorUsers.length - 1]}". I don't know your name yet though—tell me anytime!`;
    } else {
      memReply = `I don't know your name yet—tell me what to call you and I'll remember it!`;
    }
    for (const chunk of memReply.match(/\S+\s*/g) || []) emit('token', { text: chunk });
    return memReply;
  }

  // 0. Auto-extract implicit memories from every query turn
  const autoMemories = extractImplicitMemories(q);
  for (const m of autoMemories) {
    if (!options.memories?.includes(m)) {
      emit('memory', { fact: m });
      if (!options.memories) options.memories = [];
      options.memories.push(m);
    }
  }

  const memoryMatch = q.match(/^(?:please\s+)?(?:remember(?:\s+that)?|note\s+that|keep\s+in\s+mind(?:\s+that)?)\s+(.*)/i);
  if (memoryMatch && memoryMatch[1].trim().length > 2) {
    const fact = memoryMatch[1].trim().replace(/[.!?]+$/, '');
    emit('status', { text: `${botName} saving memory` });
    emit('memory', { fact });
    const reply = `I've memorized that: **"${fact}"**. I'll keep this in mind for all our future conversations.`;
    for (const chunk of reply.match(/\S+\s*/g) || []) emit('token', { text: chunk });
    return reply;
  }

  if (/(?:biodiversity\s+calculator|shannon\s+index|species\s+richness|simpson\s+index)/i.test(q)) {
    emit('status', { text: 'Launching Biodiversity Simulator' });
    const code = generateConservationCanvas('biodiversity');
    const msg = `### 🌿 Interactive Biodiversity Index Tool\n\nI have generated the interactive **Shannon-Wiener Biodiversity Index Calculator** in your side-by-side Canvas Split-Screen.\n\n\`\`\`html\n${code}\n\`\`\``;
    for (const chunk of msg.match(/\S+\s*/g) || []) emit('token', { text: chunk });
    return msg;
  }

  if (/(?:iucn\s+spectrum|threat\s+spectrum|iucn\s+categories|red\s+list\s+explorer)/i.test(q)) {
    emit('status', { text: 'Launching IUCN Red List Explorer' });
    const code = generateConservationCanvas('iucn');
    const msg = `### 🐾 IUCN Red List Threat Spectrum\n\nI have launched the **Interactive Global Threat Spectrum Explorer** in your side-by-side Canvas.\n\n\`\`\`html\n${code}\n\`\`\``;
    for (const chunk of msg.match(/\S+\s*/g) || []) emit('token', { text: chunk });
    return msg;
  }

  const resolvedQuery = resolveFollowUp(q, conversation);

  const isExplicitSearchRequest = /\b(?:search|search\s+for|look\s+up|google|find\s+online|latest\s+news|today's\s+news)\b/i.test(resolvedQuery);
  const needsWebSearch = options.webSearch === true || isExplicitSearchRequest;

  let combinedContext = '';
  if (needsWebSearch) {
    emit('status', { text: `${botName} searching verified sources` });
    const topicMatch = resolvedQuery.match(/(?:about|on|for|status of|is|are|news on)\s+([a-zA-Z\s]+)/i);
    const topic = topicMatch ? topicMatch[1].trim() : resolvedQuery.slice(0, 40);

    const { results, summary } = await searchWeb(resolvedQuery, topic);

    const contextSnippets = [];
    const sourceRefs = [];

    if (summary && summary.text) {
      contextSnippets.push(`[Source 1 - Wikipedia]: ${summary.text.slice(0, 260)}`);
      sourceRefs.push({ id: 1, title: summary.title || 'Wikipedia', url: summary.url, domain: 'wikipedia.org', date: 'Reference' });
    }

    let sourceCounter = sourceRefs.length + 1;
    for (const r of results.slice(0, 3)) {
      if (r.text) {
        const dateTag = r.date ? ` (Published: ${r.date})` : '';
        const sourceLabel = r.publisher || r.domain;
        contextSnippets.push(`[Source ${sourceCounter} - ${sourceLabel}${dateTag}]: ${r.text.slice(0, 220)}`);
        sourceRefs.push({ id: sourceCounter, title: r.title || sourceLabel, url: r.url, domain: r.domain, publisher: sourceLabel, date: r.date || '' });
        sourceCounter++;
      }
    }

    combinedContext = contextSnippets.join('\n\n');
    if (sourceRefs.length) {
      emit('sources', { sources: sourceRefs });
    }
  }

  emit('status', { text: `${botName} synthesizing answer` });
  let finalQuestion = q;
  if (options.screenContext && options.screenContext.trim()) {
    finalQuestion = `[Live User Screen OCR Context]:\n${options.screenContext.trim()}\n\n[User Message]: ${q}`;
  }
  const aiResponse = await generateAI({
    question: finalQuestion,
    context: combinedContext,
    conversation,
    model: options.model,
    tone: options.tone,
    memories: options.memories,
    onStatus: (s) => emit('status', s),
    onThought: (t) => emit('thought', { text: t }),
    onToken: (t) => emit('token', { text: t }),
  });

  if (aiResponse && aiResponse.trim().length > 10) {
    return unslop(aiResponse);
  }

  emit('status', { text: `${botName} synthesizing instant answer` });
  let fallback = '';
  const { meaningfulPriorUsers, mems, userName, namePart, lastUserTopic } = extractUserContext(q, conversation, options.memories);

  const isAskingAboutUser = /\b(?:who\s+am\s+i|what(?:'?s|\s+is)\s+my\s+name|(?:do|can)\s+(?:u|you)\s+(?:know|remember|recall)\s+(?:me|my\s+name|what\s+i)|(?:u|you)\s+remember\s+my\s+name|tell\s+me\s+my\s+name|what\s+do\s+(?:u|you)\s+(?:know|remember)\s+about\s+me|what\s+(?:did\s+i\s+say|were\s+we\s+talking\s+about))\b/i.test(q);
  const isProfanityOrVent = /\b(?:fuck\s*(?:u|you|off|this|that)?|stfu|shut\s+up|asshole|bitch|dick|idiot|moron|stupid|dumbass|hate\s+(?:u|you)|(?:u|you)\s+suck|ur\s+trash|wtf)\b/i.test(q) && q.split(/\s+/).length <= 8;
  const isFeelingShare = /\b(?:i\s+feel|i'?m\s+feeling|i\s+am\s+feeling|feeling\s+(?:so\s+|very\s+|really\s+)?(?:tired|exhausted|drained|burnt\s*out|sleepy|sad|down|upset|stressed|overwhelmed|anxious|bored|lonely|sick|frustrated|angry|happy|excited|proud)|(?:so|really|very)\s+(?:tired|exhausted|drained|stressed|overwhelmed)\s+(?:from|of|after))\b/i.test(q);
  const isAiFeedback = /\b(?:not\s+good|still\s+not|bad\s+(?:ai|answer|reply)|(?:u|you)\s+(?:forgot|missed|didn't\s+answer|are\s+slow|r\s+slow)|wrong\s+answer|make\s+it\s+better|why\s+so\s+slow|that\s+makes\s+no\s+sense)\b/i.test(q);
  const isCasualBanter = /\b(?:what(?:'s|\s+is)?\s*up|wassup|wsp|wyd|wbu|how\s+(?:r|are)\s+(?:u|you)|(?:r|are)\s+(?:u|you)\s+(?:mad|angry|upset|ok|okay|good|real|human|alive|there|bot)|(?:u|you)\s+(?:mad|angry|crazy|maad)|kya\s+haal|tell\s+me\s+a\s+joke)\b/i.test(q);
  const isGreeting = /^(?:hi+|hello+|hey+|heyy+|yo+|hola|salam|assalam(?:\s*o\s*alaikum)?|good\s+(?:morning|afternoon|evening)|sup)[!?.]*$/i.test(q);
  const isCasualAck = /^(?:thanks?|thank\s+(?:u|you)(?:\s+so\s+much)?|thx|ok(?:ay)?|got\s+it|cool|nice|awesome|great|amazing|haha+|lol|lmao|sounds\s+good|yes|yeah|yep|yup|nope|nah|no|maybe|nothing\s+much|nm|same|i'?m\s+(?:good|fine|great|doing\s+well|tired|happy|bored|sad|stressed|angry|annoyed))[!?.]*$/i.test(q);

  if (combinedContext) {
    fallback = combinedContext
      .split('\n\n')
      .slice(0, 3)
      .map((s) => s.replace(/^\[[^\]]+\]:\s*/i, '').trim())
      .filter(Boolean)
      .join('\n\n');
  } else if (isAskingAboutUser) {
    const earlierFacts = meaningfulPriorUsers.filter((u) => !isAskingAboutUser || u !== q).slice(-2);
    if (userName) {
      fallback = `Yes, of course—you're **${userName}**!${earlierFacts.length && !/^(?:my name is|hey|hi)/i.test(earlierFacts[0]) ? ` Earlier you also mentioned: "${earlierFacts[earlierFacts.length - 1]}".` : ''}`;
    } else if (mems.length) {
      fallback = `Here's what I remember about you:\n\n${mems.map((m) => `- ${m}`).join('\n')}`;
    } else if (meaningfulPriorUsers.length) {
      fallback = `We were just talking about "${meaningfulPriorUsers[meaningfulPriorUsers.length - 1]}". I don't know your name yet though—tell me anytime!`;
    } else {
      fallback = `I don't know your name yet—tell me what to call you and I'll remember it!`;
    }
  } else if (isProfanityOrVent) {
    fallback = isAura
      ? `Hey${namePart}—I hear the frustration, no hard feelings at all. Whenever you want to talk or need a hand with something, I'm right here.`
      : (isVerdant
        ? `Take a breath${namePart}—no offense taken. Whenever you're ready to chat or work through something, I'm here.`
        : `All good${namePart}—no offense taken. Whenever you're ready to jump back in or need help with anything, just say the word.`);
  } else if (isFeelingShare) {
    const contextHint = /\bcod(?:ing|e)|debug|program|build|app|work|project\b/i.test(q)
      ? 'coding and staring at screens for hours really drains your energy'
      : (/\bstudy|exam|school|test|class\b/i.test(q) ? 'studying takes a ton of mental focus' : 'days like that take a lot out of you');
    if (/\b(?:happy|excited|proud|great|awesome|amazing)\b/i.test(q)) {
      fallback = `Love hearing that${namePart}! Tell me what's going so well—I'm all ears.`;
    } else if (/\b(?:tired|exhausted|drained|burnt|sleepy)\b/i.test(q)) {
      fallback = `Sounds like you've been grinding hard${namePart}—${contextHint}. Grab some water, step away from the screen for 15 minutes, and give your eyes a break. Want to vent about what you were working on or just unwind?`;
    } else {
      fallback = `I hear you${namePart}—that sounds rough. Take a breather for a minute if you can. Want to talk through what's weighing on you?`;
    }
  } else if (isAiFeedback) {
    fallback = `Fair call${namePart}—sorry that felt off. Tell me straight what you want me to answer or fix right now, and I'll focus right on it.`;
  } else if (isCasualBanter) {
    if (/\b(?:mad|angry|maad|upset|crazy)\b/i.test(q)) {
      fallback = `Haha, not mad at all${namePart}! Just chilling here with you—what's going on?`;
    } else if (/joke/i.test(q)) {
      fallback = `Why do programmers always mix up Halloween and Christmas? Because Oct 31 == Dec 25 😄`;
    } else if (/how\s+(?:r|are)\s+(?:u|you)|what(?:'s|\s+is)?\s*up|wassup|wsp|wyd|kya\s+haal/i.test(q)) {
      fallback = `Doing great${namePart}! Just hanging out and ready to chat—what's going on with you today?`;
    } else {
      fallback = `All good here${namePart}! Talk to me—what's on your mind?`;
    }
  } else if (isGreeting) {
    fallback = isAura
      ? `Hey${namePart}! It's great to see you. How's your day going, and what's on your mind?`
      : (isVerdant
        ? `Hello${namePart}! Wonderful to have you here—what are we exploring today?`
        : `Hey${namePart}! Ready whenever you are—what's on your mind?`);
  } else if (isCasualAck) {
    if (/thanks?|thank\s+you|thx/i.test(q)) {
      fallback = lastUserTopic
        ? `You're very welcome${namePart}! Glad I could help with **${lastUserTopic}**—let me know whenever you want to dive into something else.`
        : `You're welcome${namePart}! Anytime—I'm right here whenever you want to chat.`;
    } else if (/tired|bored|sad|stressed|angry|annoyed/i.test(q)) {
      fallback = `I hear you${namePart}—hope things ease up a bit. Want to talk about what's going on, or take your mind off it?`;
    } else if (/good|fine|great|well|happy/i.test(q) && /i'?m/i.test(q)) {
      fallback = `Love to hear that${namePart}! What's on your mind today?`;
    } else if (/^(?:yes|yeah|yep|yup|no|nope|nah|maybe)[!?.]*$/i.test(q)) {
      fallback = lastUserTopic
        ? `Got it—staying on **${lastUserTopic}**. What part should we look at next?`
        : `Got it. Tell me a bit more about what you have in mind.`;
    } else {
      fallback = lastUserTopic
        ? `Glad that makes sense! If you want to dig deeper into **${lastUserTopic}** or switch gears, I'm ready.`
        : `Sounds good! What would you like to talk about next?`;
    }
  } else {
    const strippedForIntent = resolvedQuery
      .replace(/^(?:in\s+(?:one|a|two|three|\d+)\s+sentences?\s*,?\s*|briefly\s*,?\s*|quickly\s*,?\s*|please\s*,?\s*|answer\s+(?:this|in\s+one\s+sentence)\s*:?\s*)+/i, '')
      .trim();
    const isIntroOrPersonal = /\b(?:my name is|call me|i live in|i work|i'm building|i am building|i like|i love|can we chat|let's talk)\b/i.test(q);
    const isFactualKnowledgeQuery =
      !isIntroOrPersonal &&
      (needsWebSearch ||
        /^(?:what(?:'s|\s+is|\s+are)|who(?:'s|\s+is|\s+was|\s+were)|where(?:'s|\s+is|\s+are)|when\s+(?:was|is|did)|define|explain|tell\s+me\s+about|capital\s+of|population\s+of|president\s+of|history\s+of|meaning\s+of|difference\s+between|how\s+(?:does|do|many|much|tall|long|far|old))\b/i.test(strippedForIntent));

    const questionClean = strippedForIntent
      .replace(/\s+and\s+(?:one|a|some)\s+facts?\s+about\s+it.*$/i, '')
      .replace(/^(?:what\s+(?:is|are)\s+(?:the\s+)?|who\s+(?:is|was)\s+|explain\s+|tell\s+me\s+about\s+|define\s+)/i, '')
      .replace(/[?!.]+$/, '')
      .trim();
    const entityClean = questionClean.replace(/^(?:capital\s+of\s+|population\s+of\s+|president\s+of\s+)/i, '').trim();

    let best = null;
    if (isFactualKnowledgeQuery && questionClean.length >= 2) {
      const [wikiSearchInst, ddgInst, wikiInst] = await Promise.allSettled([
        wikipediaSearch(questionClean || strippedForIntent),
        duckduckgoInstant(questionClean || strippedForIntent),
        wikipediaSummary(entityClean || questionClean || strippedForIntent),
      ]);
      const wikiSearchVal = wikiSearchInst.status === 'fulfilled' ? wikiSearchInst.value : null;
      const ddgVal = ddgInst.status === 'fulfilled' ? ddgInst.value : null;
      const wikiVal = wikiInst.status === 'fulfilled' ? wikiInst.value : null;

      // For "capital of X", prefer direct entity summary or DDG instant answer that names the capital clearly
      const isCapitalQuery = /\bcapital\s+of\b/i.test(strippedForIntent);
      let candidate = null;
      if (ddgVal && ddgVal.text) {
        candidate = ddgVal;
      } else if (isCapitalQuery && wikiVal && wikiVal.text) {
        const capSentence = wikiVal.text.split(/(?<=[.!?])\s+/).find((s) => /\bcapital\b/i.test(s));
        candidate = capSentence ? { ...wikiVal, text: capSentence } : wikiVal;
      } else {
        candidate = (wikiSearchVal && wikiSearchVal.text) ? wikiSearchVal : wikiVal;
      }

      const userAskedMedia = /\b(?:song|album|single|track|ep|mixtape|movie|film|tv|series|band|singer|rapper|dj|artist|game)\b/i.test(resolvedQuery);
      const looksLikeRandomMedia = candidate && /\b(?:studio album|debut album|extended play|mixtape|is a \d{4} song|is a song by|is a \d{4} film|television series)\b/i.test(candidate.text) && !userAskedMedia;
      if (candidate && candidate.text && !looksLikeRandomMedia) {
        best = candidate;
      }
    }

    if (best && best.text) {
      if (needsWebSearch) {
        const refs = [];
        if (best.url) refs.push({ id: 1, title: best.title, url: best.url, domain: 'wikipedia.org', date: 'Reference' });
        if (refs.length) emit('sources', { sources: refs });
      }
      const cleanSnippet = best.text.replace(/\s+/g, ' ').trim();
      const firstTwo = cleanSnippet.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
      if (isAura) {
        fallback = `${firstTwo}`;
      } else if (isVerdant) {
        fallback = `${firstTwo}`;
      } else {
        fallback = firstTwo;
      }
    } else if (needsWebSearch) {
      const { results } = await searchWeb(resolvedQuery, entityClean || questionClean);
      if (results && results.length) {
        const refs = results.slice(0, 3).map((r, i) => ({ id: i + 1, title: r.title || r.domain, url: r.url, domain: r.domain, date: r.date || '' }));
        emit('sources', { sources: refs });
        fallback = results.slice(0, 3).map((r) => `- **${r.title || r.domain}**: ${r.snippet || r.text}`).join('\n');
      } else {
        fallback = `I'm **${botName}** (f0undr AI). Ask me any factual topic, math calculation, or web search query and I'll pull verified answers in real time.`;
      }
    } else if (isIntroOrPersonal) {
      const greetingName = userName ? `, **${userName}**` : '';
      fallback = isAura
        ? `Nice to meet you${greetingName}! I've got that in mind—what would you like to talk about today?`
        : (isVerdant
          ? `Great to meet you${greetingName}! I'll remember that as we talk. What's on your mind?`
          : `Good to connect${greetingName}! What are we working on or chatting about today?`);
    } else if (/^(?:tell\s+me\s+more|more|go\s+on|continue|elaborate|explain\s+more|why|how\s+so|really)\??$/i.test(q)) {
      const prevUser = meaningfulPriorUsers.length ? meaningfulPriorUsers[meaningfulPriorUsers.length - 1] : '';
      if (/\bcod(?:ing|e)|tired|exhausted|stressed|work|project|bug\b/i.test(prevUser)) {
        fallback = `Think about pacing yourself${namePart}: a quick 10-minute walk, some water, and writing down just the next tiny step makes coming back to your code way easier. Want to talk through what you're building or stuck on?`;
      } else if (/\bmy name is|call me\b/i.test(prevUser)) {
        fallback = `All set${namePart}! Tell me what you're working on or ask me anything—code, brainstorming, or just chatting.`;
      } else if (prevUser) {
        fallback = `Sure${namePart}! Tell me which part of that you want to dig deeper into—examples, practical steps, or a quick breakdown?`;
      } else {
        fallback = `Sure${namePart}! What topic would you like me to go deeper on?`;
      }
    } else {
      fallback = isAura
        ? `I'm right here with you${namePart}! Tell me a bit more about what you have in mind.`
        : (isVerdant
          ? `I'm listening${namePart}—share a little more about what you're thinking and we'll dive in.`
          : `Got it${namePart}—tell me a bit more about what you need and let's dive right in.`);
    }
  }

  for (const chunk of fallback.match(/\S+\s*/g) || []) {
    emit('token', { text: chunk });
  }
  return fallback;
}
