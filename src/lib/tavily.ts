import { Citation } from '../types/aurora';
import { AuthExpiredError } from './auth';
import { extractDomain } from './storage';

/**
 * Authoritative 16 academic domains preserved from original Aurora.
 */
export const ACADEMIC_DOMAINS: string[] = [
  'arxiv.org',
  'scholar.google.com',
  'researchgate.net',
  'semanticscholar.org',
  'pubmed.ncbi.nlm.nih.gov',
  'doi.org',
  'ieee.org',
  'acm.org',
  'jstor.org',
  'sciencedirect.com',
  'nature.com',
  'springer.com',
  'wiley.com',
  'plos.org',
  'biorxiv.org',
  'medrxiv.org',
];

export interface TavilySearchResultItem {
  title: string;
  url: string;
  content: string;
  score?: number;
}

export interface TavilySearchResponse {
  answer?: string;
  results: TavilySearchResultItem[];
  citations: Citation[];
}

export async function tavilySearch(
  apiKey: string,
  query: string,
  options: {
    academic?: boolean;
    maxResults?: number;
    signal?: AbortSignal;
    useServerProxy?: boolean;
  } = {}
): Promise<TavilySearchResponse> {
  const { academic = false, maxResults = 6, signal, useServerProxy = false } = options;

  const searchBody: Record<string, unknown> = {
    query,
    search_depth: academic ? 'advanced' : 'basic',
    include_answer: true,
    max_results: maxResults,
  };

  if (academic) {
    searchBody.include_domains = ACADEMIC_DOMAINS;
  }

  let response: Response;
  if (useServerProxy) {
    response = await fetch('/api/proxy', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'tavily-search',
        payload: searchBody,
      }),
      signal,
    });
    if (response.status === 401) {
      throw new AuthExpiredError();
    }
  } else {
    response = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...searchBody,
        api_key: apiKey,
      }),
      signal,
    });
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`Tavily Search error (${response.status}): ${errText}`);
  }

  const data = (await response.json()) as {
    answer?: string;
    results?: Array<{ title?: string; url?: string; content?: string; score?: number }>;
  };

  const results: TavilySearchResultItem[] = (data.results || [])
    .filter((r) => r.url)
    .map((r) => ({
      title: r.title || r.url || 'Source',
      url: r.url!,
      content: r.content || '',
      score: r.score,
    }));

  const citations: Citation[] = results.map((r) => ({
    title: r.title,
    url: r.url,
    domain: extractDomain(r.url),
    snippet: r.content.slice(0, 220),
  }));

  return {
    answer: data.answer,
    results,
    citations,
  };
}
