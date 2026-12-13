import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Loader2, RefreshCw, Search, WifiOff, X } from 'lucide-react';
import { CATEGORIES, searchArticles } from '../data/encyclopedia';
import {
  fetchHomepageFeed,
  formatRelativeTime,
  HOMEPAGE_REFRESH_INTERVAL_MS,
  loadCachedHomepage,
} from '../services/homepageFeed';
import { SearchResultItem, searchWikipedia } from '../services/wikipedia';
import { HomepageFeedData, RouteState } from '../types';
import { ArticleMedia } from './ArticleMedia';
import { CategoryIcon } from './CategoryIcon';

interface HomePageProps {
  onNavigate: (next: RouteState) => void;
}

export function HomePage({ onNavigate }: HomePageProps) {
  const [searchInput, setSearchInput] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [wikiMatches, setWikiMatches] = useState<SearchResultItem[]>([]);
  const [isSearchingWiki, setIsSearchingWiki] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // Dynamic homepage feed state — hydrated immediately from last successful cache
  const [feedData, setFeedData] = useState<HomepageFeedData | null>(() => loadCachedHomepage());
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(() => !loadCachedHomepage());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [offlineNotice, setOfflineNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [, setTimeTick] = useState(0);

  const feedAbortRef = useRef<AbortController | null>(null);
  const feedDataRef = useRef<HomepageFeedData | null>(feedData);
  const rotationRef = useRef(0);
  const lastSuccessfulFetchRef = useRef<number>(
    feedData?.fetchedAt ? Date.parse(feedData.fetchedAt) || 0 : 0
  );

  useEffect(() => {
    feedDataRef.current = feedData;
  }, [feedData]);

  const loadHomepage = useCallback(
    async (options?: { force?: boolean; incrementRotation?: boolean }) => {
      if (feedAbortRef.current) {
        feedAbortRef.current.abort();
      }
      const controller = new AbortController();
      feedAbortRef.current = controller;

      const hasExisting = Boolean(feedDataRef.current);
      if (hasExisting) {
        setIsRefreshing(true);
      } else {
        setIsInitialLoading(true);
      }
      setLoadError(null);

      if (options?.incrementRotation) {
        rotationRef.current += 1;
      }

      try {
        const fresh = await fetchHomepageFeed({
          force: Boolean(options?.force),
          rotation: rotationRef.current,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setFeedData(fresh);
        lastSuccessfulFetchRef.current = Date.now();
        setOfflineNotice(
          fresh.stale
            ? 'Showing the last saved edition while live encyclopedia servers reconnect.'
            : null
        );
        setLoadError(null);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || controller.signal.aborted) return;

        const cached = feedDataRef.current ?? loadCachedHomepage();
        if (cached) {
          setFeedData(cached);
          setOfflineNotice(
            'Unable to reach live updates right now. Showing the last successfully loaded content.'
          );
          setLoadError(null);
        } else {
          setLoadError(
            'Unable to load live encyclopedia content. Check your internet connection and try again.'
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsInitialLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    []
  );

  // Automatic fetch on homepage mount + 30-minute auto-refresh + focus/online recovery
  useEffect(() => {
    void loadHomepage({ force: false });

    const refreshInterval = window.setInterval(() => {
      void loadHomepage({ force: true, incrementRotation: true });
    }, HOMEPAGE_REFRESH_INTERVAL_MS);

    // Keep relative timestamps accurate every minute
    const clockInterval = window.setInterval(() => {
      setTimeTick((t) => t + 1);
    }, 60_000);

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastSuccessfulFetchRef.current >= HOMEPAGE_REFRESH_INTERVAL_MS
      ) {
        void loadHomepage({ force: true, incrementRotation: true });
      }
    };

    const handleOnline = () => {
      void loadHomepage({ force: true });
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      window.clearInterval(refreshInterval);
      window.clearInterval(clockInterval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      if (feedAbortRef.current) {
        feedAbortRef.current.abort();
      }
    };
  }, [loadHomepage]);

  const handleManualRefresh = () => {
    if (isRefreshing) return;
    void loadHomepage({ force: true, incrementRotation: true });
  };

  const featuredArticle = feedData?.featured ?? null;
  const trendingArticles = feedData?.trending ?? [];
  const recentlyUpdated = feedData?.recentlyUpdated ?? [];
  const popularTopics = feedData?.popularTopics ?? [];

  const featuredCategoryName = useMemo(() => {
    if (!featuredArticle) return 'Categories';
    return (
      CATEGORIES.find((c) => c.id === featuredArticle.categoryId)?.name ??
      featuredArticle.categoryBadge
    );
  }, [featuredArticle]);

  const trimmedInput = searchInput.trim();

  const localMatches: SearchResultItem[] = useMemo(() => {
    if (!trimmedInput) return [];
    return searchArticles(trimmedInput)
      .slice(0, 3)
      .map((article) => ({
        id: `local-${article.slug}`,
        slug: article.slug,
        title: article.title,
        description: article.excerpt,
        categoryId: article.categoryId,
        categoryBadge: article.categoryBadge,
        readTime: article.readTime,
        updatedDate: article.updatedDate,
        source: 'omnipedia',
      }));
  }, [trimmedInput]);

  useEffect(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }

    if (trimmedInput.length < 2) {
      setWikiMatches([]);
      setIsSearchingWiki(false);
      return;
    }

    setIsSearchingWiki(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const timer = window.setTimeout(async () => {
      try {
        const items = await searchWikipedia(trimmedInput, controller.signal);
        if (!controller.signal.aborted) {
          setWikiMatches(items.slice(0, 5));
          setIsSearchingWiki(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setWikiMatches([]);
          setIsSearchingWiki(false);
        }
      }
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedInput]);

  const dropdownResults: SearchResultItem[] = useMemo(() => {
    if (!trimmedInput) return [];
    const seen = new Set<string>();
    const merged: SearchResultItem[] = [];
    for (const item of [...localMatches, ...wikiMatches]) {
      const key = item.title.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }
    const qLower = trimmedInput.toLowerCase();
    const rankScore = (item: SearchResultItem): number => {
      const t = item.title.toLowerCase();
      if (t === qLower) return item.source === 'omnipedia' ? 100 : 95;
      if (t.startsWith(qLower)) return item.source === 'omnipedia' ? 80 : 75;
      if (t.includes(qLower)) return item.source === 'omnipedia' ? 60 : 55;
      return item.source === 'wikipedia' ? 35 : 25;
    };
    return merged.sort((a, b) => rankScore(b) - rankScore(a)).slice(0, 6);
  }, [trimmedInput, localMatches, wikiMatches]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setShowDropdown(false);
    onNavigate({ page: 'search', query: trimmedInput });
  };

  const handleClear = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setSearchInput('');
    setWikiMatches([]);
    setIsSearchingWiki(false);
    setShowDropdown(false);
  };

  return (
    <div>
      {/* Hero Section */}
      <section className="border-b border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900/70">
        <div className="mx-auto max-w-[1140px] px-4 py-10 sm:px-6 sm:py-16">
          <div className="mx-auto max-w-2xl text-left sm:text-center">
            <h1 className="text-balance text-[34px] font-extrabold leading-[1.12] tracking-[-0.025em] text-slate-950 sm:text-[42px] dark:text-white">
              Explore the World&apos;s Knowledge
            </h1>
            <p className="mt-3 text-[15px] text-slate-500 sm:text-[15.5px] dark:text-slate-400">
              Discover, learn and understand everything.
            </p>

            {/* Primary Search Bar */}
            <div className="relative mx-auto mt-6 max-w-[600px]">
              <form
                onSubmit={handleSubmit}
                className="flex items-center rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_2px_10px_rgba(15,23,42,0.04)] transition-all focus-within:border-[#0D52D6] focus-within:ring-2 focus-within:ring-[#0D52D6]/15 dark:border-slate-700 dark:bg-slate-900 dark:focus-within:border-blue-500"
              >
                <Search
                  className="ml-3 h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setShowDropdown(true);
                  }}
                  onFocus={() => setShowDropdown(true)}
                  onBlur={() => setTimeout(() => setShowDropdown(false), 180)}
                  placeholder="Search millions of topics..."
                  aria-label="Search encyclopedia topics"
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={handleClear}
                    aria-label="Clear search"
                    className="mr-1.5 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="submit"
                  className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg bg-[#0D52D6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0A44B3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D52D6] focus-visible:ring-offset-1 sm:px-5 sm:text-[13px]"
                >
                  <span className="sm:hidden">Go</span>
                  <span className="hidden sm:inline">Search</span>
                </button>
              </form>

              {/* Live Autocomplete Dropdown (Local + Wikipedia API) */}
              {showDropdown &&
                trimmedInput.length > 0 &&
                (dropdownResults.length > 0 || isSearchingWiki) && (
                  <div className="absolute right-0 left-0 z-30 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-lg dark:border-slate-700 dark:bg-slate-900">
                    {dropdownResults.length > 0 && (
                      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                        {dropdownResults.map((item) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setShowDropdown(false);
                                onNavigate({ page: 'article', slug: item.slug });
                              }}
                              className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {item.title}
                                </p>
                                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                  {item.description}
                                </p>
                              </div>
                              <span className="shrink-0 text-[11px] font-medium text-[#0D52D6] dark:text-blue-400">
                                {item.categoryBadge}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50">
                      {isSearchingWiki ? (
                        <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                          <Loader2 className="h-3 w-3 animate-spin text-[#0D52D6] dark:text-blue-400" />
                          <span>Searching Wikipedia...</span>
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">
                          Press Enter for full search results
                        </span>
                      )}
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setShowDropdown(false);
                          onNavigate({ page: 'search', query: trimmedInput });
                        }}
                        className="cursor-pointer font-semibold text-[#0D52D6] hover:underline dark:text-blue-400"
                      >
                        View all results
                      </button>
                    </div>
                  </div>
                )}
            </div>

            {/* Dynamic Popular Searches / Topics Row */}
            <div className="mt-4 flex min-h-[28px] flex-wrap items-center justify-start gap-2 sm:justify-center">
              <span className="hidden text-xs font-medium text-slate-400 sm:inline dark:text-slate-500">
                Popular:
              </span>
              {isInitialLoading && popularTopics.length === 0 ? (
                <>
                  {[88, 112, 96, 104, 84].map((w, idx) => (
                    <span
                      key={idx}
                      style={{ width: `${w}px` }}
                      className={`h-[26px] animate-pulse rounded-full bg-slate-100 dark:bg-slate-800 ${
                        idx >= 4 ? 'hidden sm:inline-block' : 'inline-block'
                      }`}
                    />
                  ))}
                </>
              ) : (
                popularTopics.map((topic, index) => (
                  <button
                    key={topic.slug}
                    type="button"
                    onClick={() => onNavigate({ page: 'article', slug: topic.slug })}
                    className={`cursor-pointer whitespace-nowrap rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/50 hover:text-[#0D52D6] dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:border-blue-500/60 dark:hover:text-blue-300 ${
                      index >= 4 ? 'hidden sm:inline-flex' : 'inline-flex'
                    }`}
                  >
                    <span className="sm:hidden">{topic.mobileLabel}</span>
                    <span className="hidden sm:inline">{topic.label}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Body */}
      <div className="mx-auto max-w-[1140px] space-y-12 px-4 pt-9 sm:px-6 sm:pt-11">
        {/* Offline / Cached Fallback Notice (only when upstream API is unavailable) */}
        {offlineNotice && (
          <div
            role="status"
            className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200/90 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 sm:flex-row sm:items-center dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <div className="flex items-center gap-2.5">
              <WifiOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{offlineNotice}</span>
            </div>
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 self-start whitespace-nowrap font-semibold text-amber-800 hover:underline disabled:opacity-60 sm:self-auto dark:text-amber-300"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Try again</span>
            </button>
          </div>
        )}

        {/* Featured Article */}
        <section aria-labelledby="featured-heading">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2
              id="featured-heading"
              className="text-[19px] font-bold tracking-tight text-slate-950 sm:text-[21px] dark:text-white"
            >
              Featured Article
            </h2>
            <div className="flex items-center gap-3">
              {feedData?.feedDate && (
                <span className="text-xs font-medium tabular-nums text-slate-400 dark:text-slate-500">
                  {feedData.feedDate}
                </span>
              )}
              <button
                type="button"
                onClick={handleManualRefresh}
                disabled={isRefreshing || isInitialLoading}
                aria-label="Refresh homepage articles"
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-blue-300 hover:text-[#0D52D6] disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-500/60 dark:hover:text-blue-400"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isRefreshing || isInitialLoading ? 'animate-spin text-[#0D52D6] dark:text-blue-400' : ''}`}
                  aria-hidden="true"
                />
                <span>{isRefreshing || isInitialLoading ? 'Updating...' : 'Refresh'}</span>
              </button>
            </div>
          </div>

          {isInitialLoading && !featuredArticle ? (
            <div
              aria-busy="true"
              className="grid grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white md:grid-cols-2 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="min-h-[230px] animate-pulse bg-slate-100 md:min-h-[320px] dark:bg-slate-800" />
              <div className="flex flex-col justify-center space-y-4 p-6 sm:p-8 lg:p-9">
                <div className="h-3.5 w-32 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                <div className="h-7 w-4/5 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                <div className="space-y-2">
                  <div className="h-3.5 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-3.5 w-11/12 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-3.5 w-3/4 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                </div>
                <div className="flex gap-3 pt-2">
                  <div className="h-10 w-32 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-700" />
                  <div className="h-10 w-32 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                </div>
              </div>
            </div>
          ) : featuredArticle ? (
            <article
              className={`grid grid-cols-1 items-stretch overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.03)] transition-opacity duration-200 md:grid-cols-2 dark:border-slate-800 dark:bg-slate-900 ${
                isRefreshing ? 'opacity-80' : 'opacity-100'
              }`}
            >
              <button
                type="button"
                onClick={() => onNavigate({ page: 'article', slug: featuredArticle.slug })}
                className="group relative block h-full min-h-[230px] w-full cursor-pointer overflow-hidden text-left md:min-h-[320px]"
                aria-label={`Read ${featuredArticle.title}`}
              >
                <ArticleMedia
                  src={featuredArticle.heroImage}
                  subject={featuredArticle.wikiTitle}
                  wikiTitle={featuredArticle.wikiTitle}
                  alt={featuredArticle.heroCaption}
                  diagramType={featuredArticle.diagramType}
                  className="h-full w-full transition-transform duration-300 group-hover:scale-[1.02]"
                />
              </button>

              <div className="flex flex-col justify-center p-6 sm:p-8 lg:p-9">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({ page: 'category', categoryId: featuredArticle.categoryId })
                    }
                    className="cursor-pointer font-semibold text-[#0D52D6] hover:underline dark:text-blue-400"
                  >
                    {featuredArticle.categoryBadge}
                  </button>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    ·
                  </span>
                  <span className="font-medium text-slate-500 dark:text-slate-400">
                    {featuredArticle.readTime}
                  </span>
                </div>

                <h3 className="mt-2.5 text-2xl font-bold leading-snug tracking-tight text-slate-950 sm:text-[26px] dark:text-white">
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'article', slug: featuredArticle.slug })}
                    className="cursor-pointer text-left transition-colors hover:text-[#0D52D6] dark:hover:text-blue-400"
                  >
                    {featuredArticle.title}
                  </button>
                </h3>

                <p className="mt-3 line-clamp-4 text-[14.5px] leading-[1.65] text-slate-600 dark:text-slate-300">
                  {featuredArticle.excerpt}
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'article', slug: featuredArticle.slug })}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0D52D6] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#0A44B3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D52D6] focus-visible:ring-offset-2 sm:w-auto"
                  >
                    <span>Read Article</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({ page: 'category', categoryId: featuredArticle.categoryId })
                    }
                    className="inline-flex w-full cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[13px] font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 sm:w-auto dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Browse {featuredCategoryName}
                  </button>
                </div>
              </div>
            </article>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
              <WifiOff className="h-8 w-8 text-slate-400 dark:text-slate-500" />
              <p className="mt-3 max-w-md text-sm font-medium text-slate-700 dark:text-slate-300">
                {loadError || 'Unable to load the featured article right now.'}
              </p>
              <button
                type="button"
                onClick={handleManualRefresh}
                className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#0D52D6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0A44B3]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            </div>
          )}
        </section>

        {/* Explore Categories */}
        <section aria-labelledby="categories-heading">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2
              id="categories-heading"
              className="text-[19px] font-bold tracking-tight text-slate-950 sm:text-[21px] dark:text-white"
            >
              Explore Categories
            </h2>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'categories' })}
              className="cursor-pointer whitespace-nowrap text-xs font-semibold text-[#0D52D6] transition-colors hover:text-[#0A44B3] hover:underline dark:text-blue-400"
            >
              View all directories
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {CATEGORIES.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => onNavigate({ page: 'category', categoryId: category.id })}
                className="group flex cursor-pointer items-center gap-3.5 rounded-xl border border-slate-200 bg-white p-4 text-left transition-all hover:border-blue-300 hover:shadow-[0_2px_8px_rgba(13,82,214,0.06)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D52D6] dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500/50"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FF] text-[#0D52D6] transition-colors group-hover:bg-[#0D52D6] group-hover:text-white dark:bg-blue-950/70 dark:text-blue-400 dark:group-hover:bg-blue-600 dark:group-hover:text-white">
                  <CategoryIcon categoryId={category.id} className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 transition-colors group-hover:text-[#0D52D6] dark:text-slate-100 dark:group-hover:text-blue-400">
                    {category.name}
                  </p>
                  <p className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {category.articleCount} articles
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Trending Articles */}
        <section aria-labelledby="trending-heading">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2
              id="trending-heading"
              className="text-[19px] font-bold tracking-tight text-slate-950 sm:text-[21px] dark:text-white"
            >
              Trending Articles
            </h2>
            <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
              Most read today
            </span>
          </div>

          {isInitialLoading && trendingArticles.length === 0 ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3" aria-busy="true">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="aspect-[16/10] w-full animate-pulse bg-slate-100 dark:bg-slate-800" />
                  <div className="space-y-3 p-5">
                    <div className="flex items-center justify-between">
                      <div className="h-3 w-20 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                      <div className="h-3 w-16 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                    </div>
                    <div className="h-5 w-4/5 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="space-y-1.5">
                      <div className="h-3 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                      <div className="h-3 w-5/6 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : trendingArticles.length > 0 ? (
            <div
              className={`grid grid-cols-1 gap-5 transition-opacity duration-200 md:grid-cols-3 ${
                isRefreshing ? 'opacity-80' : 'opacity-100'
              }`}
            >
              {trendingArticles.map((article) => (
                <article
                  key={article.slug}
                  onClick={() => onNavigate({ page: 'article', slug: article.slug })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onNavigate({ page: 'article', slug: article.slug });
                    }
                  }}
                  tabIndex={0}
                  role="link"
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-all hover:border-blue-300 hover:shadow-[0_4px_14px_rgba(15,23,42,0.05)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D52D6] dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500/50"
                >
                  <div className="aspect-[16/10] w-full overflow-hidden">
                    <ArticleMedia
                      src={article.heroImage}
                      subject={article.wikiTitle}
                      wikiTitle={article.wikiTitle}
                      alt={article.heroCaption}
                      diagramType={article.diagramType}
                      className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#0D52D6] dark:text-blue-400">
                        {article.categoryBadge}
                      </span>
                      {article.viewsLabel && (
                        <span className="tabular-nums text-slate-400 dark:text-slate-500">
                          {article.viewsLabel}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-[17px] font-bold leading-snug text-slate-950 transition-colors group-hover:text-[#0D52D6] dark:text-white dark:group-hover:text-blue-400">
                      {article.title}
                    </h3>
                    <p className="mt-2 line-clamp-3 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-400">
                      {article.excerpt}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white px-6 py-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              Trending articles will appear once live feed data loads.
            </div>
          )}
        </section>

        {/* Recently Updated */}
        <section aria-labelledby="recent-heading">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2
              id="recent-heading"
              className="text-[19px] font-bold tracking-tight text-slate-950 sm:text-[21px] dark:text-white"
            >
              Recently Updated
            </h2>
            <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
              Live encyclopedia revisions
            </span>
          </div>

          <div
            className={`divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white transition-opacity duration-200 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900 ${
              isRefreshing ? 'opacity-80' : 'opacity-100'
            }`}
          >
            {isInitialLoading && recentlyUpdated.length === 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800" aria-busy="true">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="flex flex-col justify-between gap-2 px-5 py-4 sm:flex-row sm:items-center sm:px-6"
                  >
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-56 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                      <div className="h-3 w-3/4 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                    </div>
                    <div className="h-3 w-16 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                  </div>
                ))}
              </div>
            ) : recentlyUpdated.length > 0 ? (
              recentlyUpdated.map((article) => (
                <button
                  key={article.slug}
                  type="button"
                  onClick={() => onNavigate({ page: 'article', slug: article.slug })}
                  className="group flex w-full cursor-pointer flex-col justify-between gap-2 px-5 py-4 text-left transition-colors hover:bg-slate-50/90 sm:flex-row sm:items-center sm:gap-6 sm:px-6 dark:hover:bg-slate-800/50"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14.5px] font-bold text-slate-950 transition-colors group-hover:text-[#0D52D6] dark:text-white dark:group-hover:text-blue-400">
                        {article.title}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="text-xs font-medium text-[#0D52D6] dark:text-blue-400">
                        {article.categoryBadge}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[13px] text-slate-500 dark:text-slate-400">
                      {article.updateSummary || article.excerpt}
                    </p>
                  </div>
                  <span className="shrink-0 whitespace-nowrap font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                    {formatRelativeTime(article.timestamp, article.timeAgo)}
                  </span>
                </button>
              ))
            ) : (
              <div className="px-6 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Recent encyclopedia revisions will appear once live feed data loads.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
