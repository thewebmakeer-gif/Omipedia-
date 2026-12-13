import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, BookOpen, Loader2, RefreshCw, Search, X } from 'lucide-react';
import {
  ARTICLES,
  CATEGORIES,
  SEARCH_SUGGESTIONS,
  searchArticles,
} from '../data/encyclopedia';
import { SearchResultItem, searchWikipedia } from '../services/wikipedia';
import { CategoryId, RouteState } from '../types';

interface SearchPageProps {
  initialQuery: string;
  onNavigate: (next: RouteState) => void;
}

const FILTER_CATEGORIES: { id: CategoryId | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'science', label: 'Science' },
  { id: 'technology', label: 'Technology' },
  { id: 'history', label: 'History' },
  { id: 'geography', label: 'Geography' },
  { id: 'space', label: 'Space' },
];

export function SearchPage({ initialQuery, onNavigate }: SearchPageProps) {
  const [inputValue, setInputValue] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [categoryFilter, setCategoryFilter] = useState<CategoryId | 'all'>('all');

  const [wikiResults, setWikiResults] = useState<SearchResultItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const forceImmediateRef = useRef<boolean>(true);

  useEffect(() => {
    forceImmediateRef.current = true;
    setInputValue(initialQuery);
    setActiveQuery(initialQuery);
    setCategoryFilter('all');
  }, [initialQuery]);

  const trimmedQuery = activeQuery.trim();

  // Keep URL hash synced with current search query without polluting history stack
  useEffect(() => {
    const nextHash = trimmedQuery
      ? `#/search?q=${encodeURIComponent(trimmedQuery)}`
      : '#/search';
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  }, [trimmedQuery]);

  // Local curated OmniPedia search (instant, case-insensitive across title, description, category & full content)
  const localResults: SearchResultItem[] = useMemo(() => {
    if (!trimmedQuery) return [];
    return searchArticles(trimmedQuery, categoryFilter).map((article) => ({
      id: `local-${article.slug}`,
      slug: article.slug,
      title: article.title,
      description: article.subtitle,
      categoryId: article.categoryId,
      categoryBadge: article.categoryBadge,
      readTime: article.readTime,
      updatedDate: article.updatedDate,
      source: 'omnipedia',
    }));
  }, [trimmedQuery, categoryFilter]);

  // Live Wikipedia MediaWiki API search with debounce and abort protection
  const runWikipediaSearch = useCallback((query: string, immediate: boolean) => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }

    const cleaned = query.trim();
    if (!cleaned) {
      setWikiResults([]);
      setIsLoading(false);
      setErrorMessage(null);
      return () => {};
    }

    setIsLoading(true);
    setErrorMessage(null);

    const controller = new AbortController();
    abortRef.current = controller;

    const execute = async () => {
      try {
        const items = await searchWikipedia(cleaned, controller.signal);
        if (!controller.signal.aborted) {
          setWikiResults(items);
          setIsLoading(false);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setWikiResults([]);
        setIsLoading(false);
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to reach Wikipedia search right now. Please try again.'
        );
      }
    };

    if (immediate) {
      void execute();
      return () => controller.abort();
    }

    const timer = window.setTimeout(() => {
      void execute();
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    const immediate = forceImmediateRef.current;
    forceImmediateRef.current = false;
    return runWikipediaSearch(trimmedQuery, immediate);
  }, [trimmedQuery, retryToken, runWikipediaSearch]);

  // Merge local curated results + live Wikipedia results without duplicates, prioritizing exact title matches
  const combinedResults: SearchResultItem[] = useMemo(() => {
    if (!trimmedQuery) return [];

    const filteredWiki =
      categoryFilter === 'all'
        ? wikiResults
        : wikiResults.filter((item) => item.categoryId === categoryFilter);

    const seenTitles = new Set<string>();
    const merged: SearchResultItem[] = [];

    for (const item of localResults) {
      const key = item.title.toLowerCase();
      if (!seenTitles.has(key)) {
        seenTitles.add(key);
        merged.push(item);
      }
    }

    for (const item of filteredWiki) {
      const key = item.title.toLowerCase();
      if (!seenTitles.has(key)) {
        seenTitles.add(key);
        merged.push(item);
      }
    }

    const qLower = trimmedQuery.toLowerCase();
    const rankScore = (item: SearchResultItem): number => {
      const t = item.title.toLowerCase();
      if (t === qLower) return item.source === 'omnipedia' ? 100 : 95;
      if (t.startsWith(qLower)) return item.source === 'omnipedia' ? 80 : 75;
      if (t.includes(qLower)) return item.source === 'omnipedia' ? 60 : 55;
      return item.source === 'wikipedia' ? 35 : 25;
    };

    return merged.sort((a, b) => rankScore(b) - rankScore(a));
  }, [trimmedQuery, localResults, wikiResults, categoryFilter]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = inputValue.trim();
    forceImmediateRef.current = true;
    setActiveQuery(q);
    onNavigate({ page: 'search', query: q });
    if (q) {
      setRetryToken((prev) => prev + 1);
    }
  };

  const applySuggestion = (term: string) => {
    forceImmediateRef.current = true;
    setInputValue(term);
    setActiveQuery(term);
    setCategoryFilter('all');
    onNavigate({ page: 'search', query: term });
  };

  const clearSearch = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setInputValue('');
    setActiveQuery('');
    setWikiResults([]);
    setIsLoading(false);
    setErrorMessage(null);
    setCategoryFilter('all');
    onNavigate({ page: 'search', query: '' });
    inputRef.current?.focus();
  };

  return (
    <div className="mx-auto max-w-[1140px] px-4 pt-8 sm:px-6 sm:pt-10">
      <div className="max-w-[740px]">
        <h1 className="text-[28px] font-extrabold tracking-tight text-slate-950 sm:text-[32px] dark:text-white">
          Search OmniPedia
        </h1>

        {/* Search Input Bar */}
        <form
          onSubmit={handleSubmit}
          className="mt-5 flex items-center rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] transition-all focus-within:border-[#0D52D6] focus-within:ring-2 focus-within:ring-[#0D52D6]/15 dark:border-slate-700 dark:bg-slate-900 dark:focus-within:border-blue-500"
        >
          <Search
            className="ml-3 h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => {
              const next = e.target.value;
              setInputValue(next);
              setActiveQuery(next);
            }}
            placeholder="Search any encyclopedia topic (e.g., Earth, Albert Einstein, India)..."
            aria-label="Search OmniPedia"
            className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          {inputValue && (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Clear search query"
              title="Clear search"
              className="mr-1.5 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="submit"
            className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg bg-[#0D52D6] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0A44B3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D52D6] focus-visible:ring-offset-1 sm:text-[13px]"
          >
            Search
          </button>
        </form>

        {/* Suggestions & Category Filter Bar */}
        <div className="mt-4 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Suggestions:
            </span>
            {SEARCH_SUGGESTIONS.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => applySuggestion(term)}
                className={`cursor-pointer whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  trimmedQuery.toLowerCase() === term.toLowerCase()
                    ? 'border-blue-300 bg-blue-50 text-[#0D52D6] dark:border-blue-500/50 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:text-[#0D52D6] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-500/50'
                }`}
              >
                {term}
              </button>
            ))}
          </div>

          {trimmedQuery && (
            <div
              role="group"
              aria-label="Filter results by category"
              className="flex flex-wrap items-center gap-1"
            >
              {FILTER_CATEGORIES.map((cat) => {
                const active = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
                      active
                        ? 'bg-[#0D52D6] text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Search Content Area */}
        <div className="mt-6">
          {!trimmedQuery ? (
            /* Empty Search Prompt State */
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start gap-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FF] text-[#0D52D6] dark:bg-blue-950/70 dark:text-blue-400">
                  <BookOpen className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-950 dark:text-white">
                    Start exploring universal knowledge
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Search millions of real encyclopedia articles—try &ldquo;Earth&rdquo;,
                    &ldquo;Albert Einstein&rdquo;, &ldquo;India&rdquo;, or
                    &ldquo;Photosynthesis&rdquo;—or open a featured entry below.
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                {['Earth', 'Albert Einstein', 'India', 'Photosynthesis'].map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => applySuggestion(topic)}
                    className="cursor-pointer rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/60 hover:text-[#0D52D6] dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-blue-500/50 dark:hover:text-blue-300"
                  >
                    {topic}
                  </button>
                ))}
              </div>

              <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Featured Encyclopedia Entries
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {ARTICLES.slice(0, 6).map((article) => (
                    <button
                      key={article.slug}
                      type="button"
                      onClick={() => onNavigate({ page: 'article', slug: article.slug })}
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/50 px-4 py-3 text-left transition-colors hover:border-blue-300 hover:bg-white dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-blue-500/50 dark:hover:bg-slate-800"
                    >
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {article.title}
                      </span>
                      <span className="shrink-0 text-xs font-medium text-[#0D52D6] dark:text-blue-400">
                        {article.categoryBadge}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div>
              {/* Status / Result Count Row */}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <div>
                  {isLoading && combinedResults.length === 0 ? (
                    <span className="inline-flex items-center gap-2 font-medium text-slate-600 dark:text-slate-300">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0D52D6] dark:text-blue-400" />
                      <span>Searching encyclopedia for &ldquo;{trimmedQuery}&rdquo;...</span>
                    </span>
                  ) : (
                    <span>
                      Showing{' '}
                      <strong className="font-semibold tabular-nums text-slate-900 dark:text-white">
                        {combinedResults.length}
                      </strong>{' '}
                      {combinedResults.length === 1 ? 'result' : 'results'} for{' '}
                      <strong className="font-semibold text-slate-900 dark:text-white">
                        &ldquo;{trimmedQuery}&rdquo;
                      </strong>
                      {categoryFilter !== 'all' && (
                        <span>
                          {' '}
                          in{' '}
                          <strong className="font-semibold text-slate-900 dark:text-white">
                            {CATEGORIES.find((c) => c.id === categoryFilter)?.name}
                          </strong>
                        </span>
                      )}
                    </span>
                  )}
                </div>

                {isLoading && combinedResults.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#0D52D6] dark:text-blue-400">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    <span>Updating live results...</span>
                  </span>
                )}
              </div>

              {/* Error Banner (non-blocking if local matches exist) */}
              {errorMessage && (
                <div
                  role="alert"
                  className="mb-4 flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-900 sm:flex-row sm:items-center dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div>
                      <p className="font-semibold">Live Wikipedia search encountered an error</p>
                      <p className="mt-0.5 text-amber-800/90 dark:text-amber-300/90">
                        {errorMessage}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      forceImmediateRef.current = true;
                      setRetryToken((prev) => prev + 1);
                    }}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 self-start rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 transition-colors hover:bg-amber-100 sm:self-center dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-950"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Try Again</span>
                  </button>
                </div>
              )}

              {/* Loading Skeleton Cards */}
              {isLoading && combinedResults.length === 0 ? (
                <div className="space-y-3.5" aria-busy="true" aria-label="Loading search results">
                  {[1, 2, 3, 4].map((skeleton) => (
                    <div
                      key={skeleton}
                      className="animate-pulse rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-center justify-between">
                        <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3 w-36 rounded bg-slate-100 dark:bg-slate-800/80" />
                      </div>
                      <div className="mt-3 h-5 w-52 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="mt-2.5 h-3.5 w-full rounded bg-slate-100 dark:bg-slate-800/70" />
                      <div className="mt-1.5 h-3.5 w-4/5 rounded bg-slate-100 dark:bg-slate-800/70" />
                    </div>
                  ))}
                </div>
              ) : combinedResults.length > 0 ? (
                /* Search Result Cards */
                <div className="space-y-3.5">
                  {combinedResults.map((item) => (
                    <article
                      key={item.id}
                      onClick={() => onNavigate({ page: 'article', slug: item.slug })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onNavigate({ page: 'article', slug: item.slug });
                        }
                      }}
                      tabIndex={0}
                      role="link"
                      className="group cursor-pointer rounded-xl border border-slate-200 bg-white p-5 transition-all hover:border-blue-300 hover:shadow-[0_2px_10px_rgba(15,23,42,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D52D6] dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500/50"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#0D52D6] dark:text-blue-400">
                          {item.categoryBadge}
                        </span>
                        <span className="font-mono text-[11.5px] tabular-nums text-slate-400 dark:text-slate-500">
                          {item.readTime} · Updated {item.updatedDate}
                        </span>
                      </div>

                      <h2 className="mt-2 text-[17.5px] font-bold text-slate-950 transition-colors group-hover:text-[#0D52D6] dark:text-white dark:group-hover:text-blue-400">
                        {item.title}
                      </h2>

                      <p className="mt-1.5 line-clamp-3 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-400">
                        {item.description}
                      </p>
                    </article>
                  ))}
                </div>
              ) : (
                /* No Results Found State */
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-base font-bold text-slate-950 dark:text-white">
                    No results found for &ldquo;{trimmedQuery}&rdquo;
                  </p>
                  <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                    {categoryFilter !== 'all'
                      ? 'No matching articles appeared in this category filter. Try viewing all categories or adjusting your keywords.'
                      : 'Check your spelling, try broader terms, or explore one of the suggested topics below.'}
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                    {categoryFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setCategoryFilter('all')}
                        className="cursor-pointer rounded-lg bg-[#0D52D6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A44B3]"
                      >
                        Show All Categories
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={clearSearch}
                      className="cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Clear Search
                    </button>
                    {['Earth', 'Albert Einstein', 'India', 'Photosynthesis'].map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => applySuggestion(term)}
                        className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-[#0D52D6] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        Try &ldquo;{term}&rdquo;
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
