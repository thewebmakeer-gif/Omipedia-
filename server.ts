import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const USER_AGENT = 'OmniPedia/1.0 (Universal Knowledge Encyclopedia; contact: editorial@omnipedia.org)';

interface PhotoCandidate {
  url: string;
  source: 'real' | 'ai';
  provider: 'Wikimedia Commons' | 'Wikipedia' | 'Unsplash' | 'Pexels' | 'OmniPedia AI';
  attribution?: string;
  license?: string;
  sourcePageUrl?: string;
  width?: number;
  height?: number;
  isPortrait: boolean;
  score: number;
}

interface CacheEntry {
  expiresAt: number;
  candidates: PhotoCandidate[];
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_CACHE_ENTRIES = 500;
const imageCache = new Map<string, CacheEntry>();
const inFlightResolutions = new Map<string, Promise<{ candidates: PhotoCandidate[]; hadUpstreamError: boolean }>>();

// Polite outbound concurrency limiter so Wikimedia APIs never rate-limit bursts
const MAX_CONCURRENT_WIKI = 2;
const MIN_REQUEST_GAP_MS = 160;
let activeWikiRequests = 0;
let lastWikiRequestAt = 0;
const wikiQueue: Array<() => void> = [];

function scheduleWikimediaTask<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = async () => {
      activeWikiRequests++;
      try {
        const waitMs = Math.max(0, lastWikiRequestAt + MIN_REQUEST_GAP_MS - Date.now());
        if (waitMs > 0) {
          await new Promise((r) => setTimeout(r, waitMs));
        }
        lastWikiRequestAt = Date.now();
        const result = await task();
        resolve(result);
      } catch (err) {
        reject(err);
      } finally {
        activeWikiRequests--;
        const next = wikiQueue.shift();
        if (next) next();
      }
    };

    if (activeWikiRequests < MAX_CONCURRENT_WIKI) {
      void run();
    } else {
      wikiQueue.push(() => {
        void run();
      });
    }
  });
}

const STOP_WORDS = new Set([
  'the',
  'of',
  'and',
  'in',
  'on',
  'for',
  'with',
  'to',
  'a',
  'an',
  'by',
  'from',
  'at',
  'as',
  'is',
  'are',
  'into',
  'about',
]);

const REJECTED_FILENAME_REGEX =
  /(flag[_\s-]of|coat[_\s-]of[_\s-]arms|emblem[_\s-]of|seal[_\s-]of|crest[_\s-]of|logo|icon|symbol|pictogram|locator|location[_\s-]map|map[_\s-]of|blank[_\s-]map|world[_\s-]map|orthographic|diagram|chart|graph|plot|subgraph|wikidata|stub|disambig|signature|autograph|stamp|medal|coin|relief[_\s-]on|gravestone|tombstone|book[_\s-]cover|title[_\s-]page|frontispiece|manuscript[_\s-]page|screenshot|question[_\s-]mark|no[_\s-]image|placeholder|commons-logo|ambox|padlock|edit-clear|nuvola|crystal[_\s-]clear)/i;

const REJECTED_EXTENSION_REGEX = /\.(svg|gif|pdf|djvu|ogg|ogv|webm|wav|mp3|stl|xcf|mid|midi|flac)$/i;

function stripHtml(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractKeywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
}

function isAuthenticPhotoFilename(nameOrUrl: string): boolean {
  const decoded = (() => {
    try {
      return decodeURIComponent(nameOrUrl);
    } catch {
      return nameOrUrl;
    }
  })();

  if (REJECTED_EXTENSION_REGEX.test(decoded)) return false;
  if (/\.svg(\/|\?|$)/i.test(decoded)) return false;
  if (REJECTED_FILENAME_REGEX.test(decoded)) return false;
  return true;
}

function getOptionalCredential(envName: string): string | null {
  const raw = process.env[envName]?.trim();
  if (!raw) return null;
  if (/^(my_|your_|replace|placeholder|changeme|example|none|null|undefined)/i.test(raw)) {
    return null;
  }
  return raw;
}

