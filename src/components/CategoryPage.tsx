import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  CATEGORIES,
  getArticlesByCategory,
  getCategoryById,
} from '../data/encyclopedia';
import { CategoryId, RouteState } from '../types';
import { ArticleMedia } from './ArticleMedia';
import { CategoryIcon } from './CategoryIcon';

interface CategoryPageProps {
  categoryId: CategoryId;
  onNavigate: (next: RouteState) => void;
}

export function CategoryPage({ categoryId, onNavigate }: CategoryPageProps) {
  const category = getCategoryById(categoryId);
  const allCategoryArticles = getArticlesByCategory(categoryId);
  const [selectedTopic, setSelectedTopic] = useState<string>('All Topics');

  useEffect(() => {
    setSelectedTopic('All Topics');
  }, [categoryId]);

  const filteredArticles =
    selectedTopic === 'All Topics'
      ? allCategoryArticles
      : allCategoryArticles.filter(
          (a) =>
            a.subdiscipline.toLowerCase() === selectedTopic.toLowerCase() ||
            a.categoryBadge.toLowerCase().includes(selectedTopic.toLowerCase()) ||
            a.tags.some((t) => t.toLowerCase() === selectedTopic.toLowerCase())
        );

  return (
    <div className="mx-auto max-w-[1140px] px-4 pt-6 sm:px-6 sm:pt-7">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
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
          onClick={() => onNavigate({ page: 'categories' })}
          className="cursor-pointer transition-colors hover:text-slate-900 dark:hover:text-white"
        >
          Categories
        </button>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
          /
        </span>
        <span className="font-semibold text-slate-900 dark:text-slate-100">{category.name}</span>
      </nav>

      {/* Portal Directory Hero Card */}
      <section className="grid grid-cols-1 items-stretch overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.03)] lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-7 lg:p-9">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#EEF4FF] text-[#0D52D6] dark:bg-blue-950/70 dark:text-blue-400">
              <CategoryIcon categoryId={category.id} className="h-3.5 w-3.5" />
            </span>
            <span className="text-[11px] font-bold tracking-[0.07em] text-[#0D52D6] uppercase dark:text-blue-400">
              Portal Directory
            </span>
          </div>

          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-[36px] dark:text-white">
            {category.name}
          </h1>

          <p className="mt-3 max-w-xl text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">
            {category.description}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            <span>
              <strong className="font-bold text-slate-950 dark:text-white">
                {category.articleCount}
              </strong>{' '}
              Articles
            </span>
            <span>
              <strong className="font-bold text-slate-950 dark:text-white">
                {category.subdisciplinesCount}
              </strong>{' '}
              Subdisciplines
            </span>
            <span>
              <strong className="font-bold text-slate-950 dark:text-white">
                {category.peerReviewedRate}
              </strong>{' '}
              Peer-Reviewed
            </span>
          </div>
        </div>

        <div className="min-h-[210px] lg:col-span-5 lg:min-h-[260px]">
          <ArticleMedia
            src={category.heroImage}
            subject={category.imageQuery || category.name}
            aiFallbackSrc={category.aiFallbackImage}
            alt={category.heroAlt}
            diagramType={
              category.diagramTheme === 'topography'
                ? 'tectonics'
                : category.diagramTheme === 'geometry'
                  ? 'zeta'
                  : category.diagramTheme === 'archive'
                    ? 'civic'
                    : 'orbit'
            }
            label={`${category.name.toUpperCase()} ARCHIVE`}
            className="h-full w-full"
          />
        </div>
      </section>

      {/* Subdiscipline Interactive Filter Buttons */}
      <div
        role="tablist"
        aria-label={`Filter ${category.name} subdisciplines`}
        className="mt-6 flex flex-wrap items-center gap-2"
      >
        {['All Topics', ...category.subdisciplines].map((topic) => {
          const active = selectedTopic === topic;
          return (
            <button
              key={topic}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedTopic(topic)}
              className={`cursor-pointer whitespace-nowrap rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D52D6] ${
                active
                  ? 'border-[#0D52D6] bg-[#0D52D6] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:text-[#0D52D6] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-500/60 dark:hover:text-blue-300'
              }`}
            >
              {topic}
            </button>
          );
        })}
      </div>

      {/* Key Articles Grid */}
      <section className="mt-8" aria-labelledby="key-articles-heading">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2
            id="key-articles-heading"
            className="text-[19px] font-bold tracking-tight text-slate-950 sm:text-[21px] dark:text-white"
          >
            Key Articles in {category.name}
          </h2>
          <span className="text-xs font-medium tabular-nums text-slate-400 dark:text-slate-500">
            {filteredArticles.length} {filteredArticles.length === 1 ? 'article' : 'articles'}
          </span>
        </div>

        {filteredArticles.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredArticles.map((article) => (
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
                    subject={article.imageQuery || article.title}
                    wikiTitle={article.wikiTitle}
                    aiFallbackSrc={article.aiFallbackImage}
                    alt={article.heroCaption}
                    diagramType={article.diagramType}
                    label={article.subdiscipline.toUpperCase()}
                    className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <span className="text-xs font-semibold text-[#0D52D6] dark:text-blue-400">
                    {category.id === 'science'
                      ? article.slug === 'infrared-astronomy'
                        ? 'Physics & Space'
                        : article.subdiscipline
                      : article.subdiscipline}
                  </span>
                  <h3 className="mt-1.5 text-[17px] font-bold leading-snug text-slate-950 transition-colors group-hover:text-[#0D52D6] dark:text-white dark:group-hover:text-blue-400">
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
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              No featured entries indexed under &ldquo;{selectedTopic}&rdquo; yet.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Select &ldquo;All Topics&rdquo; to browse all articles in {category.name}.
            </p>
            <button
              type="button"
              onClick={() => setSelectedTopic('All Topics')}
              className="mt-4 cursor-pointer rounded-lg bg-[#0D52D6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A44B3]"
            >
              Show All Topics
            </button>
          </div>
        )}
      </section>

      {/* Switch Portal Bar */}
      <section className="mt-12 border-t border-slate-200 pt-8 dark:border-slate-800">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Other Knowledge Portals
          </h3>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'categories' })}
            className="cursor-pointer text-xs font-semibold text-[#0D52D6] hover:underline dark:text-blue-400"
          >
            All 8 directories
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.filter((c) => c.id !== category.id).map((other) => (
            <button
              key={other.id}
              type="button"
              onClick={() => onNavigate({ page: 'category', categoryId: other.id })}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:text-[#0D52D6] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-500/60 dark:hover:text-blue-400"
            >
              <CategoryIcon categoryId={other.id} className="h-3.5 w-3.5 text-[#0D52D6] dark:text-blue-400" />
              <span>{other.name}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

export function CategoriesDirectoryPage({
  onNavigate,
}: {
  onNavigate: (next: RouteState) => void;
}) {
  return (
    <div className="mx-auto max-w-[1140px] px-4 pt-6 sm:px-6 sm:pt-8">
      <nav aria-label="Breadcrumb" className="mb-5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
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
        <span className="font-semibold text-slate-900 dark:text-slate-100">Categories</span>
      </nav>

      <div className="max-w-2xl">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-[34px] dark:text-white">
          Knowledge Portals
        </h1>
        <p className="mt-2 text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-400">
          Browse OmniPedia&apos;s eight peer-reviewed disciplinary directories spanning the natural
          sciences, engineering, history, mathematics, and human culture.
        </p>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => onNavigate({ page: 'category', categoryId: cat.id })}
            className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 text-left transition-all hover:border-blue-300 hover:shadow-[0_4px_14px_rgba(15,23,42,0.05)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D52D6] dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500/50"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EEF4FF] text-[#0D52D6] transition-colors group-hover:bg-[#0D52D6] group-hover:text-white dark:bg-blue-950/70 dark:text-blue-400">
                    <CategoryIcon categoryId={cat.id} className="h-[18px] w-[18px]" />
                  </span>
                  <div>
                    <h2 className="text-lg font-bold text-slate-950 transition-colors group-hover:text-[#0D52D6] dark:text-white dark:group-hover:text-blue-400">
                      {cat.name}
                    </h2>
                    <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      {cat.articleCount} articles · {cat.subdisciplinesCount} subdisciplines
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#0D52D6] dark:group-hover:text-blue-400" />
              </div>
              <p className="mt-3.5 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-400">
                {cat.description}
              </p>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-100 pt-3.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              {cat.subdisciplines.map((sub, idx) => (
                <span key={sub} className="inline-flex items-center gap-2">
                  <span>{sub}</span>
                  {idx < cat.subdisciplines.length - 1 && (
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                      ·
                    </span>
                  )}
                </span>
              ))}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
