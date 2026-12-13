import { ResolvedImageInfo } from '../types';
import { canUseBackendApi, getApiUrl } from './apiConfig';

interface ResolveOptions {
  subject: string;
  wikiTitle?: string;
  preferredRealUrl?: string;
  aiFallbackSrc?: string;
  excludeUrls?: string[];
  signal?: AbortSignal;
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
]);

const REJECTED_NAME_REGEX =
  /(flag[_\s-]of|coat[_\s-]of[_\s-]arms|emblem[_\s-]of|seal[_\s-]of|crest[_\s-]of|logo|icon|symbol|pictogram|locator|location[_\s-]map|map[_\s-]of|blank[_\s-]map|world[_\s-]map|orthographic|diagram|chart|graph|plot|subgraph|wikidata|stub|disambig|signature|autograph|stamp|medal|coin|relief[_\s-]on|gravestone|tombstone|book[_\s-]cover|title[_\s-]page|frontispiece|manuscript[_\s-]page|screenshot|question[_\s-]mark|no[_\s-]image|placeholder|commons-logo|ambox|padlock)/i;

const REJECTED_EXT_REGEX = /\.(svg|gif|pdf|djvu|ogg|ogv|webm|wav|mp3|stl|xcf)$/i;

const clientCache = new Map<string, ResolvedImageInfo>();
const inFlightRequests = new Map<string, Promise<ResolvedImageInfo>>();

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

export function isAuthenticRealPhotoUrl(urlOrName?: string): boolean {
  if (!urlOrName) return false;
  const decoded = (() => {
    try {
      return decodeURIComponent(urlOrName);
    } catch {
      return urlOrName;
    }
  })();

  if (REJECTED_EXT_REGEX.test(decoded)) return false;
  if (REJECTED_NAME_REGEX.test(decoded)) return false;
  // Also reject Wikimedia SVG raster thumbnails (e.g. /Flag_of_India.svg/1280px-Flag_of_India.svg.png)
  if (/\.svg(\/|\?|$)/i.test(decoded)) return false;
  return true;
}

function isValidDims(w?: number, h?: number): boolean {
  if (!w || !h) return false;
  if (w < 360 || h < 240) return false;
  const ratio = w / h;
  return ratio >= 0.48 && ratio <= 2.75;
}

