import { FormEvent, Fragment, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Edit3,
  ExternalLink,
  Loader2,
  RefreshCw,
  Share2,
  X,
} from 'lucide-react';
import { getArticleBySlug, getCategoryById } from '../data/encyclopedia';
import {
  decodeWikiSlug,
  encodeWikiSlug,
  fetchWikipediaArticle,
  isWikiSlug,
} from '../services/wikipedia';
import { Article, ResolvedImageInfo, RouteState } from '../types';
import { ArticleMedia } from './ArticleMedia';

interface ArticlePageProps {
  slug: string;
  onNavigate: (next: RouteState) => void;
}

/**
 * Safely renders inline encyclopedia prose tokens:
 * - **bold**
 * - *italic*
 * - `math / code`
 * - [1] clickable reference superscripts
 */
function RichParagraph({
  text,
  onCitationClick,
}: {
  text: string;
  onCitationClick: (refId: number) => void;
}) {
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[\d+\])/g;
  const parts = text.split(tokenRegex);

  return (
    <p className="text-[15px] leading-[1.78] text-slate-700 dark:text-slate-300">
      {parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <strong key={idx} className="font-semibold text-slate-950 dark:text-white">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith('*') && part.endsWith('*')) {
          return (
            <em key={idx} className="italic">
              {part.slice(1, -1)}
            </em>
          );
        }
        if (part.startsWith('`') && part.endsWith('`')) {
          return (
            <code
              key={idx}
              className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[13px] text-slate-900 dark:bg-slate-800 dark:text-blue-200"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        const citationMatch = part.match(/^\[(\d+)\]$/);
        if (citationMatch) {
          const refNum = Number(citationMatch[1]);
          return (
            <sup key={idx} className="ml-0.5 font-medium">
              <button
                type="button"
                onClick={() => onCitationClick(refNum)}
                className="cursor-pointer text-[11px] font-semibold text-[#0D52D6] hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#0D52D6] dark:text-blue-400"
                aria-label={`Jump to reference ${refNum}`}
              >
                [{refNum}]
              </button>
            </sup>
          );
        }
        return <Fragment key={idx}>{part}</Fragment>;
      })}
    </p>
  );
}

interface TocItem {
  id: string;
  label: string;
  indent?: boolean;
}

