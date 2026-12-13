import { useState } from 'react';
import { Globe, Menu, Moon, Sun, X } from 'lucide-react';
import { RouteState } from '../types';

interface NavbarProps {
  route: RouteState;
  onNavigate: (next: RouteState) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function Navbar({ route, onNavigate, isDark, onToggleTheme }: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isHome = route.page === 'home';
  const isCategories = route.page === 'categories' || route.page === 'category';
  const isFeatured = route.page === 'article';
  const isSearch = route.page === 'search';

  const handleNav = (next: RouteState) => {
    setMobileMenuOpen(false);
    onNavigate(next);
  };

  const navLinkClass = (active: boolean) =>
    `whitespace-nowrap shrink-0 text-[13.5px] transition-colors cursor-pointer py-1 ${
      active
        ? 'font-semibold text-[#0D52D6] dark:text-blue-400'
        : 'font-medium text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto flex h-15 max-w-[1140px] items-center justify-between gap-6 px-4 sm:h-16 sm:px-6">
        {/* Zone 1: Brand Mark */}
        <button
          type="button"
          onClick={() => handleNav({ page: 'home' })}
          className="flex shrink-0 cursor-pointer items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D52D6] focus-visible:ring-offset-2 rounded-md"
          aria-label="OmniPedia Home"
        >
          <span className="flex h-7 w-7 items-center justify-center text-[#0D52D6] dark:text-blue-400">
            <Globe className="h-[22px] w-[22px]" strokeWidth={1.85} />
          </span>
          <span className="flex flex-col">
            <span className="whitespace-nowrap text-[15px] font-bold leading-tight tracking-tight text-slate-950 dark:text-white">
              OmniPedia
            </span>
            <span className="hidden whitespace-nowrap text-[10.5px] font-normal leading-tight text-slate-500 sm:block dark:text-slate-400">
              Universal Knowledge
            </span>
          </span>
        </button>

        {/* Zone 2: Desktop Navigation */}
        <nav aria-label="Primary Navigation" className="hidden items-center gap-7 md:flex">
          <button
            type="button"
            onClick={() => handleNav({ page: 'home' })}
            className={navLinkClass(isHome)}
            aria-current={isHome ? 'page' : undefined}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => handleNav({ page: 'category', categoryId: 'science' })}
            className={navLinkClass(isCategories)}
            aria-current={isCategories ? 'page' : undefined}
          >
            Categories
          </button>
          <button
            type="button"
            onClick={() => handleNav({ page: 'article', slug: 'james-webb-space-telescope' })}
            className={navLinkClass(isFeatured)}
            aria-current={isFeatured ? 'page' : undefined}
          >
            Featured
          </button>
          <button
            type="button"
            onClick={() => handleNav({ page: 'search', query: '' })}
            className={navLinkClass(isSearch)}
            aria-current={isSearch ? 'page' : undefined}
          >
            Search
          </button>
        </nav>

        {/* Zone 3: Theme Toggle & Mobile Menu Button */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D52D6] dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white"
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Light mode' : 'Dark mode'}
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D52D6] md:hidden dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 shadow-sm md:hidden dark:border-slate-800 dark:bg-slate-900">
          <nav aria-label="Mobile Navigation" className="flex flex-col gap-1">
            {[
              { label: 'Home', active: isHome, next: { page: 'home' } as RouteState },
              {
                label: 'Categories',
                active: isCategories,
                next: { page: 'categories' } as RouteState,
              },
              {
                label: 'Featured Article',
                active: isFeatured,
                next: { page: 'article', slug: 'james-webb-space-telescope' } as RouteState,
              },
              {
                label: 'Search Encyclopedia',
                active: isSearch,
                next: { page: 'search', query: '' } as RouteState,
              },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => handleNav(item.next)}
                className={`flex min-h-[44px] w-full cursor-pointer items-center rounded-lg px-3 text-left text-sm transition-colors ${
                  item.active
                    ? 'bg-blue-50 font-semibold text-[#0D52D6] dark:bg-blue-950/60 dark:text-blue-400'
                    : 'font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
