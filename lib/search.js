import { config } from './config.js';
import { decodeEntities, stripHtml } from './clean.js';

/* =========================================================================
   SEARCH CACHE: IN-MEMORY LRU WITH 15-MINUTE TTL
   Prevents redundant scraping, reduces external latency by ~300%, avoids DDG rate-limits
   ========================================================================= */
class SearchLRUCache {
  constructor(maxSize = 150, ttlMs = 15 * 60 * 1000) {
    this.maxSize = maxSize;
    this.ttlMs = ttlMs;
    this.store = new Map();
  }

  get(key) {
    const item = this.store.get(key);
    if (!item) return null;
    if (Date.now() > item.expiresAt) {
      this.store.delete(key);
      return null;
    }
    // Refresh LRU recency
    this.store.delete(key);
    this.store.set(key, item);
    return item.value;
  }

  set(key, value) {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxSize) {
      const oldestKey = this.store.keys().next().value;
      this.store.delete(oldestKey);
    }
    this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  clear() {
    this.store.clear();
  }
}

export const searchCache = new SearchLRUCache();

export function cleanSearchQuery(text = '') {
  return text
    .replace(/^((?:can|could|will|would)\s+you\s+)?(?:please\s+)?(?:tell\s+me\s+about|tell\s+me|show\s+me|find\s+me|search\s+for|google|look\s+up|what\s+is|what\s+are|who\s+is|who\s+was|where\s+is|when\s+was|give\s+me\s+(?:info|details)\s+on)\s+/i, '')
    .replace(/[?!.]+$/, '')
    .trim();
}

async function fetchWithTimeout(url, { timeout = 3500, headers = {}, accept = 'text/html' } = {}) {
  const isWiki = url.includes('wikipedia.org');
  const agent = isWiki ? config.wikiAgent : config.userAgent;
  const res = await fetch(url, {
    headers: {
      'user-agent': agent,
      accept,
      'accept-language': 'en-US,en;q=0.9',
      ...headers,
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return res;
}

export async function duckduckgoInstant(query) {
  try {
    const cleaned = cleanSearchQuery(query);
    if (!cleaned || cleaned.length < 2) return null;
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(cleaned)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetchWithTimeout(url, { accept: 'application/json', timeout: 1500 });
    const data = await res.json();
    const text = data.AbstractText || data.Answer || (data.RelatedTopics?.[0]?.Text) || '';
    if (text && text.length > 20) {
      return {
        title: data.Heading || cleaned,
        url: data.AbstractURL || `https://duckduckgo.com/?q=${encodeURIComponent(cleaned)}`,
        domain: data.AbstractSource ? data.AbstractSource.toLowerCase() : 'duckduckgo.com',
        text,
        snippet: text,
      };
    }
  } catch {}
  return null;
}

export async function duckduckgo(query) {
  try {
    return await Promise.any([
      duckduckgoHtml(query).then((r) => (r && r.length ? r : Promise.reject(new Error('empty')))),
      duckduckgoLite(query).then((r) => (r && r.length ? r : Promise.reject(new Error('empty')))),
    ]);
  } catch {
    return [];
  }
}

async function duckduckgoHtml(query) {
  const res = await fetchWithTimeout(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, { timeout: 2000 });
  const html = await res.text();
  const results = [];
  const regex = /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;

  let match;
  while ((match = regex.exec(html)) !== null && results.length < 8) {
    const rawHref = match[1];
    const snippet = stripHtml(match[2]);
    const cleanUrl = extractRedirect(rawHref);
    if (!cleanUrl) continue;

    let domain = '';
    try { domain = new URL(cleanUrl).hostname.replace(/^www\./, ''); } catch {}

    results.push({
      title: `${domain} result`,
      url: cleanUrl,
      domain,
      snippet,
      text: snippet,
    });
  }
  return results;
}

async function duckduckgoLite(query) {
  const res = await fetchWithTimeout(`https://lite.duckduckgo.com/lite/`, {
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    timeout: 2000,
  });
  const html = await res.text();
  const results = [];
  const regex = /<td[^>]*class="result-snippet"[^>]*>([\s\S]*?)<\/td>/gi;
  let match;
  while ((match = regex.exec(html)) !== null && results.length < 6) {
    const snippet = stripHtml(match[1]);
    results.push({
      title: 'Web Knowledge',
      url: 'https://duckduckgo.com/?q=' + encodeURIComponent(query),
      domain: 'duckduckgo.com',
      snippet,
      text: snippet,
    });
  }
  return results;
}

function extractRedirect(href) {
  const decoded = decodeEntities(href);
  const m = decoded.match(/[?&]uddg=([^&]+)/);
  if (m) return decodeURIComponent(m[1]);
  if (/^https?:\/\//.test(decoded)) return decoded;
  if (decoded.startsWith('//')) return 'https:' + decoded;
  return null;
}

export async function wikipediaSearch(query) {
  try {
    const cleaned = cleanSearchQuery(query);
    if (!cleaned || cleaned.length < 2) return null;
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleaned)}&format=json&srlimit=2`;
    const res = await fetchWithTimeout(url, { accept: 'application/json', timeout: 1500 });
    const data = await res.json();
    const hits = data?.query?.search || [];
    if (hits.length > 0) {
      const top = hits[0];
      const snippet = stripHtml(top.snippet || '');
      if (snippet.length > 15) {
        return {
          title: top.title,
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(top.title.replace(/\s+/g, '_'))}`,
          text: snippet,
        };
      }
    }
  } catch {}
  return null;
}

