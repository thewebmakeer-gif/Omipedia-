import {
  Article,
  CategoryId,
  DynamicHomepageItem,
  DynamicPopularTopic,
  HomepageFeedData,
} from '../types';
import { isAuthenticRealPhotoUrl } from './imageResolver';
import { encodeWikiSlug } from './wikipedia';

const STORAGE_KEY = 'omnipedia_homepage_cache_v1';
export const HOMEPAGE_REFRESH_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes

const EXCLUDED_TITLE_REGEX =
  /^(main page|special:|wikipedia:|portal:|file:|help:|category:|template:|draft:|talk:|user:|list of |deaths in |index of |outline of |search$|pornhub|xvideos|xnxx|onlyfans|google$|youtube$|facebook$|instagram$|twitter$|chatgpt$)/i;

function formatViews(views?: number): string | undefined {
  if (!views || views <= 0) return undefined;
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1)}M views`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(1)}k views`;
  return `${views} views`;
}

function inferCategoryFromText(text: string): {
  categoryId: CategoryId;
  categoryBadge: string;
  diagramType: Article['diagramType'];
} {
  const lower = text.toLowerCase();
  if (/\b(space|telescope|planet|galaxy|astronomy|nasa|orbit|cosmos|star|moon|mars|satellite|nebula)\b/.test(lower)) {
    return { categoryId: 'space', categoryBadge: 'Space & Astronomy', diagramType: 'orbit' };
  }
  if (/\b(computer|software|ai|artificial intelligence|algorithm|internet|technology|engineering|chip|robot|cyber)\b/.test(lower)) {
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

function estimateReadTime(extract?: string): string {
  const len = (extract ?? '').length;
  if (len > 420) return '12 min read';
  if (len > 260) return '9 min read';
  return '7 min read';
}

function shortenLabel(title: string, maxLen = 20): string {
  if (title.length <= maxLen) return title;
  const trimmed = title.slice(0, maxLen - 1).trim();
  const lastSpace = trimmed.lastIndexOf(' ');
  return (lastSpace > 8 ? trimmed.slice(0, lastSpace) : trimmed) + '…';
}

export function formatRelativeTime(isoTimestamp?: string, fallbackLabel?: string): string {
  if (!isoTimestamp) return fallbackLabel || 'Recently updated';
  const ts = Date.parse(isoTimestamp);
  if (Number.isNaN(ts)) return fallbackLabel || 'Recently updated';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} ${diffMin === 1 ? 'min' : 'mins'} ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ${diffHr === 1 ? 'hour' : 'hours'} ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays} ${diffDays === 1 ? 'day' : 'days'} ago`;
}

export function loadCachedHomepage(): HomepageFeedData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HomepageFeedData;
    if (
      !parsed ||
      !parsed.featured ||
      !Array.isArray(parsed.trending) ||
      !Array.isArray(parsed.recentlyUpdated) ||
      !Array.isArray(parsed.popularTopics)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedHomepage(data: HomepageFeedData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

function cleanDeduplicateHomepage(data: HomepageFeedData): HomepageFeedData {
  const seenSlugs = new Set<string>();
  const seenTitles = new Set<string>();

  const register = (item: DynamicHomepageItem): boolean => {
    const slugKey = item.slug.toLowerCase();
    const titleKey = item.title.toLowerCase();
    if (seenSlugs.has(slugKey) || seenTitles.has(titleKey)) return false;
    seenSlugs.add(slugKey);
    seenTitles.add(titleKey);
    return true;
  };

  register(data.featured);
  const trending = data.trending.filter(register).slice(0, 3);
  const recentlyUpdated = data.recentlyUpdated.filter(register).slice(0, 5);

  const seenPopular = new Set<string>();
  const popularTopics: DynamicPopularTopic[] = [];
  const nonOverlapping = data.popularTopics.filter(
    (topic) => !seenTitles.has(topic.wikiTitle.toLowerCase())
  );
  const popCandidates = nonOverlapping.length >= 4 ? nonOverlapping : data.popularTopics;
  for (const topic of popCandidates) {
    const key = topic.wikiTitle.toLowerCase();
    if (!seenPopular.has(key)) {
      seenPopular.add(key);
      popularTopics.push(topic);
    }
    if (popularTopics.length >= 5) break;
  }

  return {
    ...data,
    trending,
    recentlyUpdated,
    popularTopics,
  };
}

/**
 * Direct browser fallback to Wikipedia REST Featured Feed + MediaWiki RecentChanges
 * in case /api/homepage is not running (e.g. static export).
 */
async function fetchDirectlyFromWikipedia(
  rotation: number,
  signal?: AbortSignal
): Promise<HomepageFeedData> {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const feedDateLabel = now.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const [featuredRes, recentRes] = await Promise.all([
    fetch(`https://en.wikipedia.org/api/rest_v1/feed/featured/${y}/${m}/${d}`, {
      headers: { Accept: 'application/json' },
      signal,
    }),
    fetch(
      `https://en.wikipedia.org/w/api.php?` +
        new URLSearchParams({
          action: 'query',
          list: 'recentchanges',
          rcnamespace: '0',
          rctype: 'edit|new',
          rcprop: 'title|comment|timestamp|sizes',
          rcshow: '!bot|!minor|!redirect',
          rclimit: '25',
          format: 'json',
          formatversion: '2',
          origin: '*',
        }).toString(),
      { signal }
    ),
  ]);

  if (!featuredRes.ok) {
    throw new Error(`Wikipedia feed unavailable (HTTP ${featuredRes.status})`);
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

  const feedJson = (await featuredRes.json()) as {
    tfa?: RestArticle;
    mostread?: { articles?: RestArticle[] };
    news?: Array<{ links?: RestArticle[] }>;
    onthisday?: Array<{ pages?: RestArticle[] }>;
  };

  const toItem = (art: RestArticle): DynamicHomepageItem | null => {
    const title = (art.titles?.normalized || art.title || '').trim();
    const extract = (art.extract || art.description || '').trim();
    if (!title || EXCLUDED_TITLE_REGEX.test(title) || extract.length < 40) return null;
    const cat = inferCategoryFromText(`${title} ${art.description || ''} ${extract}`);
    const thumb = art.thumbnail?.source;
    const verifiedThumb = thumb && isAuthenticRealPhotoUrl(thumb) ? thumb : undefined;

    return {
      slug: encodeWikiSlug(title),
      wikiTitle: title,
      title,
      excerpt: extract,
      categoryId: cat.categoryId,
      categoryBadge: cat.categoryBadge,
      readTime: estimateReadTime(extract),
      updatedDate: feedDateLabel,
      timestamp: art.timestamp,
      viewsLabel: formatViews(art.views),
      heroImage: verifiedThumb,
      heroCaption: `${title}${art.description ? ` — ${art.description}` : ''}.`,
      diagramType: cat.diagramType,
    };
  };

  const featuredPool: DynamicHomepageItem[] = [];
  if (feedJson.tfa) {
    const tfaItem = toItem(feedJson.tfa);
    if (tfaItem) featuredPool.push(tfaItem);
  }
  for (const story of feedJson.news ?? []) {
    const first = story.links?.[0];
    const item = first ? toItem(first) : null;
    if (item) featuredPool.push(item);
  }
  for (const event of (feedJson.onthisday ?? []).slice(0, 6)) {
    const first = event.pages?.[0];
    const item = first ? toItem(first) : null;
    if (item) featuredPool.push(item);
  }

  const mostReadItems = (feedJson.mostread?.articles ?? [])
    .map(toItem)
    .filter((i): i is DynamicHomepageItem => Boolean(i));

  if (featuredPool.length === 0 && mostReadItems.length > 0) {
    featuredPool.push(mostReadItems[0]);
  }
  if (featuredPool.length === 0) {
    throw new Error('No live featured articles returned from Wikipedia.');
  }

  const featured = featuredPool[rotation % featuredPool.length];
  const used = new Set<string>([featured.title.toLowerCase()]);

  const trendingCandidates = mostReadItems.filter((i) => !used.has(i.title.toLowerCase()));
  const startIdx =
    trendingCandidates.length > 3 ? (rotation * 3) % Math.max(1, trendingCandidates.length - 2) : 0;
  const trending: DynamicHomepageItem[] = [];
  for (let i = 0; i < trendingCandidates.length && trending.length < 3; i++) {
    const cand = trendingCandidates[(startIdx + i) % trendingCandidates.length];
    if (!used.has(cand.title.toLowerCase())) {
      used.add(cand.title.toLowerCase());
      trending.push(cand);
    }
  }

  const popularTopics: DynamicPopularTopic[] = mostReadItems.slice(0, 5).map((item) => ({
    label: item.title,
    mobileLabel: shortenLabel(item.title, 18),
    slug: item.slug,
    wikiTitle: item.wikiTitle,
    viewsLabel: item.viewsLabel,
  }));

  const recentlyUpdated: DynamicHomepageItem[] = [];
  if (recentRes.ok) {
    const rcData = (await recentRes.json()) as {
      query?: {
        recentchanges?: Array<{
          title?: string;
          comment?: string;
          timestamp?: string;
          newlen?: number;
        }>;
      };
    };

    for (const rc of rcData.query?.recentchanges ?? []) {
      const title = (rc.title || '').trim();
      if (
        !title ||
        EXCLUDED_TITLE_REGEX.test(title) ||
        used.has(title.toLowerCase()) ||
        (rc.newlen ?? 0) < 4000
      ) {
        continue;
      }
      const cleanComment = (rc.comment || '')
        .replace(/\/\*[^*]*\*\//g, '')
        .replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanComment.length < 10 || /^(rv|revert|undo|undid)/i.test(cleanComment)) continue;

      used.add(title.toLowerCase());
      const cat = inferCategoryFromText(`${title} ${cleanComment}`);
      recentlyUpdated.push({
        slug: encodeWikiSlug(title),
        wikiTitle: title,
        title,
        excerpt: cleanComment,
        categoryId: cat.categoryId,
        categoryBadge: cat.categoryBadge,
        readTime: '8 min read',
        updatedDate: feedDateLabel,
        timestamp: rc.timestamp,
        heroCaption: title,
        diagramType: cat.diagramType,
        updateSummary: cleanComment.slice(0, 140),
        timeAgo: formatRelativeTime(rc.timestamp),
      });
      if (recentlyUpdated.length >= 4) break;
    }
  }

  return cleanDeduplicateHomepage({
    fetchedAt: new Date().toISOString(),
    feedDate: feedDateLabel,
    featured,
    popularTopics,
    trending,
    recentlyUpdated,
  });
}

export async function fetchHomepageFeed(options?: {
  force?: boolean;
  rotation?: number;
  signal?: AbortSignal;
}): Promise<HomepageFeedData> {
  const force = Boolean(options?.force);
  const rotation = options?.rotation ?? 0;

  try {
    const params = new URLSearchParams();
    if (force) params.set('force', '1');
    if (rotation > 0) params.set('rotation', String(rotation));

    const queryStr = params.toString();
    const res = await fetch(`/api/homepage${queryStr ? `?${queryStr}` : ''}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options?.signal,
    });

    if (res.ok) {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = (await res.json()) as HomepageFeedData;
        if (json?.featured && Array.isArray(json.trending)) {
          const cleaned = cleanDeduplicateHomepage(json);
          saveCachedHomepage(cleaned);
          return cleaned;
        }
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    // Fall through to direct Wikipedia fetch
  }

  // Fallback: direct CORS call to official Wikipedia APIs
  const direct = await fetchDirectlyFromWikipedia(rotation, options?.signal);
  saveCachedHomepage(direct);
  return direct;
}