function sanitizeSearchQuery(raw: string): string {
  return raw
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/["""''`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractKeywords(text: string): string[] {
  return sanitizeSearchQuery(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

async function resolveViaBackendApi(
  subject: string,
  wikiTitle?: string,
  excludeUrls?: string[],
  signal?: AbortSignal
): Promise<ResolvedImageInfo | null> {
  if (!canUseBackendApi()) return null;

  try {
    const params = new URLSearchParams({ subject });
    if (wikiTitle) params.set('wikiTitle', wikiTitle);
    if (excludeUrls && excludeUrls.length > 0) {
      params.set('exclude', excludeUrls.slice(0, 6).join(','));
    }

    const res = await fetch(getApiUrl(`/api/images/resolve?${params.toString()}`), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;

    const data = (await res.json()) as { found?: boolean; image?: ResolvedImageInfo | null };
    if (data.found && data.image?.url) {
      return data.image;
    }
    return null;
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    return null;
  }
}

/**
 * Direct browser fallback to CORS-enabled Wikimedia Commons API (origin=*)
 * ensures real-photo resolution still works even in static/exported previews.
 */
async function resolveViaDirectWikimedia(
  subject: string,
  wikiTitle?: string,
  excludeUrls?: string[],
  signal?: AbortSignal
): Promise<ResolvedImageInfo | null> {
  const excluded = new Set(excludeUrls ?? []);

  // 1. Check canonical Wikipedia lead photograph first
  if (wikiTitle) {
    try {
      const wpParams = new URLSearchParams({
        action: 'query',
        titles: wikiTitle,
        redirects: '1',
        prop: 'pageimages',
        piprop: 'thumbnail|name',
        pithumbsize: '1280',
        format: 'json',
        formatversion: '2',
        origin: '*',
      });
      const wpRes = await fetch(`https://en.wikipedia.org/w/api.php?${wpParams.toString()}`, {
        signal,
      });
      if (wpRes.ok) {
        const wpData = (await wpRes.json()) as {
          query?: {
            pages?: Array<{
              missing?: boolean;
              pageimage?: string;
              thumbnail?: { source: string; width: number; height: number };
            }>;
          };
        };
        const page = wpData.query?.pages?.[0];
        if (
          page &&
          !page.missing &&
          page.pageimage &&
          page.thumbnail?.source &&
          !excluded.has(page.thumbnail.source) &&
          isAuthenticRealPhotoUrl(page.pageimage) &&
          isAuthenticRealPhotoUrl(page.thumbnail.source) &&
          isValidDims(page.thumbnail.width, page.thumbnail.height)
        ) {
          return {
            url: page.thumbnail.source,
            source: 'real',
            provider: 'Wikipedia',
            attribution: 'Wikimedia Commons',
            sourcePageUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(page.pageimage)}`,
            width: page.thumbnail.width,
            height: page.thumbnail.height,
            isPortrait: page.thumbnail.height > page.thumbnail.width * 1.05,
          };
        }
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
    }
  }

  // 2. Search Wikimedia Commons public API for authentic photographs (no API key required)
  const searchCommonsOnce = async (queryText: string): Promise<ResolvedImageInfo | null> => {
    const cleaned = sanitizeSearchQuery(queryText);
    if (!cleaned) return null;

    const cmParams = new URLSearchParams({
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
      origin: '*',
    });

    const cmRes = await fetch(`https://commons.wikimedia.org/w/api.php?${cmParams.toString()}`, {
      signal,
    });
    if (!cmRes.ok) return null;

    const cmData = (await cmRes.json()) as {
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

    const keywords = extractKeywords(cleaned);
    const ranked: Array<ResolvedImageInfo & { score: number }> = [];

    for (const page of cmData.query?.pages ?? []) {
      const title = page.title ?? '';
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const mime = (info.mime ?? '').toLowerCase();
      if (!['image/jpeg', 'image/webp', 'image/png'].includes(mime)) continue;
      if (!isAuthenticRealPhotoUrl(title)) continue;

      const categories = stripHtml(info.extmetadata?.Categories?.value).toLowerCase();
      if (/(diagrams|maps of|coats of arms|flags of|screenshots|scanned pages|book covers)/i.test(categories)) {
        continue;
      }

      const url = info.thumburl || info.url;
      const w = info.thumbwidth || info.width;
      const h = info.thumbheight || info.height;
      if (!url || excluded.has(url) || !isValidDims(w, h)) continue;

      const meta = `${title} ${stripHtml(info.extmetadata?.ObjectName?.value)} ${stripHtml(
        info.extmetadata?.ImageDescription?.value
      )}`.toLowerCase();
      const matched = keywords.filter((kw) => meta.includes(kw)).length;
      if (keywords.length > 0 && matched === 0) continue;

      const ratio = (w ?? 1200) / (h ?? 800);
      let score = 50 + Math.max(0, 12 - (page.index ?? 10)) * 2;
      score += (matched / Math.max(1, keywords.length)) * 25;
      if (mime === 'image/jpeg' || mime === 'image/webp') score += 10;
      if ((w ?? 0) >= 1000) score += 6;
      if (ratio >= 1.1 && ratio <= 2.1) score += 8;

      const artist = stripHtml(info.extmetadata?.Artist?.value);
      ranked.push({
        url,
        source: 'real',
        provider: 'Wikimedia Commons',
        attribution: artist && artist.length <= 80 ? artist : 'Wikimedia Commons',
        license: stripHtml(info.extmetadata?.LicenseShortName?.value) || undefined,
        sourcePageUrl: info.descriptionurl,
        width: w,
        height: h,
        isPortrait: ratio < 0.95,
        score,
      });
    }

    ranked.sort((a, b) => b.score - a.score);
    if (ranked.length === 0) return null;

    const [best, ...rest] = ranked;
    return {
      url: best.url,
      fallbackUrls: rest.slice(0, 3).map((r) => r.url),
      source: best.source,
      provider: best.provider,
      attribution: best.attribution,
      license: best.license,
      sourcePageUrl: best.sourcePageUrl,
      width: best.width,
      height: best.height,
      isPortrait: best.isPortrait,
    };
  };

  try {
    const primaryHit = await searchCommonsOnce(subject);
    if (primaryHit) return primaryHit;

    // Retry with concise 2-word core keywords if multi-word search returned no results
    const coreWords = extractKeywords(subject);
    if (coreWords.length > 2) {
      return await searchCommonsOnce(coreWords.slice(0, 2).join(' '));
    }
    return null;
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    return null;
  }
}

/**
 * Resolves the best image for any encyclopedia subject following strict priority:
 * 1. REAL PHOTOGRAPH (Wikipedia / Wikimedia Commons / Unsplash / Pexels)
 * 2. AI-GENERATED FALLBACK (only when no suitable real photograph exists)
 * 3. CLEAN DEFAULT PLACEHOLDER (guaranteed zero broken images)
 */
export async function resolveSubjectImage(options: ResolveOptions): Promise<ResolvedImageInfo> {
  const { subject, wikiTitle, preferredRealUrl, aiFallbackSrc, excludeUrls, signal } = options;
  const cleanSubject = subject.trim();
  const excludedSet = new Set(excludeUrls ?? []);
  const cacheKey = `${cleanSubject.toLowerCase()}||${(wikiTitle ?? '').toLowerCase()}||${aiFallbackSrc ?? ''}||${[...excludedSet].sort().join(',')}`;

  const cached = clientCache.get(cacheKey);
  if (cached) return cached;

  // If caller already supplied a verified authentic real photograph URL (not excluded or an SVG/flag/logo), use it directly
  if (preferredRealUrl && !excludedSet.has(preferredRealUrl) && isAuthenticRealPhotoUrl(preferredRealUrl)) {
    const direct: ResolvedImageInfo = {
      url: preferredRealUrl,
      source: 'real',
      provider: 'Wikipedia',
      attribution: 'Wikimedia Commons',
    };
    clientCache.set(cacheKey, direct);
    return direct;
  }

  const existingRequest = inFlightRequests.get(cacheKey);
  if (existingRequest) {
    return existingRequest;
  }

  const promise = (async (): Promise<ResolvedImageInfo> => {
    try {
      // Priority 1: Real Photograph First (server API -> direct Wikimedia Commons fallback)
      if (cleanSubject || wikiTitle) {
        const fromBackend = await resolveViaBackendApi(
          cleanSubject || wikiTitle || '',
          wikiTitle,
          excludeUrls,
          signal
        );
        if (fromBackend) {
          clientCache.set(cacheKey, fromBackend);
          return fromBackend;
        }

        const fromDirect = await resolveViaDirectWikimedia(
          cleanSubject || wikiTitle || '',
          wikiTitle,
          excludeUrls,
          signal
        );
        if (fromDirect) {
          clientCache.set(cacheKey, fromDirect);
          return fromDirect;
        }
      }

      // Priority 2: AI-Generated Fallback (ONLY when no suitable real photograph is found)
      if (aiFallbackSrc) {
        const aiResult: ResolvedImageInfo = {
          url: aiFallbackSrc,
          source: 'ai',
          provider: 'OmniPedia AI',
          attribution: 'AI-generated editorial illustration',
        };
        clientCache.set(cacheKey, aiResult);
        return aiResult;
      }

      // Priority 3: Clean Default Placeholder
      const placeholder: ResolvedImageInfo = {
        url: '',
        source: 'placeholder',
        provider: 'Placeholder',
      };
      clientCache.set(cacheKey, placeholder);
      return placeholder;
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, promise);
  return promise;
}
