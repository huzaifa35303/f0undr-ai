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
          const mathReply = `**${isMathExpr[1].trim()} = ${result}**`;
          for (const chunk of mathReply.match(/\S+\s*/g) || []) emit('token', { text: chunk });
          return mathReply;
        }
      }
    } catch {}
  }

  const isAskingAboutUser = /^(?:who\s+am\s+i|what(?:'s|\s+is)\s+my\s+name|do\s+you\s+know\s+(?:me|my\s+name)|what\s+do\s+you\s+(?:know|remember)\s+about\s+me|what\s+(?:did\s+i\s+say|were\s+we\s+talking\s+about))[?!.]*$/i.test(q);
  if (isAskingAboutUser) {
    emit('status', { text: `${botName} checking memory` });
    const mems = Array.isArray(options.memories) ? options.memories.filter(Boolean) : [];
    const priorUserMsgs = conversation
      .filter((m) => m.role === 'user' && m.content && m.content.trim() !== q)
      .slice(-4)
      .map((m) => m.content.trim());
    const nameMatch = priorUserMsgs.join(' ').match(/\b(?:i am|i'm|my name is|call me)\s+([A-Z][a-zA-Z]{1,20})\b/i);

    let reply = '';
    if (nameMatch) {
      reply = `You're **${nameMatch[1]}**! Earlier in our chat you also mentioned: "${priorUserMsgs[priorUserMsgs.length - 1]}".`;
    } else if (mems.length) {
      reply = `Here is what I remember about you:\n\n${mems.map((m) => `- ${m}`).join('\n')}`;
    } else if (priorUserMsgs.length) {
      reply = `We were just talking about: "${priorUserMsgs[priorUserMsgs.length - 1]}". I don't have your name saved yet though—feel free to tell me anytime!`;
    } else {
      reply = `I don't know who you are yet—f0undr AI is **100% local-first and private**, so I only know what you share with me here. Tell me your name or what you're working on and we can chat!`;
    }
    for (const chunk of reply.match(/\S+\s*/g) || []) {
      emit('token', { text: chunk });
    }
    return reply;
  }

  const isNameOrIdentity =
    /(?:what(?:'s|\s+is)\s+(?:ur|your)\s+name|who\s+(?:are|made|created|built)\s+you|your\s+name|ur\s+name|tell\s+me\s+your\s+name|are\s+you\s+(?:kortex|verdant|aura)|name\s+please)\b/i.test(q);

  if (isNameOrIdentity) {
    emit('status', { text: `${botName} responding` });
    let identityReply = "I am **Kortex 1**, created by **f0undr** and the **f0undr team** as an ultra-fast, universal reasoning, action execution, and search intelligence model.";
    if (isAura) {
      identityReply = "I am **Aura 1**, created by **f0undr** and the **f0undr team**. I'm here with warmth, empathy, and deep human conversational understanding.";
    } else if (isVerdant) {
      identityReply = "I am **Verdant 1**, created by **f0undr** and the **f0undr team**, focused on living systems, environmental science, and mindful intelligence.";
    }
    for (const chunk of identityReply.match(/\S+\s*/g) || []) {
      emit('token', { text: chunk });
    }
    return identityReply;
  }

  const isSimpleGreeting = /^(?:hi+|hello+|hey+|yo|hola|salam|assalam\s*o\s*alaikum|good\s+(?:morning|afternoon|evening)|how\s+are\s+you(?:\s+doing)?)[!?.]*$/i.test(q);
  if (isSimpleGreeting && !options.screenContext) {
    emit('status', { text: `${botName} ready` });
    const greetReply = isAura
      ? "Hey there! It's great to see you. I'm **Aura 1**—how's your day going, and what's on your mind?"
      : (isVerdant
        ? "Hello! I'm **Verdant 1**. Let's explore something thoughtful together—what are we working on today?"
        : "Hey! **Kortex 1** here and ready. Drop a question, code task, or search topic and let's dive right in.");
    for (const chunk of greetReply.match(/\S+\s*/g) || []) {
      emit('token', { text: chunk });
    }
    return greetReply;
  }

  const isCasualAck = /^(?:thanks?|thank\s+you(?:\s+so\s+much)?|thx|ok(?:ay)?|got\s+it|cool|nice|awesome|great|amazing|haha+|lol|lmao|sounds\s+good|yes|yeah|yep|yup|nope|nah|no|maybe|i'?m\s+(?:good|fine|great|doing\s+well|tired|happy|bored|sad|stressed|angry|annoyed))[!?.]*$/i.test(q);
  if (isCasualAck && !options.screenContext) {
    emit('status', { text: `${botName} responding` });
    const prior = conversation.slice(-1)[0]?.content === q ? conversation.slice(0, -1) : conversation;
    const lastTopic = [...prior].reverse().find((m) => m.role === 'user')?.content;
    const shortTopic = lastTopic ? extractSubject(lastTopic).slice(0, 35) : '';
    let ackReply = '';
    if (/thanks?|thank\s+you|thx/i.test(q)) {
      ackReply = shortTopic
        ? `You're very welcome! Glad I could help with **${shortTopic}**—just let me know whenever you want to dive into something else.`
        : `You're welcome! Anytime—I'm right here whenever you need a hand or just want to chat.`;
    } else if (/tired|bored|sad|stressed|angry|annoyed/i.test(q)) {
      ackReply = `I hear you—hope things ease up a bit. Want to talk about what's going on, or just take your mind off it?`;
    } else if (/good|fine|great|well|happy/i.test(q) && /i'?m/i.test(q)) {
      ackReply = `Love to hear that! What's on your mind today?`;
    } else if (/^(?:yes|yeah|yep|yup|no|nope|nah|maybe)[!?.]*$/i.test(q)) {
      ackReply = shortTopic
        ? `Got it! Staying on **${shortTopic}**—what would you like to look at next?`
        : `Got it. Tell me a bit more about what you have in mind.`;
    } else {
      ackReply = shortTopic
        ? `Glad that makes sense! If you want to dig deeper into **${shortTopic}** or switch gears, I'm ready.`
        : `Sounds good! What would you like to talk about or work on next?`;
    }
    for (const chunk of ackReply.match(/\S+\s*/g) || []) emit('token', { text: chunk });
    return ackReply;
  }

  // Calm, human handling for profanity / insults / venting (never search Wikipedia for these)
  const isProfanityOrVent = /\b(?:fuck\s*(?:u|you|off|this|that)?|stfu|shut\s+up|asshole|bitch|dick|idiot|moron|stupid|dumbass|hate\s+you|you\s+suck|ur\s+trash|wtf)\b/i.test(q);
  if (isProfanityOrVent && q.split(/\s+/).length <= 8) {
    emit('status', { text: `${botName} responding` });
    const priorMsgs = conversation.filter((m) => m.role === 'user' && m.content && m.content.trim() !== q);
    const nameMatch = priorMsgs.map((m) => m.content).join(' ').match(/\b(?:i am|i'm|my name is|call me)\s+([A-Z][a-zA-Z]{1,20})\b/i);
    const userName = nameMatch ? `, ${nameMatch[1]}` : '';
    const calmReply = isAura
      ? `Hey${userName}—I hear the frustration, no hard feelings at all. Whenever you want to talk or need a hand with something, I'm right here.`
      : (isVerdant
        ? `Take a breath${userName}—no offense taken. Whenever you're ready to chat or work through something, I'm here.`
        : `All good${userName}—no offense taken. Whenever you're ready to jump back in or need help with anything, just say the word.`);
    for (const chunk of calmReply.match(/\S+\s*/g) || []) emit('token', { text: chunk });
    return calmReply;
  }

  const isGreeting = /^(?:hi|hello|hey|heyy|salam|assalam|yo|good\s+(?:morning|afternoon|evening)|kya\s+haal\s+hai|how\s+are\s+you|sup)\b/i.test(q);
  if (isGreeting && q.split(/\s+/).length <= 4) {
    emit('status', { text: `${botName} responding` });
    const greetReply = isAura
      ? "Hey! I'm **Aura 1**, created by **f0undr** and the **f0undr team**. It's great to connect with you."
      : (isVerdant
          ? "Hello! I'm **Verdant 1**, created by **f0undr** and the **f0undr team**. Wonderful to have you here."
          : `Hey there! I'm **Kortex 1**, created by **f0undr** and the **f0undr team**. Ready whenever you are.`);
    for (const chunk of greetReply.match(/\S+\s*/g) || []) {
      emit('token', { text: chunk });
    }
    return greetReply;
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
        contextSnippets.push(`[Source ${sourceCounter} - ${r.domain}${dateTag}]: ${r.text.slice(0, 220)}`);
        sourceRefs.push({ id: sourceCounter, title: r.title || r.domain, url: r.url, domain: r.domain, date: r.date || '' });
        sourceCounter++;
      }
    }

    combinedContext = contextSnippets.join('\n\n');
    if (sourceRefs.length) {
      emit('sources', { sources: sourceRefs });
    }
  }

  emit('status', { text: `${botName} synthesizing answer` });
  let finalQuestion = resolvedQuery;
  if (options.screenContext && options.screenContext.trim()) {
    finalQuestion = `[Live User Screen OCR Context]:\n${options.screenContext.trim()}\n\n[User Message]: ${resolvedQuery}`;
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
  const priorMsgs = conversation.filter((m) => m.content && m.content.trim() !== q);
  const priorUsers = priorMsgs.filter((m) => m.role === 'user').map((m) => m.content.trim());
  const userNameMatch = priorUsers.concat([q]).join(' ').match(/\b(?:i am|i'm|my name is|call me)\s+([A-Z][a-zA-Z]{1,20})\b/i);
  const userName = userNameMatch ? userNameMatch[1] : '';
  const lastUserTopic = priorUsers.length ? extractSubject(priorUsers[priorUsers.length - 1]).slice(0, 45) : '';

  if (combinedContext) {
    fallback = combinedContext
      .split('\n\n')
      .slice(0, 3)
      .map((s) => s.replace(/^\[[^\]]+\]:\s*/i, '').trim())
      .filter(Boolean)
      .join('\n\n');
  } else {
    const isIntroOrPersonal = /\b(?:my name is|call me|i am|i'm|i live in|i work|i'm building|i am building|i feel|i like|i love|i hate|can we chat|let's talk)\b/i.test(q);
    const isFactualKnowledgeQuery =
      !isIntroOrPersonal &&
      (needsWebSearch ||
        /^(?:what(?:'s|\s+is|\s+are)|who(?:'s|\s+is|\s+was|\s+were)|where(?:'s|\s+is|\s+are)|when\s+(?:was|is|did)|define|explain|tell\s+me\s+about|capital\s+of|population\s+of|president\s+of|history\s+of|meaning\s+of|difference\s+between|how\s+(?:does|do|many|much|tall|long|far|old))\b/i.test(resolvedQuery));

    const questionClean = resolvedQuery
      .replace(/^(?:in\s+(?:one|a|two|three|\d+)\s+sentences?\s*,?\s*|briefly\s*,?\s*|quickly\s*,?\s*)+/i, '')
      .replace(/\s+and\s+(?:one|a|some)\s+facts?\s+about\s+it.*$/i, '')
      .replace(/^(?:what\s+(?:is|are)\s+(?:the\s+)?|who\s+(?:is|was)\s+|explain\s+|tell\s+me\s+about\s+|define\s+)/i, '')
      .replace(/[?!.]+$/, '')
      .trim();
    const entityClean = questionClean.replace(/^(?:capital\s+of\s+|population\s+of\s+|president\s+of\s+)/i, '').trim();

    let best = null;
    if (isFactualKnowledgeQuery && questionClean.length >= 2) {
      const [wikiSearchInst, ddgInst, wikiInst] = await Promise.allSettled([
        wikipediaSearch(questionClean || resolvedQuery),
        duckduckgoInstant(questionClean || resolvedQuery),
        wikipediaSummary(entityClean || questionClean || resolvedQuery),
      ]);
      const wikiSearchVal = wikiSearchInst.status === 'fulfilled' ? wikiSearchInst.value : null;
      const ddgVal = ddgInst.status === 'fulfilled' ? ddgInst.value : null;
      const wikiVal = wikiInst.status === 'fulfilled' ? wikiInst.value : null;

      // Prefer direct question-answering snippet (e.g., "capital of France" -> Paris) over broad country overview
      const candidate = (ddgVal && ddgVal.text) ? ddgVal
        : (wikiSearchVal && wikiSearchVal.text) ? wikiSearchVal
        : wikiVal;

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
        fallback = `Happy to help${userName ? `, ${userName}` : ''}! ${firstTwo}`;
      } else if (isVerdant) {
        fallback = `Here is the key insight on **${best.title || entityClean}**: ${firstTwo}`;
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
        ? `It's really nice talking with you${greetingName}! I've got that noted—what's on your mind today?`
        : (isVerdant
          ? `Great to meet you${greetingName}! I'll keep that in mind as we talk. What would you like to explore today?`
          : `Good to connect${greetingName}! I've got that in mind—what are we working on or chatting about next?`);
    } else if (lastUserTopic && (FRAGMENT.test(q) || FOLLOWUP_QUESTION.test(q) || q.split(/\s+/).length <= 4)) {
      fallback = isAura
        ? `Staying right with you${userName ? `, ${userName}` : ''} on **${lastUserTopic}**—give me one more detail on what you'd like to explore about it!`
        : `Got it—continuing on **${lastUserTopic}**. Share a bit more detail on what angle you want to look at and I'll dive right in.`;
    } else {
      fallback = isAura
        ? `I'm right here with you${userName ? `, ${userName}` : ''}! Tell me a bit more about what you mean so we can keep the conversation going.`
        : (isVerdant
          ? `I'm listening${userName ? `, ${userName}` : ''}—share a little more detail on what you're thinking about and we'll explore it together.`
          : `I'm with you${userName ? `, ${userName}` : ''}—give me a bit more context or turn on **Live Web Search** if you want a live lookup.`);
    }
  }

  for (const chunk of fallback.match(/\S+\s*/g) || []) {
    emit('token', { text: chunk });
  }
  return fallback;
}