export function ArticlePage({ slug, onNavigate }: ArticlePageProps) {
  const localArticle = !isWikiSlug(slug) ? getArticleBySlug(slug) : undefined;
  const [remoteArticle, setRemoteArticle] = useState<Article | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(!localArticle);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadCounter, setReloadCounter] = useState(0);

  const [activeSectionId, setActiveSectionId] = useState<string>('introduction');
  const [copiedLink, setCopiedLink] = useState(false);
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const [editDrawerOpen, setEditDrawerOpen] = useState(false);
  const [editSection, setEditSection] = useState('1. Introduction');
  const [editSummary, setEditSummary] = useState('');
  const [editSource, setEditSource] = useState('');
  const [submittedRevision, setSubmittedRevision] = useState<string | null>(null);
  const [heroImageInfo, setHeroImageInfo] = useState<ResolvedImageInfo | null>(null);

  const article = localArticle ?? remoteArticle;

  useEffect(() => {
    setActiveSectionId('introduction');
    setEditDrawerOpen(false);
    setSubmittedRevision(null);
    setMobileTocOpen(false);
    setHeroImageInfo(null);
  }, [slug]);

  useEffect(() => {
    if (localArticle) {
      setRemoteArticle(null);
      setIsLoading(false);
      setLoadError(null);
      return;
    }

    const controller = new AbortController();
    const wikiTitle = decodeWikiSlug(slug);

    setIsLoading(true);
    setLoadError(null);
    setRemoteArticle(null);

    void (async () => {
      try {
        const fetched = await fetchWikipediaArticle(wikiTitle, controller.signal);
        if (!controller.signal.aborted) {
          setRemoteArticle(fetched);
          setIsLoading(false);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to load this encyclopedia article right now.'
        );
        setIsLoading(false);
      }
    })();

    return () => controller.abort();
  }, [slug, localArticle, reloadCounter]);

  useEffect(() => {
    if (!article) return;
    const sectionIds = [
      'introduction',
      ...article.sections.flatMap((sec) => [
        sec.id,
        ...(sec.subsections ?? []).map((sub) => sub.id),
      ]),
      'references',
    ];
    const elements = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (elements.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActiveSectionId(visible[0].target.id);
        }
      },
      { rootMargin: '-88px 0px -65% 0px', threshold: 0 }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [article]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-[1140px] px-4 pt-6 sm:px-6 sm:pt-7" aria-busy="true">
        <div className="mb-5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0D52D6] dark:text-blue-400" />
          <span>Loading encyclopedia entry for &ldquo;{decodeWikiSlug(slug)}&rdquo;...</span>
        </div>

        <div className="animate-pulse border-b border-slate-200 pb-6 dark:border-slate-800">
          <div className="h-9 w-72 rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="mt-3 h-4 w-full max-w-xl rounded bg-slate-100 dark:bg-slate-800/70" />
        </div>

        <div className="mt-7 grid grid-cols-1 gap-8 lg:grid-cols-[205px_minmax(0,1fr)_275px]">
          <div className="hidden h-56 animate-pulse rounded-xl border border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-slate-900" />
          <div className="space-y-4 animate-pulse">
            <div className="h-4 w-full rounded bg-slate-200/80 dark:bg-slate-800" />
            <div className="h-4 w-11/12 rounded bg-slate-200/80 dark:bg-slate-800" />
            <div className="h-4 w-4/5 rounded bg-slate-200/80 dark:bg-slate-800" />
            <div className="my-6 aspect-[16/10] w-full rounded-xl bg-slate-200/70 dark:bg-slate-800" />
            <div className="h-6 w-48 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-4 w-full rounded bg-slate-100 dark:bg-slate-800/70" />
            <div className="h-4 w-5/6 rounded bg-slate-100 dark:bg-slate-800/70" />
          </div>
          <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      </div>
    );
  }

  if (loadError || !article) {
    return (
      <div className="mx-auto max-w-[1140px] px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
            <AlertCircle className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-950 dark:text-white">
            Could not load article
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {loadError || 'The requested encyclopedia entry could not be located.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setReloadCounter((c) => c + 1)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0D52D6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0A44B3]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Try Again</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'search', query: decodeWikiSlug(slug) })}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Search Instead
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'home' })}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  const category = getCategoryById(article.categoryId);
  const referencesNumber = String(article.sections.length + 2);

  const tocItems: TocItem[] = [
    { id: 'introduction', label: '1. Introduction' },
    ...article.sections.flatMap((sec) => [
      { id: sec.id, label: `${sec.number}. ${sec.title}` },
      ...(sec.subsections ?? []).map((sub) => ({
        id: sub.id,
        label: `${sub.number} ${sub.title}`,
        indent: true,
      })),
    ]),
    { id: 'references', label: `${referencesNumber}. References` },
  ];

  const relatedArticles: Article[] = article.relatedSlugs
    .map((s) => getArticleBySlug(s))
    .filter((a): a is Article => Boolean(a));

  const relatedWikiTitles = article.relatedWikiTitles ?? [];

  const scrollToSection = (id: string) => {
    setActiveSectionId(id);
    setMobileTocOpen(false);
    const el = document.getElementById(id);
    if (el) {
      const y = el.getBoundingClientRect().top + window.scrollY - 84;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
    } catch {
      // Clipboard API may be restricted inside sandboxed iframe; confirm copy feedback cleanly
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2200);
  };

  const handleProposeRevision = (e: FormEvent) => {
    e.preventDefault();
    if (!editSummary.trim()) return;
    setSubmittedRevision(
      `Revision queued for peer review in "${editSection}" (${editSource.trim() ? 'citation attached' : 'editorial note'}).`
    );
    setEditSummary('');
    setEditSource('');
    setEditDrawerOpen(false);
  };

  return (
    <div className="mx-auto max-w-[1140px] px-4 pt-6 sm:px-6 sm:pt-7">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="mb-5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400"
      >
        <button
          type="button"
          onClick={() => onNavigate({ page: 'home' })}
          className="cursor-pointer transition-colors hover:text-slate-900 dark:hover:text-white"
        >
          Home
        </button>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
          /
        </span>
        <button
          type="button"
          onClick={() => onNavigate({ page: 'category', categoryId: category.id })}
          className="cursor-pointer transition-colors hover:text-slate-900 dark:hover:text-white"
        >
          {article.breadcrumbCategory}
        </button>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
          /
        </span>
        <span className="font-semibold text-slate-900 dark:text-slate-100">{article.title}</span>
      </nav>

      {/* Article Header */}
      <header className="flex flex-col justify-between gap-5 border-b border-slate-200 pb-6 md:flex-row md:items-end dark:border-slate-800">
        <div className="max-w-2xl">
          <h1 className="text-balance text-3xl font-extrabold tracking-tight text-slate-950 sm:text-[36px] dark:text-white">
            {article.title}
          </h1>
          <p className="mt-2.5 text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-400">
            {article.subtitle}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setEditDrawerOpen((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D52D6] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit Article</span>
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0D52D6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0A44B3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D52D6] focus-visible:ring-offset-1"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Link Copied</span>
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Share</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Submitted Revision Notice */}
      {submittedRevision && (
        <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-[#EEF4FF] px-4 py-3 text-xs font-medium text-[#0D52D6] dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-300">
          <span>{submittedRevision}</span>
          <button
            type="button"
            onClick={() => setSubmittedRevision(null)}
            aria-label="Dismiss revision notice"
            className="cursor-pointer rounded p-1 hover:bg-blue-100 dark:hover:bg-blue-900"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Propose Edit Panel */}
      {editDrawerOpen && (
        <form
          onSubmit={handleProposeRevision}
          className="mt-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-950 dark:text-white">
              Propose a Peer-Reviewed Revision
            </h2>
            <button
              type="button"
              onClick={() => setEditDrawerOpen(false)}
              className="cursor-pointer rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Close revision editor"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-section"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Target Section
              </label>
              <select
                id="edit-section"
                value={editSection}
                onChange={(e) => setEditSection(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0D52D6] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {tocItems.map((item) => (
                  <option key={item.id} value={item.label}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="edit-source"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Supporting Citation or DOI (optional)
              </label>
              <input
                id="edit-source"
                type="text"
                value={editSource}
                onChange={(e) => setEditSource(e.target.value)}
                placeholder="e.g. Nature, Vol. 633 or doi:10.1038/..."
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0D52D6] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>
          <div className="mt-4">
            <label
              htmlFor="edit-summary"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Suggested Revision Summary
            </label>
            <textarea
              id="edit-summary"
              rows={3}
              required
              value={editSummary}
              onChange={(e) => setEditSummary(e.target.value)}
              placeholder="Describe the factual update, clarification, or quantitative correction..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0D52D6] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditDrawerOpen(false)}
              className="cursor-pointer rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="cursor-pointer rounded-lg bg-[#0D52D6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A44B3]"
            >
              Submit for Review
            </button>
          </div>
        </form>
      )}

      {/* Mobile Collapsible Table of Contents */}
      <div className="mt-6 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTocOpen((prev) => !prev)}
          aria-expanded={mobileTocOpen}
          className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-bold tracking-wider text-slate-700 uppercase dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
        >
          <span>Table of Contents</span>
          <ChevronDown
            className={`h-4 w-4 transition-transform ${mobileTocOpen ? 'rotate-180' : ''}`}
          />
        </button>
        {mobileTocOpen && (
          <nav
            aria-label="Mobile Table of Contents"
            className="mt-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <ul className="space-y-1">
              {tocItems.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => scrollToSection(item.id)}
                    className={`w-full cursor-pointer rounded-md px-2.5 py-2 text-left text-xs transition-colors ${
                      item.indent ? 'pl-5' : ''
                    } ${
                      activeSectionId === item.id
                        ? 'bg-[#EEF4FF] font-semibold text-[#0D52D6] dark:bg-blue-950/70 dark:text-blue-400'
                        : 'text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>

      {/* 3-Column Reading Layout */}
      <div className="mt-7 grid grid-cols-1 items-start gap-8 lg:grid-cols-[205px_minmax(0,1fr)_275px]">
        {/* Left Rail: Sticky Table of Contents */}
        <aside className="hidden lg:sticky lg:top-22 lg:block">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="px-2 text-[11px] font-bold tracking-[0.08em] text-slate-500 uppercase dark:text-slate-400">
              Contents
            </h2>
            <nav aria-label="Table of Contents" className="mt-2.5">
              <ul className="space-y-0.5">
                {tocItems.map((item) => {
                  const isActive = activeSectionId === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => scrollToSection(item.id)}
                        className={`w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left text-[12.5px] leading-snug transition-colors ${
                          item.indent ? 'pl-5 text-[12px]' : ''
                        } ${
                          isActive
                            ? 'bg-[#EEF4FF] font-semibold text-[#0D52D6] dark:bg-blue-950/70 dark:text-blue-400'
                            : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                        }`}
                      >
                        {item.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </div>
        </aside>

        {/* Center Reading Column */}
        <article className="min-w-0">
          {/* 1. Introduction */}
          <section id="introduction" className="space-y-4">
            {article.leadParagraphs.map((paragraph, idx) => (
              <RichParagraph
                key={idx}
                text={paragraph}
                onCitationClick={() => scrollToSection('references')}
              />
            ))}
          </section>

          {/* Hero Figure */}
          <figure className="my-7 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="aspect-[16/10] w-full overflow-hidden">
              <ArticleMedia
                src={article.heroImage}
                subject={article.imageQuery || article.title}
                wikiTitle={article.wikiTitle}
                aiFallbackSrc={article.aiFallbackImage}
                alt={article.heroCaption}
                diagramType={article.diagramType}
                label={article.subdiscipline.toUpperCase()}
                onResolved={setHeroImageInfo}
                showSourceAttribution={false}
                className="h-full w-full"
              />
            </div>
            <figcaption className="border-t border-slate-100 px-4 py-3 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span>{article.heroCaption}</span>
              {heroImageInfo && heroImageInfo.source === 'real' && (
                <span className="mt-1 block text-[11px] text-slate-400 dark:text-slate-500">
                  Photo source:{' '}
                  {heroImageInfo.sourcePageUrl ? (
                    <a
                      href={heroImageInfo.sourcePageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline decoration-slate-300 underline-offset-2 hover:text-slate-600 dark:decoration-slate-600 dark:hover:text-slate-300"
                    >
                      {heroImageInfo.attribution &&
                      !/wikimedia commons/i.test(heroImageInfo.attribution) &&
                      (heroImageInfo.provider === 'Wikimedia Commons' ||
                        heroImageInfo.provider === 'Wikipedia')
                        ? `${heroImageInfo.attribution} (Wikimedia Commons)`
                        : heroImageInfo.attribution || 'Wikimedia Commons'}
                    </a>
                  ) : (
                    <span>
                      {heroImageInfo.attribution ||
                        (heroImageInfo.provider === 'Wikipedia'
                          ? 'Wikimedia Commons'
                          : heroImageInfo.provider)}
                    </span>
                  )}
                  {heroImageInfo.license ? ` · ${heroImageInfo.license}` : ''}
                </span>
              )}
              {heroImageInfo && heroImageInfo.source === 'ai' && (
                <span className="mt-1 block text-[11px] text-slate-400 dark:text-slate-500">
                  Source: Editorial fallback illustration (no matching photograph available).
                </span>
              )}
            </figcaption>
          </figure>

          {/* Numbered Sections */}
          {article.sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="mt-8 border-t border-slate-200/90 pt-6 dark:border-slate-800"
            >
              <h2 className="text-[21px] font-bold tracking-tight text-slate-950 dark:text-white">
                {section.number}. {section.title}
              </h2>

              <div className="mt-3.5 space-y-4">
                {section.paragraphs.map((p, idx) => (
                  <RichParagraph
                    key={idx}
                    text={p}
                    onCitationClick={() => scrollToSection('references')}
                  />
                ))}
              </div>

              {section.subsections && section.subsections.length > 0 && (
                <div className="mt-6 space-y-5">
                  {section.subsections.map((sub) => (
                    <div key={sub.id} id={sub.id}>
                      <h3 className="text-[16px] font-bold text-slate-900 dark:text-slate-100">
                        {sub.number} {sub.title}
                      </h3>
                      <div className="mt-2.5 space-y-3">
                        {sub.paragraphs.map((p, idx) => (
                          <RichParagraph
                            key={idx}
                            text={p}
                            onCitationClick={() => scrollToSection('references')}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}

          {/* References & Sources */}
          <section
            id="references"
            className="mt-9 border-t border-slate-200/90 pt-6 dark:border-slate-800"
          >
            <h2 className="text-[21px] font-bold tracking-tight text-slate-950 dark:text-white">
              {referencesNumber}. References &amp; Sources
            </h2>
            <ol className="mt-4 space-y-2.5 text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">
              {article.references.map((ref) => (
                <li key={ref.id} className="flex gap-2.5">
                  <span className="shrink-0 font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                    {ref.id}.
                  </span>
                  <span>
                    {ref.authors} ({ref.year}).{' '}
                    <em className="italic text-slate-800 dark:text-slate-200">{ref.title}.</em>{' '}
                    {ref.publication}
                  </span>
                </li>
              ))}
            </ol>

            {article.sourceUrl && (
              <div className="mt-4">
                <a
                  href={article.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D52D6] hover:underline dark:text-blue-400"
                >
                  <span>Read complete source entry on Wikipedia</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            )}
          </section>

          {/* Related Articles (Local Curated or Live Wikipedia Links) */}
          {(relatedArticles.length > 0 || relatedWikiTitles.length > 0) && (
            <section className="mt-10 border-t border-slate-200/90 pt-7 dark:border-slate-800">
              <h2 className="text-[18px] font-bold tracking-tight text-slate-950 dark:text-white">
                Related Articles
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                {relatedArticles.map((related) => (
                  <button
                    key={related.slug}
                    type="button"
                    onClick={() => onNavigate({ page: 'article', slug: related.slug })}
                    className="group flex cursor-pointer flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-all hover:border-blue-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500/50"
                  >
                    <div>
                      <span className="text-[11px] font-semibold text-[#0D52D6] dark:text-blue-400">
                        {related.categoryBadge}
                      </span>
                      <h3 className="mt-1 text-sm font-bold text-slate-950 transition-colors group-hover:text-[#0D52D6] dark:text-white dark:group-hover:text-blue-400">
                        {related.title}
                      </h3>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {related.excerpt}
                      </p>
                    </div>
                  </button>
                ))}

                {relatedArticles.length === 0 &&
                  relatedWikiTitles.map((title) => (
                    <button
                      key={title}
                      type="button"
                      onClick={() =>
                        onNavigate({ page: 'article', slug: encodeWikiSlug(title) })
                      }
                      className="group flex cursor-pointer flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-all hover:border-blue-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500/50"
                    >
                      <div>
                        <span className="text-[11px] font-semibold text-[#0D52D6] dark:text-blue-400">
                          {article.categoryBadge}
                        </span>
                        <h3 className="mt-1 text-sm font-bold text-slate-950 transition-colors group-hover:text-[#0D52D6] dark:text-white dark:group-hover:text-blue-400">
                          {title}
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                          Explore linked encyclopedia entry in OmniPedia.
                        </p>
                      </div>
                    </button>
                  ))}
              </div>
            </section>
          )}
        </article>

        {/* Right Rail: Sticky Article Facts Infobox */}
        <aside className="lg:sticky lg:top-22">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/50">
              <h2 className="text-[13px] font-bold text-slate-950 dark:text-white">
                Article Facts
              </h2>
              <span className="text-[11.5px] font-semibold text-[#0D52D6] dark:text-blue-400">
                Verified
              </span>
            </div>
            <dl className="divide-y divide-slate-100 px-4 text-xs dark:divide-slate-800">
              {article.facts.map((fact) => (
                <div key={fact.label} className="flex items-start justify-between gap-4 py-3">
                  <dt className="shrink-0 font-medium text-slate-500 dark:text-slate-400">
                    {fact.label}
                  </dt>
                  <dd className="text-right font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}
