import { Article, ArticleSection, ArticleSubsection, CategoryId } from '../types';
import { isAuthenticRealPhotoUrl } from './imageResolver';

const WIKIPEDIA_API_BASE = 'https://en.wikipedia.org/w/api.php';
const WIKI_SLUG_PREFIX = 'wiki:';

export interface SearchResultItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  categoryId: CategoryId;
  categoryBadge: string;
  readTime: string;
  updatedDate: string;
  source: 'omnipedia' | 'wikipedia';
  wikiTitle?: string;
  wikiUrl?: string;
}

interface MediaWikiCategory {
  title: string;
}

interface MediaWikiLink {
  title: string;
}

interface MediaWikiPage {
  pageid?: number;
  missing?: boolean;
  index?: number;
  title: string;
  description?: string;
  extract?: string;
  touched?: string;
  length?: number;
  fullurl?: string;
  lastrevid?: number;
  pageimage?: string;
  thumbnail?: {
    source: string;
    width: number;
    height: number;
  };
  categories?: MediaWikiCategory[];
  links?: MediaWikiLink[];
}

interface MediaWikiQueryResponse {
  query?: {
    pages?: MediaWikiPage[];
  };
  error?: {
    code?: string;
    info?: string;
  };
}

export function isWikiSlug(slug: string): boolean {
  return slug.startsWith(WIKI_SLUG_PREFIX);
}

export function encodeWikiSlug(title: string): string {
  return `${WIKI_SLUG_PREFIX}${title}`;
}

export function decodeWikiSlug(slug: string): string {
  return slug.startsWith(WIKI_SLUG_PREFIX) ? slug.slice(WIKI_SLUG_PREFIX.length) : slug;
}