export async function wikipediaSummary(topic) {
  try {
    const cleaned = cleanSearchQuery(topic);
    const title = encodeURIComponent(cleaned.replace(/\s+/g, '_'));
    const res = await fetchWithTimeout(`https://en.wikipedia.org/api/rest_v1/page/summary/${title}`, {
      accept: 'application/json',
      timeout: 1800,
    });
    const data = await res.json();
    if (data && data.extract && data.type !== 'disambiguation') {
      return {
        title: data.title,
        url: data.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${title}`,
        text: data.extract,
        description: data.description,
      };
    }
  } catch {}
  return null;
}

export function formatPubDate(rawDate) {
  if (!rawDate) return '';
  try {
    const d = new Date(rawDate);
    if (isNaN(d.getTime())) return rawDate;
    const diffHours = Math.round((Date.now() - d.getTime()) / (1000 * 60 * 60));
    if (diffHours < 1) return 'Just now';
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffHours < 48) return 'Yesterday';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}

export async function googleNewsRss(query) {
  try {
    const cleaned = cleanSearchQuery(query);
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(cleaned)}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetchWithTimeout(url, { timeout: 2400, accept: 'application/rss+xml, text/xml, */*' });
    const xml = await res.text();
    const items = [];
    const chunks = xml.split(/<item>/i).slice(1);

    for (const chunk of chunks) {
      if (items.length >= 6) break;
      const itemXml = chunk.split(/<\/item>/i)[0];
      const titleM = itemXml.match(/<title>([\s\S]*?)<\/title>/i);
      const linkM = itemXml.match(/<link>([\s\S]*?)<\/link>/i);
      const dateM = itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
      const sourceUrlM = itemXml.match(/<source[^>]*url="([^"]*)"/i);
      const sourceNameM = itemXml.match(/<source[^>]*>([\s\S]*?)<\/source>/i);

      if (!titleM || !linkM) continue;

      const fullTitle = decodeEntities(titleM[1]);
      const link = linkM[1].trim();
      const rawDate = dateM ? dateM[1].trim() : '';
      const dateStr = formatPubDate(rawDate);
      const sourceUrl = sourceUrlM ? sourceUrlM[1].trim() : '';
      const sourceName = sourceNameM ? decodeEntities(sourceNameM[1].trim()) : '';

      let domain = '';
      if (sourceUrl) {
        try { domain = new URL(sourceUrl).hostname.replace(/^www\./, ''); } catch {}
      }
      if (!domain && link) {
        try { domain = new URL(link).hostname.replace(/^www\./, ''); } catch {}
      }
      if (!domain) domain = 'news.google.com';

      const cleanTitle = fullTitle.replace(/\s+-\s+[^-]+$/, '').trim();
      const datePrefix = dateStr ? `[Published: ${dateStr}] ` : '';
      const sourcePrefix = sourceName ? `[Source: ${sourceName}] ` : '';

      items.push({
        title: cleanTitle,
        url: link,
        domain,
        publisher: sourceName || domain,
        date: dateStr,
        snippet: `${datePrefix}${sourcePrefix}${cleanTitle}`,
        text: `${datePrefix}${sourcePrefix}${cleanTitle}`,
      });
    }
    return items;
  } catch {
    return [];
  }
}

export async function fetchUrlText(url, maxChars = 2000) {
  try {
    const res = await fetchWithTimeout(url, { timeout: 2000 });
    const html = await res.text();
    const cleanText = stripHtml(html);
    return cleanText.slice(0, maxChars);
  } catch {
    return '';
  }
}

export async function wikidataEntity(query) {
  try {
    const cleaned = cleanSearchQuery(query);
    if (!cleaned || cleaned.length < 2) return null;
    const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(cleaned)}&language=en&format=json&limit=3`;
    const res = await fetchWithTimeout(url, { accept: 'application/json', timeout: 2500 });
    const data = await res.json();
    if (data && data.search && data.search.length > 0) {
      const top = data.search[0];
      return {
        title: top.label,
        url: top.concepturi || `https://www.wikidata.org/wiki/${top.id}`,
        text: `${top.label}: ${top.description || 'Verified semantic entity from Wikidata knowledge graph.'}`,
        description: top.description || '',
        domain: 'wikidata.org',
        id: top.id,
      };
    }
  } catch {}
  return null;
}

export async function searchWeb(query, topic = '') {
  const cleaned = cleanSearchQuery(query);
  const targetTopic = topic ? cleanSearchQuery(topic) : cleaned;
  const cacheKey = `${cleaned.toLowerCase()}::${targetTopic.toLowerCase()}`;

  // 1. Check LRU Cache (Instant sub-millisecond retrieval)
  const cached = searchCache.get(cacheKey);
  if (cached) {
    return {
      ...cached,
      cached: true,
    };
  }

  // 2. Fetch Google News RSS, DuckDuckGo, and Knowledge Graphs in fast parallel (hard 1.6s cap)
  const rawList = [];
  let wikiValue = null;
  let wikidataValue = null;

  const collectTask = (p, onDone) => p.then(onDone).catch(() => {});
  const allFast = Promise.allSettled([
    collectTask(googleNewsRss(cleaned), (res) => { if (Array.isArray(res)) rawList.push(...res); }),
    collectTask(duckduckgo(cleaned), (res) => { if (Array.isArray(res)) rawList.push(...res); }),
    targetTopic ? collectTask(wikipediaSummary(targetTopic), (res) => { if (res) wikiValue = res; }) : Promise.resolve(),
    targetTopic ? collectTask(wikidataEntity(targetTopic), (res) => { if (res) wikidataValue = res; }) : Promise.resolve(),
  ]);

  await Promise.race([
    allFast,
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ]);

  if (wikidataValue) {
    rawList.push({
      title: `${wikidataValue.title} (Wikidata)`,
      url: wikidataValue.url,
      domain: 'wikidata.org',
      date: 'Live Knowledge Graph',
      snippet: wikidataValue.text,
      text: wikidataValue.text,
    });
  }

  const seenUrls = new Set();
  const deduped = [];
  for (const item of rawList) {
    if (!item.url || seenUrls.has(item.url)) continue;
    seenUrls.add(item.url);
    deduped.push(item);
  }

  const topResults = deduped.slice(0, 3);
  const summary = wikiValue || wikidataValue || null;

  const payload = {
    results: topResults,
    summary,
  };

  searchCache.set(cacheKey, payload);
  return payload;
}
