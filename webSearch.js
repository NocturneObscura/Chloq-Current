/**
 * webSearch.js — Internet augmentation for local AI (RAG-style)
 * 
 * Gives the 3B local model "internet access" by searching DuckDuckGo,
 * extracting relevant snippets, and injecting them as context.
 * 
 * This means tasks that need current info (stock prices, company plans,
 * latest news) can still run LOCALLY — the 3B reads the web results
 * and synthesizes an answer. Essentially a local Perplexity.
 * 
 * No API key required. Uses DuckDuckGo's public endpoints.
 */

import { getConfig } from './config.js';

const config = getConfig();

const SEARCH_TIMEOUT = config.webSearch?.timeoutMs || 8000;
const MAX_RESULTS = config.webSearch?.maxResults || 5;

// ============================================================================
// CORE SEARCH — DuckDuckGo (no API key needed)
// ============================================================================

/**
 * Search the web and return structured results.
 * Tries DuckDuckGo HTML first (full results), falls back to API (instant answers).
 */
export async function searchWeb(query, maxResults = MAX_RESULTS) {
  console.log(`[CHLOQ WebSearch] Searching: "${query}"`);

  try {
    // Strategy 1: DDG HTML (full search results)
    const htmlResults = await duckDuckGoHTML(query, maxResults);
    if (htmlResults.length > 0) {
      console.log(`[CHLOQ WebSearch] Got ${htmlResults.length} results from DDG HTML`);
      return htmlResults;
    }

    // Strategy 2: DDG API (instant answers — less comprehensive but reliable)
    const apiResults = await duckDuckGoAPI(query);
    if (apiResults.length > 0) {
      console.log(`[CHLOQ WebSearch] Got ${apiResults.length} results from DDG API`);
      return apiResults;
    }

    console.warn(`[CHLOQ WebSearch] No results found for: "${query}"`);
    return [];
  } catch (err) {
    console.warn(`[CHLOQ WebSearch] Search failed: ${err.message}`);
    return [];
  }
}

/**
 * DuckDuckGo HTML search — returns full web results with snippets
 */
async function duckDuckGoHTML(query, maxResults) {
  const url = 'https://html.duckduckgo.com/html/';
  const body = `q=${encodeURIComponent(query)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    },
    body,
    signal: AbortSignal.timeout(SEARCH_TIMEOUT)
  });

  if (!response.ok) throw new Error(`DDG HTML status ${response.status}`);

  const html = await response.text();
  const results = [];

  // Extract result titles + URLs
  const linkRegex = /class="result__a"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  // Extract snippets
  const snippetRegex = /class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/gi;

  const links = [];
  let match;
  while ((match = linkRegex.exec(html)) !== null) {
    let rawUrl = match[1];
    // DDG wraps URLs in redirects — extract actual URL
    const uddgMatch = rawUrl.match(/uddg=([^&]+)/);
    if (uddgMatch) rawUrl = decodeURIComponent(uddgMatch[1]);

    links.push({
      url: rawUrl,
      title: stripHtml(match[2]).trim()
    });
  }

  const snippets = [];
  while ((match = snippetRegex.exec(html)) !== null) {
    snippets.push(stripHtml(match[1]).trim());
  }

  // Combine links with snippets
  for (let i = 0; i < Math.min(links.length, maxResults); i++) {
    if (links[i].title && (snippets[i] || '').length > 15) {
      results.push({
        url: links[i].url,
        title: links[i].title,
        snippet: snippets[i] || ''
      });
    }
  }

  return results;
}

/**
 * DuckDuckGo API — returns instant answers (limited but fast + reliable)
 */
async function duckDuckGoAPI(query) {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;

  const response = await fetch(url, {
    headers: { 'User-Agent': 'CHLOQ/2.0' },
    signal: AbortSignal.timeout(SEARCH_TIMEOUT)
  });

  if (!response.ok) throw new Error(`DDG API status ${response.status}`);

  const data = await response.json();
  const results = [];

  // Abstract (main summary)
  if (data.AbstractText) {
    results.push({
      url: data.AbstractURL || '',
      title: data.Heading || 'Summary',
      snippet: data.AbstractText
    });
  }

  // Related topics
  if (data.RelatedTopics) {
    for (const topic of data.RelatedTopics) {
      if (topic.Text && results.length < MAX_RESULTS) {
        results.push({
          url: topic.FirstURL || '',
          title: (topic.Text || '').substring(0, 80),
          snippet: topic.Text
        });
      }
      // Handle sub-topics (nested groups)
      if (topic.Topics) {
        for (const sub of topic.Topics) {
          if (sub.Text && results.length < MAX_RESULTS) {
            results.push({
              url: sub.FirstURL || '',
              title: (sub.Text || '').substring(0, 80),
              snippet: sub.Text
            });
          }
        }
      }
    }
  }

  return results;
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

function stripHtml(html) {
  return (html || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Format search results as context for the LLM prompt.
 * The 3B model reads this and synthesizes an answer.
 */
export function formatSearchContext(results, query) {
  if (!results || results.length === 0) {
    return `[Web search for "${query}" returned no results. Answer using your general knowledge.]`;
  }

  let context = `=== LIVE WEB SEARCH RESULTS ===\nQuery: "${query}"\nRetrieved: ${new Date().toISOString()}\n`;

  results.forEach((r, i) => {
    context += `\n--- Result ${i + 1} ---\n`;
    context += `Title: ${r.title}\n`;
    context += `${r.snippet}\n`;
    if (r.url) context += `Source: ${r.url}\n`;
  });

  context += `\n=== END OF WEB RESULTS ===\n`;
  return context;
}

/**
 * Extract a clean search query from a task description.
 * Strips filler words and instruction verbs to get the core topic.
 */
export function extractSearchQuery(taskDescription) {
  let query = taskDescription
    // Remove instruction verbs
    .replace(/^(analyze|research|investigate|find out|look up|search for|tell me about|tell me how|explain|describe|predict|forecast|evaluate|assess)\s+/i, '')
    // Remove filler
    .replace(/\b(please|kindly|could you|can you|i want to know|i need to know|using current|based on current|as a rough)\b/gi, '')
    // Remove trailing punctuation
    .replace(/[.!?]+$/, '')
    .trim();

  // Cap at ~12 words for search query quality
  const words = query.split(/\s+/);
  if (words.length > 12) {
    query = words.slice(0, 12).join(' ');
  }

  return query;
}

/**
 * Determine if a task needs web search augmentation based on its type and description.
 */
export function taskNeedsWebSearch(task) {
  if (!task || !task.description) return false;

  // Explicit flag from decomposer
  if (task.needs_web === true) return true;

  const lower = task.description.toLowerCase();
  const type = (task.reasoning_type || '').toLowerCase();

  // NEVER web-search for compile/synthesis tasks — they only combine prior outputs.
  // Their descriptions often embed the original query text which contains signal words
  // like "recent", "news", "market" that would falsely trigger web search.
  if (['formatting', 'summarization'].includes(type)) return false;
  if (/\b(compile|synthesize|combine|merge|organize)\b.*\b(subtask|outputs?|results?|response)\b/.test(lower)) return false;

  // These task types inherently need web data
  if (['live_data', 'prediction', 'research', 'current_events'].includes(type)) return true;

  // Signal words that indicate web data is needed
  return /\b(current|latest|recent|2024|2025|2026|today|now|real.?time|stock|market|price|news|plans?|strategy|roadmap|forecast|predict|trend|upcoming)\b/.test(lower);
}