function sanitizeImageSearchQuery(raw: string): string {
  return raw
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/["""''`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isValidDimensions(width?: number, height?: number): boolean {
  if (!width || !height) return false;
  if (width < 360 || height < 240) return false;
  const ratio = width / height;
  if (ratio < 0.48 || ratio > 2.75) return false;
  return true;
}

interface FetchResult {
  ok: boolean;
  rateLimited: boolean;
  data: unknown;
}

async function fetchJsonSafely(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 7000
): Promise<FetchResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (res.status === 429 || res.status === 503) {
      return { ok: false, rateLimited: true, data: null };
    }
    if (!res.ok) {
      return { ok: false, rateLimited: false, data: null };
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('json')) {
      return { ok: false, rateLimited: false, data: null };
    }
    const data = await res.json();
    return { ok: true, rateLimited: false, data };
  } catch {
    return { ok: false, rateLimited: false, data: null };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWikipediaLeadPhoto(
  title: string
): Promise<{ candidate: PhotoCandidate | null; error: boolean }> {
  if (!title.trim()) return { candidate: null, error: false };

  const params = new URLSearchParams({
    action: 'query',
    titles: title.trim(),
    redirects: '1',
    prop: 'pageimages',
    piprop: 'thumbnail|name',
    pithumbsize: '1280',
    format: 'json',
    formatversion: '2',
  });

  const res = await scheduleWikimediaTask(() =>
    fetchJsonSafely(`https://en.wikipedia.org/w/api.php?${params.toString()}`, {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    })
  );

  if (!res.ok) {
    return { candidate: null, error: true };
  }

  const data = res.data as {
    query?: {
      pages?: Array<{
        missing?: boolean;
        title?: string;
        pageimage?: string;
        thumbnail?: { source: string; width: number; height: number };
      }>;
    };
  };

  const page = data?.query?.pages?.[0];
  if (!page || page.missing || !page.thumbnail?.source || !page.pageimage) {
    return { candidate: null, error: false };
  }

  if (!isAuthenticPhotoFilename(page.pageimage) || !isAuthenticPhotoFilename(page.thumbnail.source)) {
    return { candidate: null, error: false };
  }
  if (!isValidDimensions(page.thumbnail.width, page.thumbnail.height)) {
    return { candidate: null, error: false };
  }

  // Prefer genuine photographs; skip flat PNG diagrams/illustrations so Commons can find a real photo
  const lowerName = page.pageimage.toLowerCase();
  if (lowerName.endsWith('.png') && /(diagram|model|complex|structure|map|chart|press|scheme)/i.test(lowerName)) {
    return { candidate: null, error: false };
  }

  const isPortrait = page.thumbnail.height > page.thumbnail.width * 1.05;

  return {
    candidate: {
      url: page.thumbnail.source,
      source: 'real',
      provider: 'Wikipedia',
      attribution: 'Wikimedia Commons',
      license: 'Wikimedia Commons',
      sourcePageUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(page.pageimage)}`,
      width: page.thumbnail.width,
      height: page.thumbnail.height,
      isPortrait,
      score: 96,
    },
    error: false,
  };
}

async function searchWikimediaCommonsPhotos(
  query: string
): Promise<{ candidates: PhotoCandidate[]; error: boolean }> {
  const cleaned = sanitizeImageSearchQuery(query);
  if (!cleaned) return { candidates: [], error: false };

  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: `${cleaned} filetype:bitmap`,
    gsrnamespace: '6',
    gsrlimit: '12',
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: '1280',
    format: 'json',
    formatversion: '2',
  });

  const res = await scheduleWikimediaTask(() =>
    fetchJsonSafely(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    })
  );

  if (!res.ok) {
    return { candidates: [], error: true };
  }

  const data = res.data as {
    query?: {
      pages?: Array<{
        index?: number;
        title?: string;
        imageinfo?: Array<{
          url?: string;
          thumburl?: string;
          thumbwidth?: number;
          thumbheight?: number;
          width?: number;
          height?: number;
          mime?: string;
          descriptionurl?: string;
          extmetadata?: {
            Artist?: { value?: string };
            ImageDescription?: { value?: string };
            ObjectName?: { value?: string };
            LicenseShortName?: { value?: string };
            Categories?: { value?: string };
          };
        }>;
      }>;
    };
  };

  const pages = data?.query?.pages ?? [];
  if (pages.length === 0) return { candidates: [], error: false };

  const keywords = extractKeywords(cleaned);
  const candidates: PhotoCandidate[] = [];

  for (const page of pages) {
    const title = page.title ?? '';
    const info = page.imageinfo?.[0];
    if (!info) continue;

    const mime = (info.mime ?? '').toLowerCase();
    if (!['image/jpeg', 'image/webp', 'image/png'].includes(mime)) continue;
    if (!isAuthenticPhotoFilename(title)) continue;

    const thumbUrl = info.thumburl || info.url;
    const width = info.thumbwidth || info.width;
    const height = info.thumbheight || info.height;
    if (!thumbUrl || !isValidDimensions(width, height)) continue;

    const categories = stripHtml(info.extmetadata?.Categories?.value).toLowerCase();
    if (/(diagrams|maps of|coats of arms|flags of|screenshots|scanned pages|book covers)/i.test(categories)) {
      continue;
    }

    const description = stripHtml(info.extmetadata?.ImageDescription?.value);
    const objectName = stripHtml(info.extmetadata?.ObjectName?.value);
    const searchableMeta = `${title} ${objectName} ${description}`.toLowerCase();

    let keywordMatches = 0;
    for (const kw of keywords) {
      if (searchableMeta.includes(kw)) keywordMatches++;
    }
    if (keywords.length > 0 && keywordMatches === 0) continue;

    const ratio = (width ?? 1200) / (height ?? 800);
    const isPortrait = ratio < 0.95;

    let score = 50;
    score += Math.max(0, 12 - (page.index ?? 10)) * 2;
    score += (keywordMatches / Math.max(1, keywords.length)) * 28;
    if (mime === 'image/jpeg' || mime === 'image/webp') score += 10;
    if ((width ?? 0) >= 1000) score += 6;
    if (ratio >= 1.1 && ratio <= 2.1) score += 8;
    else if (ratio >= 0.72 && ratio < 1.1) score += 3;

    const artist = stripHtml(info.extmetadata?.Artist?.value);
    const license = stripHtml(info.extmetadata?.LicenseShortName?.value);

    candidates.push({
      url: thumbUrl,
      source: 'real',
      provider: 'Wikimedia Commons',
      attribution: artist && artist.length <= 80 ? artist : 'Wikimedia Commons',
      license: license || undefined,
      sourcePageUrl: info.descriptionurl,
      width,
      height,
      isPortrait,
      score,
    });
  }

  return { candidates: candidates.sort((a, b) => b.score - a.score), error: false };
}

async function searchUnsplashPhotos(query: string): Promise<PhotoCandidate[]> {
  const apiKey = getOptionalCredential('UNSPLASH_ACCESS_KEY');
  if (!apiKey) return [];

  const cleaned = sanitizeImageSearchQuery(query);
  if (!cleaned) return [];

  const params = new URLSearchParams({
    query: cleaned,
    per_page: '6',
    orientation: 'landscape',
    content_filter: 'high',
  });

  const res = await fetchJsonSafely(`https://api.unsplash.com/search/photos?${params.toString()}`, {
    Authorization: `Client-ID ${apiKey}`,
    'Accept-Version': 'v1',
    Accept: 'application/json',
  });
  if (!res.ok) return [];

  const data = res.data as {
    results?: Array<{
      width: number;
      height: number;
      urls?: { regular?: string };
      links?: { html?: string };
      user?: { name?: string };
    }>;
  };

  return (data.results ?? [])
    .filter((item) => item.urls?.regular && isValidDimensions(item.width, item.height))
    .map((item, idx) => ({
      url: item.urls!.regular!,
      source: 'real' as const,
      provider: 'Unsplash' as const,
      attribution: item.user?.name ? `${item.user.name} (Unsplash)` : 'Unsplash',
      license: 'Unsplash License',
      sourcePageUrl: item.links?.html
        ? `${item.links.html}?utm_source=omnipedia&utm_medium=referral`
        : 'https://unsplash.com',
      width: item.width,
      height: item.height,
      isPortrait: item.height > item.width * 1.05,
      score: 82 - idx * 3,
    }));
}

async function searchPexelsPhotos(query: string): Promise<PhotoCandidate[]> {
  const apiKey = getOptionalCredential('PEXELS_API_KEY');
  if (!apiKey) return [];

  const cleaned = sanitizeImageSearchQuery(query);
  if (!cleaned) return [];

  const params = new URLSearchParams({
    query: cleaned,
    per_page: '6',
    orientation: 'landscape',
  });

  const res = await fetchJsonSafely(`https://api.pexels.com/v1/search?${params.toString()}`, {
    Authorization: apiKey,
    Accept: 'application/json',
  });
  if (!res.ok) return [];

  const data = res.data as {
    photos?: Array<{
      width: number;
      height: number;
      url?: string;
      photographer?: string;
      src?: { large2x?: string; large?: string };
    }>;
  };

  return (data.photos ?? [])
    .filter((item) => (item.src?.large2x || item.src?.large) && isValidDimensions(item.width, item.height))
    .map((item, idx) => ({
      url: (item.src!.large2x || item.src!.large)!,
      source: 'real' as const,
      provider: 'Pexels' as const,
      attribution: item.photographer ? `${item.photographer} (Pexels)` : 'Pexels',
      license: 'Pexels License',
      sourcePageUrl: item.url || 'https://www.pexels.com',
      width: item.width,
      height: item.height,
      isPortrait: item.height > item.width * 1.05,
      score: 78 - idx * 3,
    }));
}

/**
 * Optional AI image-generation hook. Runs ONLY when:
 * 1) No authentic real photograph was found from Wikimedia Commons / Wikipedia / optional photo APIs.
 * 2) AI_IMAGE_API_URL is explicitly configured by the deployment owner.
 * Never requires paid subscriptions or blocks startup when absent.
 */
async function resolveOptionalAiImage(subject: string): Promise<PhotoCandidate | null> {
  const endpoint = getOptionalCredential('AI_IMAGE_API_URL');
  if (!endpoint) return null;

  const apiKey = getOptionalCredential('AI_IMAGE_API_KEY');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ prompt: `Editorial encyclopedia photograph representing ${subject}` }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('json')) return null;
    const data = (await res.json()) as { url?: string; imageUrl?: string };
    const url = (data.url || data.imageUrl || '').trim();
    if (!url || !/^https?:\/\//i.test(url)) return null;
    return {
      url,
      source: 'ai',
      provider: 'OmniPedia AI',
      attribution: 'AI-generated editorial illustration',
      isPortrait: false,
      score: 20,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function setCache(key: string, candidates: PhotoCandidate[]) {
  if (imageCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = imageCache.keys().next().value;
    if (oldestKey) imageCache.delete(oldestKey);
  }
  imageCache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    candidates,
  });
}

async function resolveRealPhotoCandidates(
  subject: string,
  wikiTitle?: string
): Promise<{ candidates: PhotoCandidate[]; hadUpstreamError: boolean }> {
  const cacheKey = `${subject.toLowerCase()}||${(wikiTitle ?? '').toLowerCase()}`;
  const cached = imageCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { candidates: cached.candidates, hadUpstreamError: false };
  }

  const existing = inFlightResolutions.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      let hadUpstreamError = false;
      const allCandidates: PhotoCandidate[] = [];

      // Step 1A: Primary free source — canonical Wikipedia/Wikimedia Commons lead photograph
      if (wikiTitle) {
        const wikiLead = await fetchWikipediaLeadPhoto(wikiTitle);
        if (wikiLead.error) hadUpstreamError = true;
        if (wikiLead.candidate) {
          allCandidates.push(wikiLead.candidate);
        }
      }

      // Step 1B: Primary free source — Wikimedia Commons public API search (no API key needed)
      if (allCandidates.length === 0) {
        const cleanQuery = sanitizeImageSearchQuery(subject);
        const commonsRes = await searchWikimediaCommonsPhotos(cleanQuery);
        if (commonsRes.error) hadUpstreamError = true;
        allCandidates.push(...commonsRes.candidates);

        // Retry with concise 2-word core keywords if multi-word query had 0 matches
        if (allCandidates.length === 0 && !commonsRes.error) {
          const coreWords = extractKeywords(cleanQuery);
          if (coreWords.length > 2) {
            const conciseQuery = coreWords.slice(0, 2).join(' ');
            const retryRes = await searchWikimediaCommonsPhotos(conciseQuery);
            if (retryRes.error) hadUpstreamError = true;
            allCandidates.push(...retryRes.candidates);
          }
        }
      }

      // Step 1C: Optional Unsplash & Pexels APIs — used ONLY when their API keys are configured
      if (allCandidates.length === 0) {
        const [unsplash, pexels] = await Promise.all([
          searchUnsplashPhotos(subject),
          searchPexelsPhotos(subject),
        ]);
        allCandidates.push(...unsplash, ...pexels);
      }

      // Step 2: Optional configured AI image-generation service (only if no real photo was found)
      if (allCandidates.length === 0) {
        const aiCandidate = await resolveOptionalAiImage(subject);
        if (aiCandidate) {
          allCandidates.push(aiCandidate);
        }
      }

      // Deduplicate by URL and sort by relevance/quality score
      const seen = new Set<string>();
      const deduped: PhotoCandidate[] = [];
      for (const cand of allCandidates.sort((a, b) => b.score - a.score)) {
        if (!seen.has(cand.url)) {
          seen.add(cand.url);
          deduped.push(cand);
        }
      }

      const finalList = deduped.slice(0, 6);
      // Only cache successful lookups (never poison cache with transient rate-limit failures!)
      if (!hadUpstreamError || finalList.length > 0) {
        setCache(cacheKey, finalList);
      }

      return { candidates: finalList, hadUpstreamError };
    } finally {
      inFlightResolutions.delete(cacheKey);
    }
  })();

  inFlightResolutions.set(cacheKey, task);
  return task;
}

interface HomepageFeedItem {
  slug: string;
  wikiTitle: string;
  title: string;
  excerpt: string;
  categoryId: 'science' | 'technology' | 'history' | 'geography' | 'mathematics' | 'nature' | 'space' | 'culture';
  categoryBadge: string;
  readTime: string;
  updatedDate: string;
  timestamp?: string;
  viewsLabel?: string;
  heroImage?: string;
  heroCaption: string;
  diagramType: 'orbit' | 'wave' | 'network' | 'gear' | 'tectonics' | 'zeta' | 'ecology' | 'catalysis' | 'civic' | 'spectrum';
  updateSummary?: string;
  timeAgo?: string;
}

interface HomepagePopularTopic {
  label: string;
  mobileLabel: string;
  slug: string;
  wikiTitle: string;
  viewsLabel?: string;
}

interface HomepageRawPool {
  fetchedAt: string;
  feedDate: string;
  featuredPool: HomepageFeedItem[];
  trendingPool: HomepageFeedItem[];
  popularPool: HomepagePopularTopic[];
  recentPool: HomepageFeedItem[];
}

const HOMEPAGE_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
let homepageCache: { expiresAt: number; pool: HomepageRawPool } | null = null;
let lastKnownGoodHomepage: HomepageRawPool | null = null;

const EXCLUDED_WIKI_TITLES =
  /^(main page|special:|wikipedia:|portal:|file:|help:|category:|template:|draft:|talk:|user:|list of |deaths in |index of |outline of |search$|pornhub|xvideos|xnxx|onlyfans|google$|youtube$|facebook$|instagram$|twitter$|chatgpt$)/i;

function formatViewCount(views?: number): string | undefined {
  if (!views || views <= 0) return undefined;
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1)}M views`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(1)}k views`;
  return `${views} views`;
}

function inferHomepageCategory(text: string): {
  categoryId: HomepageFeedItem['categoryId'];
  categoryBadge: string;
  diagramType: HomepageFeedItem['diagramType'];
} {
  const lower = text.toLowerCase();
  if (/\b(space|telescope|planet|galaxy|astronomy|nasa|orbit|cosmos|star|moon|mars|satellite|nebula)\b/.test(lower)) {
    return { categoryId: 'space', categoryBadge: 'Space & Astronomy', diagramType: 'orbit' };
  }
  if (/\b(computer|software|artificial intelligence|algorithm|internet|technology|engineering|chip|robot|cyber|semiconductor)\b/.test(lower)) {
    return { categoryId: 'technology', categoryBadge: 'Technology', diagramType: 'network' };
  }
  if (/\b(physics|chemistry|biology|genetics|medicine|quantum|atom|molecule|scientific|physicist|scientist|nobel|vaccine|disease)\b/.test(lower)) {
    return { categoryId: 'science', categoryBadge: 'Science', diagramType: 'wave' };
  }
  if (/\b(species|plant|animal|forest|ecology|ocean|climate|botany|wildlife|bird|mammal|photosynthesis|ecosystem)\b/.test(lower)) {
    return { categoryId: 'nature', categoryBadge: 'Nature', diagramType: 'ecology' };
  }
  if (/\b(mathematics|theorem|algebra|geometry|equation|prime|calculus|mathematician|number theory)\b/.test(lower)) {
    return { categoryId: 'mathematics', categoryBadge: 'Mathematics', diagramType: 'zeta' };
  }
  if (/\b(country|city|river|mountain|island|continent|capital|state in|province|geography|nation|republic)\b/.test(lower)) {
    return { categoryId: 'geography', categoryBadge: 'Geography', diagramType: 'tectonics' };
  }
  if (/\b(war|empire|ancient|century|king|queen|dynasty|revolution|historical|treaty|archaeology|president|prime minister|election)\b/.test(lower)) {
    return { categoryId: 'history', categoryBadge: 'History', diagramType: 'gear' };
  }
  return { categoryId: 'culture', categoryBadge: 'Culture', diagramType: 'civic' };
}

function shortenChipLabel(title: string, maxLen = 18): string {
  if (title.length <= maxLen) return title;
  const trimmed = title.slice(0, maxLen - 1).trim();
  const lastSpace = trimmed.lastIndexOf(' ');
  return (lastSpace > 7 ? trimmed.slice(0, lastSpace) : trimmed) + '…';
}

function computeRelativeAgo(isoTimestamp?: string): string {
  if (!isoTimestamp) return 'Recently updated';
  const ts = Date.parse(isoTimestamp);
  if (Number.isNaN(ts)) return 'Recently updated';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} ${diffMin === 1 ? 'min' : 'mins'} ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ${diffHr === 1 ? 'hour' : 'hours'} ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays} ${diffDays === 1 ? 'day' : 'days'} ago`;
}

function cleanWikiEditSummary(rawComment: string, fallbackDescription?: string): string {
  const sectionMatch = rawComment.match(/\/\*\s*([^*]+?)\s*\*\//);
  const sectionName = sectionMatch?.[1]?.trim();
  const body = rawComment
    .replace(/\/\*[^*]*\*\//g, '')
    .replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2')
    .replace(/\s+/g, ' ')
    .trim();

  if (body.length >= 16 && !/^(rv|revert|undo|undid|wp:|ce\b|typo\b|\+\s*cat)/i.test(body)) {
    const cleaned = body.charAt(0).toUpperCase() + body.slice(1);
    return cleaned.length > 135 ? `${cleaned.slice(0, 132).trim()}…` : cleaned;
  }
  if (sectionName && fallbackDescription) {
    return `Updated "${sectionName}" section — ${fallbackDescription}.`;
  }
  if (fallbackDescription) {
    return `Peer-reviewed revision: ${fallbackDescription}.`;
  }
  if (sectionName) {
    return `Updated "${sectionName}" section and supporting references.`;
  }
  return 'Recent peer-reviewed encyclopedia revision.';
}

async function fetchLiveHomepagePool(forceRecentRefresh: boolean): Promise<HomepageRawPool> {
  const now = new Date();
  const buildDateParts = (dateObj: Date) => ({
    y: String(dateObj.getUTCFullYear()),
    m: String(dateObj.getUTCMonth() + 1).padStart(2, '0'),
    d: String(dateObj.getUTCDate()).padStart(2, '0'),
    label: dateObj.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }),
  });

  const today = buildDateParts(now);
  const yesterday = buildDateParts(new Date(now.getTime() - 24 * 60 * 60 * 1000));

  let feedDateLabel = today.label;
  let feedRes = await scheduleWikimediaTask(() =>
    fetchJsonSafely(
      `https://en.wikipedia.org/api/rest_v1/feed/featured/${today.y}/${today.m}/${today.d}`,
      { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      8000
    )
  );

  // If UTC today's feed is not yet published, automatically fall back to UTC yesterday
  if (!feedRes.ok) {
    feedDateLabel = yesterday.label;
    feedRes = await scheduleWikimediaTask(() =>
      fetchJsonSafely(
        `https://en.wikipedia.org/api/rest_v1/feed/featured/${yesterday.y}/${yesterday.m}/${yesterday.d}`,
        { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        8000
      )
    );
  }

  // Fetch live Recent Changes (new & substantially edited articles) in parallel
  const rcParams = new URLSearchParams({
    action: 'query',
    list: 'recentchanges',
    rcnamespace: '0',
    rctype: 'edit|new',
    rcprop: 'title|comment|timestamp|sizes',
    rcshow: '!bot|!minor|!redirect',
    rclimit: forceRecentRefresh ? '40' : '32',
    format: 'json',
    formatversion: '2',
  });

  const rcRes = await scheduleWikimediaTask(() =>
    fetchJsonSafely(
      `https://en.wikipedia.org/w/api.php?${rcParams.toString()}`,
      { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      8000
    )
  );

  if (!feedRes.ok && !rcRes.ok) {
    throw new Error('Upstream Wikimedia feeds are currently unavailable.');
  }

  interface RestArticle {
    titles?: { normalized?: string };
    title?: string;
    description?: string;
    extract?: string;
    views?: number;
    timestamp?: string;
    thumbnail?: { source?: string; width?: number; height?: number };
    originalimage?: { source?: string; width?: number; height?: number };
  }

  const feedData = (feedRes.ok ? feedRes.data : {}) as {
    tfa?: RestArticle;
    mostread?: { articles?: RestArticle[] };
    news?: Array<{ links?: RestArticle[] }>;
    onthisday?: Array<{ pages?: RestArticle[] }>;
  };

  const pickVerifiedPhoto = (art: RestArticle): string | undefined => {
    const orig = art.originalimage;
    if (
      orig?.source &&
      isAuthenticPhotoFilename(orig.source) &&
      (orig.width ?? 0) >= 320 &&
      (orig.width ?? 0) <= 2200
    ) {
      return orig.source;
    }
    const thumb = art.thumbnail;
    if (thumb?.source && isAuthenticPhotoFilename(thumb.source) && (thumb.width ?? 0) >= 180) {
      // Request crisp 960px Wikimedia thumbnail when available
      if (thumb.source.includes('upload.wikimedia.org') && /\/\d+px-/.test(thumb.source)) {
        return thumb.source.replace(/\/\d+px-/, '/960px-');
      }
      return thumb.source;
    }
    return undefined;
  };

  const mapRestArticle = (art: RestArticle): HomepageFeedItem | null => {
    const title = (art.titles?.normalized || art.title || '').trim();
    const extract = (art.extract || art.description || '').trim();
    if (!title || EXCLUDED_WIKI_TITLES.test(title) || extract.length < 40) return null;
    const cat = inferHomepageCategory(`${title} ${art.description || ''} ${extract}`);
    const verifiedThumb = pickVerifiedPhoto(art);

    return {
      slug: `wiki:${title}`,
      wikiTitle: title,
      title,
      excerpt: extract,
      categoryId: cat.categoryId,
      categoryBadge: cat.categoryBadge,
      readTime: extract.length > 380 ? '12 min read' : extract.length > 220 ? '9 min read' : '7 min read',
      updatedDate: feedDateLabel,
      timestamp: art.timestamp,
      viewsLabel: formatViewCount(art.views),
      heroImage: verifiedThumb,
      heroCaption: `${title}${art.description ? ` — ${art.description}` : ''}.`,
      diagramType: cat.diagramType,
    };
  };

  const featuredPool: HomepageFeedItem[] = [];
  const featuredSeen = new Set<string>();
  const addFeatured = (art?: RestArticle) => {
    if (!art) return;
    const item = mapRestArticle(art);
    if (!item) return;
    const key = item.title.toLowerCase();
    if (!featuredSeen.has(key)) {
      featuredSeen.add(key);
      featuredPool.push(item);
    }
  };

  addFeatured(feedData.tfa);
  for (const story of feedData.news ?? []) {
    addFeatured(story.links?.[0]);
  }
  for (const event of (feedData.onthisday ?? []).slice(0, 8)) {
    addFeatured(event.pages?.[0]);
  }

  const trendingPool: HomepageFeedItem[] = [];
  const trendingSeen = new Set<string>();
  for (const art of feedData.mostread?.articles ?? []) {
    const item = mapRestArticle(art);
    if (!item) continue;
    const key = item.title.toLowerCase();
    if (!trendingSeen.has(key)) {
      trendingSeen.add(key);
      trendingPool.push(item);
    }
  }

  if (featuredPool.length === 0 && trendingPool.length > 0) {
    featuredPool.push(...trendingPool.slice(0, 5));
  }

  // Prioritize featured candidates that already have a verified real photograph
  featuredPool.sort((a, b) => Number(Boolean(b.heroImage)) - Number(Boolean(a.heroImage)));

  const popularPool: HomepagePopularTopic[] = trendingPool.slice(0, 25).map((item) => ({
    label: item.title,
    mobileLabel: shortenChipLabel(item.title, 18),
    slug: item.slug,
    wikiTitle: item.wikiTitle,
    viewsLabel: item.viewsLabel,
  }));

  // Build live Recently Updated entries with batched metadata enrichment
  const rcItems = (
    (rcRes.ok
      ? (rcRes.data as {
          query?: {
            recentchanges?: Array<{
              title?: string;
              comment?: string;
              timestamp?: string;
              newlen?: number;
              type?: string;
            }>;
          };
        })?.query?.recentchanges
      : []) ?? []
  );

  const rawRecentCandidates: Array<{
    title: string;
    comment: string;
    timestamp?: string;
    type?: string;
  }> = [];
  const rcSeen = new Set<string>();

  for (const rc of rcItems) {
    const title = (rc.title || '').trim();
    if (
      !title ||
      EXCLUDED_WIKI_TITLES.test(title) ||
      rcSeen.has(title.toLowerCase()) ||
      (rc.newlen ?? 0) < 4200
    ) {
      continue;
    }
    const comment = (rc.comment || '').trim();
    if (/^(rv|revert|undo|undid)/i.test(comment)) continue;
    rcSeen.add(title.toLowerCase());
    rawRecentCandidates.push({
      title,
      comment,
      timestamp: rc.timestamp,
      type: rc.type,
    });
    if (rawRecentCandidates.length >= 10) break;
  }

  // Enrich the top recent articles in ONE batched call for clean descriptions & categories
  const descByTitle = new Map<string, { description: string; categories: string }>();
  if (rawRecentCandidates.length > 0) {
    const metaParams = new URLSearchParams({
      action: 'query',
      titles: rawRecentCandidates.map((r) => r.title).join('|'),
      prop: 'description|categories',
      clshow: '!hidden',
      cllimit: '4',
      format: 'json',
      formatversion: '2',
    });
    const metaRes = await scheduleWikimediaTask(() =>
      fetchJsonSafely(
        `https://en.wikipedia.org/w/api.php?${metaParams.toString()}`,
        { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        6000
      )
    );
    if (metaRes.ok) {
      const pages =
        (
          metaRes.data as {
            query?: {
              pages?: Array<{
                title?: string;
                description?: string;
                categories?: Array<{ title?: string }>;
              }>;
            };
          }
        )?.query?.pages ?? [];
      for (const p of pages) {
        if (!p.title) continue;
        descByTitle.set(p.title.toLowerCase(), {
          description: (p.description || '').trim(),
          categories: (p.categories ?? []).map((c) => c.title || '').join(' '),
        });
      }
    }
  }

  const recentPool: HomepageFeedItem[] = rawRecentCandidates.map((rc) => {
    const meta = descByTitle.get(rc.title.toLowerCase());
    const cat = inferHomepageCategory(`${rc.title} ${meta?.description || ''} ${meta?.categories || ''}`);
    const summary = cleanWikiEditSummary(rc.comment, meta?.description);
    return {
      slug: `wiki:${rc.title}`,
      wikiTitle: rc.title,
      title: rc.title,
      excerpt: meta?.description || summary,
      categoryId: cat.categoryId,
      categoryBadge: cat.categoryBadge,
      readTime: '8 min read',
      updatedDate: feedDateLabel,
      timestamp: rc.timestamp,
      heroCaption: rc.title,
      diagramType: cat.diagramType,
      updateSummary: summary,
      timeAgo: computeRelativeAgo(rc.timestamp),
    };
  });

  // Fallback for recentPool if recentchanges returned empty: use onthisday/news entries
  if (recentPool.length < 3) {
    for (const item of featuredPool.slice(1, 6)) {
      if (!rcSeen.has(item.title.toLowerCase())) {
        rcSeen.add(item.title.toLowerCase());
        recentPool.push({
          ...item,
          updateSummary: item.excerpt.slice(0, 130),
          timeAgo: 'Today',
        });
      }
    }
  }

  if (featuredPool.length === 0) {
    throw new Error('Wikimedia feed returned no eligible featured articles.');
  }

  return {
    fetchedAt: new Date().toISOString(),
    feedDate: feedDateLabel,
    featuredPool,
    trendingPool,
    popularPool,
    recentPool,
  };
}

function sliceHomepagePayload(pool: HomepageRawPool, rotation: number, stale = false) {
  const safeRotation = Math.max(0, Math.floor(rotation));
  const featured = pool.featuredPool[safeRotation % pool.featuredPool.length];
  const usedTitles = new Set<string>([featured.title.toLowerCase()]);

  const eligibleTrending = pool.trendingPool.filter((i) => !usedTitles.has(i.title.toLowerCase()));
  const trendingOffset =
    eligibleTrending.length > 3 ? (safeRotation * 3) % eligibleTrending.length : 0;
  const trending: HomepageFeedItem[] = [];
  for (let i = 0; i < eligibleTrending.length && trending.length < 3; i++) {
    const candidate = eligibleTrending[(trendingOffset + i) % eligibleTrending.length];
    const key = candidate.title.toLowerCase();
    if (!usedTitles.has(key)) {
      usedTitles.add(key);
      trending.push(candidate);
    }
  }

  const recentlyUpdated: HomepageFeedItem[] = [];
  for (const item of pool.recentPool) {
    const key = item.title.toLowerCase();
    if (!usedTitles.has(key)) {
      usedTitles.add(key);
      recentlyUpdated.push({
        ...item,
        timeAgo: computeRelativeAgo(item.timestamp),
      });
    }
    if (recentlyUpdated.length >= 4) break;
  }

  const popularTopics: HomepagePopularTopic[] = [];
  const nonOverlappingPopular = pool.popularPool.filter(
    (topic) => !usedTitles.has(topic.wikiTitle.toLowerCase())
  );
  const popSource = nonOverlappingPopular.length >= 5 ? nonOverlappingPopular : pool.popularPool;
  const popularOffset =
    popSource.length > 5 ? (safeRotation * 2) % popSource.length : 0;
  const seenPop = new Set<string>();
  for (let i = 0; i < popSource.length && popularTopics.length < 5; i++) {
    const topic = popSource[(popularOffset + i) % popSource.length];
    const key = topic.wikiTitle.toLowerCase();
    if (!seenPop.has(key)) {
      seenPop.add(key);
      popularTopics.push(topic);
    }
  }

  return {
    fetchedAt: pool.fetchedAt,
    feedDate: pool.feedDate,
    featured,
    popularTopics,
    trending,
    recentlyUpdated,
    stale,
  };
}

async function createServer() {
  const app = express();
  app.use(express.json());

  // Allow GitHub Pages frontend to call this Express API if hosted separately
  const allowedOrigin = (process.env.CORS_ORIGIN || 'https://thewebmakeer-gif.github.io').trim();
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && (allowedOrigin === '*' || origin === allowedOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Accept');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Dynamic Homepage Feed endpoint (30-minute server cache + manual force refresh + stale fallback)
  app.get('/api/homepage', async (req, res) => {
    const force = req.query.force === '1' || req.query.force === 'true';
    const rawRotation = Number.parseInt(String(req.query.rotation ?? '0'), 10);
    const rotation = Number.isFinite(rawRotation) && rawRotation >= 0 ? rawRotation : 0;

    try {
      const cacheValid = !force && homepageCache && homepageCache.expiresAt > Date.now();
      let pool: HomepageRawPool;

      if (cacheValid && homepageCache) {
        pool = homepageCache.pool;
      } else {
        pool = await fetchLiveHomepagePool(force);
        homepageCache = {
          expiresAt: Date.now() + HOMEPAGE_CACHE_TTL_MS,
          pool,
        };
        lastKnownGoodHomepage = pool;
      }

      res.setHeader('Cache-Control', force ? 'no-store' : 'public, max-age=300');
      res.json(sliceHomepagePayload(pool, rotation, false));
    } catch (err) {
      console.error('[OmniPedia Homepage Feed] Error:', err);
      if (lastKnownGoodHomepage) {
        res.setHeader('Cache-Control', 'no-store');
        res.json(sliceHomepagePayload(lastKnownGoodHomepage, rotation, true));
        return;
      }
      res.status(502).json({
        error: 'Unable to fetch live encyclopedia feed right now.',
      });
    }
  });

  // Real-photograph-first resolution endpoint (Wikipedia, Wikimedia Commons, optional Unsplash/Pexels)
  app.get('/api/images/resolve', async (req, res) => {
    const rawSubject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
    const rawWikiTitle = typeof req.query.wikiTitle === 'string' ? req.query.wikiTitle.trim() : '';
    const rawExclude = typeof req.query.exclude === 'string' ? req.query.exclude : '';

    if (!rawSubject && !rawWikiTitle) {
      res.status(400).json({ found: false, error: 'Missing subject query parameter.' });
      return;
    }

    const subject = (rawSubject || rawWikiTitle).slice(0, 180);
    const wikiTitle = rawWikiTitle.slice(0, 180) || undefined;
    const excludedSet = new Set(
      rawExclude
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );

    try {
      const { candidates, hadUpstreamError } = await resolveRealPhotoCandidates(subject, wikiTitle);
      const available = candidates.filter((c) => !excludedSet.has(c.url));
      const pool = available.length > 0 ? available : candidates;

      if (pool.length === 0) {
        res.json({ found: false, image: null, upstreamLimited: hadUpstreamError });
        return;
      }

      const [primary, ...rest] = pool;
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.json({
        found: true,
        image: {
          url: primary.url,
          fallbackUrls: rest.slice(0, 3).map((r) => r.url),
          source: primary.source,
          provider: primary.provider,
          attribution: primary.attribution,
          license: primary.license,
          sourcePageUrl: primary.sourcePageUrl,
          width: primary.width,
          height: primary.height,
          isPortrait: primary.isPortrait,
        },
      });
    } catch (err) {
      console.error('[OmniPedia Image Resolver] Error:', err);
      res.status(502).json({ found: false, image: null, error: 'Image resolution error' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      base: '/',
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use('/Omipedia-', express.static(distDir));
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OmniPedia server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start OmniPedia server:', err);
  process.exit(1);
});