function formatWikiDate(isoDate?: string): string {
  if (!isoDate) return 'Recently updated';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Recently updated';
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function estimateReadTime(byteLength?: number, extractText?: string): string {
  if (byteLength && byteLength > 0) {
    // Approximate readable prose words from MediaWiki wikitext byte length
    const approxWords = Math.max(350, Math.round(byteLength / 18));
    const minutes = Math.max(3, Math.min(35, Math.round(approxWords / 220)));
    return `${minutes} min read`;
  }
  if (extractText) {
    const words = extractText.split(/\s+/).filter(Boolean).length;
    const minutes = Math.max(3, Math.round(words / 200));
    return `${minutes} min read`;
  }
  return '6 min read';
}

function inferCategory(
  title: string,
  description: string,
  extract: string,
  categories?: MediaWikiCategory[]
): { categoryId: CategoryId; categoryBadge: string; subdiscipline: string } {
  const combined = [
    title,
    description,
    extract.slice(0, 400),
    ...(categories ?? []).map((c) => c.title),
  ]
    .join(' ')
    .toLowerCase();

  if (
    /\b(planet|galaxy|star|telescope|astronomy|spaceflight|solar system|cosmos|nebula|moon|mars|exoplanet|astrophysics|orbit|nasa)\b/.test(
      combined
    )
  ) {
    return { categoryId: 'space', categoryBadge: 'Space', subdiscipline: 'Astronomy' };
  }

  if (
    /\b(country|republic|continent|ocean|river|mountain|city|capital|geography|state in|sovereign|peninsula|island|earth|tectonic|climate|subcontinent)\b/.test(
      combined
    )
  ) {
    return { categoryId: 'geography', categoryBadge: 'Geography', subdiscipline: 'World Geography' };
  }

  if (
    /\b(theorem|mathematics|algebra|calculus|geometry|prime number|equation|topology|statistics|probability|number theory|polynomial)\b/.test(
      combined
    )
  ) {
    return { categoryId: 'mathematics', categoryBadge: 'Mathematics', subdiscipline: 'Mathematics' };
  }

  if (
    /\b(computer|software|algorithm|internet|artificial intelligence|engineering|semiconductor|electronics|programming|network|technology|processor|robot)\b/.test(
      combined
    )
  ) {
    return { categoryId: 'technology', categoryBadge: 'Technology', subdiscipline: 'Computing & Engineering' };
  }

  if (
    /\b(photosynthesis|biology|species|plant|animal|ecosystem|forest|evolution|cell|organism|botany|zoology|mammal|bird|marine|ecology|chlorophyll)\b/.test(
      combined
    )
  ) {
    return { categoryId: 'nature', categoryBadge: 'Nature', subdiscipline: 'Life Sciences' };
  }

  if (
    /\b(physics|physicist|chemistry|chemist|quantum|relativity|atom|molecule|element|energy|gravity|genetics|dna|scientific|medicine|nobel prize in physics|nobel prize in chemistry)\b/.test(
      combined
    )
  ) {
    return { categoryId: 'science', categoryBadge: 'Science', subdiscipline: 'Natural Sciences' };
  }

  if (
    /\b(empire|ancient|century|war|revolution|dynasty|kingdom|historical|treaty|archaeology|medieval|civilization|colonial|independence)\b/.test(
      combined
    )
  ) {
    return { categoryId: 'history', categoryBadge: 'History', subdiscipline: 'World History' };
  }

  if (
    /\b(art|music|literature|novel|film|architecture|philosophy|language|religion|culture|poetry|painting|theatre|cinema|museum)\b/.test(
      combined
    )
  ) {
    return { categoryId: 'culture', categoryBadge: 'Culture', subdiscipline: 'Arts & Humanities' };
  }

  return { categoryId: 'science', categoryBadge: 'Encyclopedia', subdiscipline: 'General Knowledge' };
}

function chooseDiagramType(categoryId: CategoryId): Article['diagramType'] {
  switch (categoryId) {
    case 'space':
      return 'orbit';
    case 'science':
      return 'wave';
    case 'technology':
      return 'network';
    case 'history':
      return 'gear';
    case 'geography':
      return 'tectonics';
    case 'mathematics':
      return 'zeta';
    case 'nature':
      return 'ecology';
    case 'culture':
      return 'civic';
  }
}

export async function searchWikipedia(
  query: string,
  signal?: AbortSignal
): Promise<SearchResultItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: trimmed,
    gsrlimit: '12',
    gsrnamespace: '0',
    prop: 'extracts|description|info|categories',
    exintro: '1',
    explaintext: '1',
    exsentences: '2',
    exlimit: 'max',
    clshow: '!hidden',
    cllimit: '5',
    inprop: 'url',
    format: 'json',
    formatversion: '2',
    origin: '*',
  });

  const response = await fetch(`${WIKIPEDIA_API_BASE}?${params.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Wikipedia search failed (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as MediaWikiQueryResponse;
  if (data.error) {
    throw new Error(data.error.info || 'Wikipedia API returned an error.');
  }

  const pages = data.query?.pages ?? [];
  if (pages.length === 0) return [];

  // Preserve Wikipedia relevance ranking
  const sorted = [...pages].sort((a, b) => (a.index ?? 999) - (b.index ?? 999));

  return sorted
    .filter((p) => !p.missing && Boolean(p.title))
    .map((page) => {
      const cleanExtract = (page.extract ?? '').replace(/\s+/g, ' ').trim();
      const shortDesc = (page.description ?? '').trim();
      const summaryText = cleanExtract || shortDesc || `Encyclopedia article about ${page.title}.`;
      const { categoryId, categoryBadge } = inferCategory(
        page.title,
        shortDesc,
        cleanExtract,
        page.categories
      );

      return {
        id: `wiki-${page.pageid ?? page.title}`,
        slug: encodeWikiSlug(page.title),
        title: page.title,
        description: summaryText,
        categoryId,
        categoryBadge,
        readTime: estimateReadTime(page.length, cleanExtract),
        updatedDate: formatWikiDate(page.touched),
        source: 'wikipedia',
        wikiTitle: page.title,
        wikiUrl: page.fullurl,
      };
    });
}

const SKIPPED_SECTION_TITLES = new Set([
  'see also',
  'references',
  'external links',
  'further reading',
  'notes',
  'bibliography',
  'sources',
  'citations',
  'explanatory notes',
  'footnotes',
  'gallery',
]);

function slugifyHeading(text: string, fallbackIndex: number): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || `section-${fallbackIndex}`;
}

function parseMediaWikiExtract(rawExtract: string): {
  leadParagraphs: string[];
  sections: ArticleSection[];
} {
  const lines = rawExtract.split('\n');
  const leadParagraphs: string[] = [];
  const rawSections: {
    title: string;
    paragraphs: string[];
    subsections: { title: string; paragraphs: string[] }[];
  }[] = [];

  let currentSection: {
    title: string;
    paragraphs: string[];
    subsections: { title: string; paragraphs: string[] }[];
  } | null = null;
  let currentSub: { title: string; paragraphs: string[] } | null = null;
  let skippingSection = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Level-2 heading: == Title ==
    const h2Match = line.match(/^==\s*([^=]+?)\s*==$/);
    if (h2Match) {
      const heading = h2Match[1].trim();
      if (SKIPPED_SECTION_TITLES.has(heading.toLowerCase())) {
        skippingSection = true;
        currentSection = null;
        currentSub = null;
        continue;
      }
      skippingSection = false;
      currentSection = { title: heading, paragraphs: [], subsections: [] };
      currentSub = null;
      rawSections.push(currentSection);
      continue;
    }

    // Level-3 heading: === Title ===
    const h3Match = line.match(/^===\s*([^=]+?)\s*===$/);
    if (h3Match) {
      if (skippingSection || !currentSection) continue;
      const subHeading = h3Match[1].trim();
      currentSub = { title: subHeading, paragraphs: [] };
      currentSection.subsections.push(currentSub);
      continue;
    }

    // Level-4+ heading: ==== Title ====
    const h4Match = line.match(/^={4,}\s*([^=]+?)\s*={4,}$/);
    if (h4Match) {
      continue;
    }

    if (skippingSection) continue;

    if (!currentSection) {
      if (leadParagraphs.length < 3) {
        leadParagraphs.push(line);
      }
    } else if (currentSub) {
      if (currentSub.paragraphs.length < 3) {
        currentSub.paragraphs.push(line);
      }
    } else {
      if (currentSection.paragraphs.length < 4) {
        currentSection.paragraphs.push(line);
      }
    }
  }

  // Filter out empty sections and cap at 7 main sections for comfortable encyclopedia reading
  const nonEmptySections = rawSections
    .map((sec) => ({
      ...sec,
      subsections: sec.subsections.filter((sub) => sub.paragraphs.length > 0).slice(0, 4),
    }))
    .filter((sec) => sec.paragraphs.length > 0 || sec.subsections.length > 0)
    .slice(0, 7);

  const usedIds = new Set<string>(['introduction', 'references']);
  const makeUniqueId = (base: string, idx: number) => {
    let candidate = slugifyHeading(base, idx);
    let counter = 2;
    while (usedIds.has(candidate)) {
      candidate = `${slugifyHeading(base, idx)}-${counter++}`;
    }
    usedIds.add(candidate);
    return candidate;
  };

  const sections: ArticleSection[] = nonEmptySections.map((sec, idx) => {
    const secNumber = String(idx + 2);
    const subsections: ArticleSubsection[] | undefined =
      sec.subsections.length > 0
        ? sec.subsections.map((sub, subIdx) => ({
            id: makeUniqueId(`${sec.title}-${sub.title}`, subIdx + 1),
            number: `${secNumber}.${subIdx + 1}`,
            title: sub.title,
            paragraphs: sub.paragraphs,
          }))
        : undefined;

    return {
      id: makeUniqueId(sec.title, idx + 2),
      number: secNumber,
      title: sec.title,
      paragraphs: sec.paragraphs,
      subsections,
    };
  });

  return { leadParagraphs, sections };
}

export async function fetchWikipediaArticle(
  title: string,
  signal?: AbortSignal
): Promise<Article> {
  const cleanTitle = title.trim();
  if (!cleanTitle) {
    throw new Error('No article title specified.');
  }

  const params = new URLSearchParams({
    action: 'query',
    titles: cleanTitle,
    redirects: '1',
    prop: 'extracts|pageimages|description|info|categories|links',
    explaintext: '1',
    piprop: 'thumbnail|name',
    pithumbsize: '1280',
    clshow: '!hidden',
    cllimit: '8',
    plnamespace: '0',
    pllimit: '10',
    inprop: 'url',
    format: 'json',
    formatversion: '2',
    origin: '*',
  });

  const response = await fetch(`${WIKIPEDIA_API_BASE}?${params.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Unable to load article from Wikipedia (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as MediaWikiQueryResponse;
  if (data.error) {
    throw new Error(data.error.info || 'Wikipedia API returned an error.');
  }

  const page = data.query?.pages?.[0];
  if (!page || page.missing) {
    throw new Error(`Article "${cleanTitle}" could not be found.`);
  }

  const rawExtract = (page.extract ?? '').trim();
  const { leadParagraphs, sections } = parseMediaWikiExtract(rawExtract);
  const effectiveLead =
    leadParagraphs.length > 0
      ? leadParagraphs
      : [page.description || `${page.title} is an encyclopedia topic indexed in Wikipedia.`];

  const shortDesc = (page.description ?? '').trim();
  const { categoryId, categoryBadge, subdiscipline } = inferCategory(
    page.title,
    shortDesc,
    rawExtract,
    page.categories
  );

  const updatedDate = formatWikiDate(page.touched);
  const readTime = estimateReadTime(page.length, rawExtract);
  const wordEstimate = rawExtract ? rawExtract.split(/\s+/).filter(Boolean).length : 0;

  const relatedWikiTitles = (page.links ?? [])
    .map((l) => l.title)
    .filter(
      (t) =>
        Boolean(t) &&
        t.toLowerCase() !== page.title.toLowerCase() &&
        !t.includes('(disambiguation)') &&
        !t.startsWith('List of ')
    )
    .slice(0, 3);

  const firstSentence = effectiveLead[0]?.split(/(?<=[.!?])\s+/)[0] ?? shortDesc;
  const subtitle = shortDesc
    ? shortDesc.charAt(0).toUpperCase() + shortDesc.slice(1)
    : firstSentence;

  const canonicalUrl =
    page.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`;

  const verifiedThumb =
    page.thumbnail?.source &&
    isAuthenticRealPhotoUrl(page.pageimage || page.thumbnail.source) &&
    isAuthenticRealPhotoUrl(page.thumbnail.source) &&
    page.thumbnail.width >= 480 &&
    page.thumbnail.height >= 300
      ? page.thumbnail.source
      : undefined;

  return {
    slug: encodeWikiSlug(page.title),
    title: page.title,
    subtitle,
    excerpt: effectiveLead[0] ?? subtitle,
    categoryId,
    categoryBadge,
    breadcrumbCategory: categoryBadge,
    subdiscipline,
    readTime,
    updatedDate,
    heroImage: verifiedThumb,
    wikiTitle: page.title,
    imageQuery: page.title,
    heroCaption: `${page.title} — ${shortDesc || `${subdiscipline} reference photograph`}.`,
    diagramType: chooseDiagramType(categoryId),
    leadParagraphs: effectiveLead,
    sections,
    facts: [
      { label: 'Topic', value: page.title },
      { label: 'Portal', value: categoryBadge },
      { label: 'Reading Time', value: readTime },
      ...(wordEstimate > 0
        ? [{ label: 'Extract Length', value: `${wordEstimate.toLocaleString()} words` }]
        : []),
      { label: 'Last Revised', value: updatedDate },
      { label: 'Source', value: 'Wikipedia (CC BY-SA 4.0)' },
    ],
    references: [
      {
        id: 1,
        authors: 'Wikipedia contributors',
        year: updatedDate.slice(-4) || '2026',
        title: page.title,
        publication: `Wikipedia, The Free Encyclopedia (${canonicalUrl}).`,
      },
    ],
    relatedSlugs: [],
    relatedWikiTitles,
    sourceUrl: canonicalUrl,
    tags: [page.title, categoryBadge, subdiscipline],
  };
}
