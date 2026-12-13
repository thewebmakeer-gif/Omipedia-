import { useCallback, useEffect, useState } from 'react';
import { ArticlePage } from './components/ArticlePage';
import { CategoriesDirectoryPage, CategoryPage } from './components/CategoryPage';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { InfoPage } from './components/InfoPage';
import { Navbar } from './components/Navbar';
import { SearchPage } from './components/SearchPage';
import { CATEGORIES } from './data/encyclopedia';
import { CategoryId, InfoSection, RouteState } from './types';

const VALID_CATEGORIES = new Set<CategoryId>(CATEGORIES.map((c) => c.id));
const VALID_INFO_SECTIONS = new Set<InfoSection>(['about', 'community', 'privacy', 'contact']);

function parseHashToRoute(hash: string): RouteState {
  const clean = hash.replace(/^#\/?/, '');
  if (!clean) return { page: 'home' };

  const [pathPart, queryPart] = clean.split('?');
  const segments = pathPart.split('/').filter(Boolean);

  if (segments[0] === 'categories') {
    return { page: 'categories' };
  }
  if (segments[0] === 'category' && segments[1] && VALID_CATEGORIES.has(segments[1] as CategoryId)) {
    return { page: 'category', categoryId: segments[1] as CategoryId };
  }
  if (segments[0] === 'article' && segments.length >= 2) {
    if (segments[1] === 'wiki' && segments.length >= 3) {
      const title = decodeURIComponent(segments.slice(2).join('/'));
      return { page: 'article', slug: `wiki:${title}` };
    }
    return { page: 'article', slug: decodeURIComponent(segments.slice(1).join('/')) };
  }
  if (segments[0] === 'search') {
    const params = new URLSearchParams(queryPart ?? '');
    return { page: 'search', query: params.get('q') ?? '' };
  }
  if (segments[0] === 'info' && segments[1] && VALID_INFO_SECTIONS.has(segments[1] as InfoSection)) {
    return { page: 'info', section: segments[1] as InfoSection };
  }
  return { page: 'home' };
}

function routeToHash(route: RouteState): string {
  switch (route.page) {
    case 'home':
      return '#/';
    case 'categories':
      return '#/categories';
    case 'category':
      return `#/category/${route.categoryId}`;
    case 'article':
      if (route.slug.startsWith('wiki:')) {
        return `#/article/wiki/${encodeURIComponent(route.slug.slice(5))}`;
      }
      return `#/article/${encodeURIComponent(route.slug)}`;
    case 'search':
      return route.query.trim()
        ? `#/search?q=${encodeURIComponent(route.query.trim())}`
        : '#/search';
    case 'info':
      return `#/info/${route.section}`;
  }
}

export default function App() {
  const [route, setRoute] = useState<RouteState>(() => parseHashToRoute(window.location.hash));
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('omnipedia-theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('omnipedia-theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [isDark]);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashToRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((next: RouteState) => {
    setRoute(next);
    const nextHash = routeToHash(next);
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar
        route={route}
        onNavigate={navigate}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      <main className="flex-1">
        {route.page === 'home' && <HomePage onNavigate={navigate} />}
        {route.page === 'categories' && <CategoriesDirectoryPage onNavigate={navigate} />}
        {route.page === 'category' && (
          <CategoryPage categoryId={route.categoryId} onNavigate={navigate} />
        )}
        {route.page === 'article' && <ArticlePage slug={route.slug} onNavigate={navigate} />}
        {route.page === 'search' && (
          <SearchPage initialQuery={route.query} onNavigate={navigate} />
        )}
        {route.page === 'info' && <InfoPage section={route.section} onNavigate={navigate} />}
      </main>

      <Footer onNavigate={navigate} />
    </div>
  );
}
