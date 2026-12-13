import { InfoSection, RouteState } from '../types';

interface FooterProps {
  onNavigate: (next: RouteState) => void;
}

const FOOTER_LINKS: { label: string; section: InfoSection }[] = [
  { label: 'About', section: 'about' },
  { label: 'Community', section: 'community' },
  { label: 'Privacy', section: 'privacy' },
  { label: 'Contact', section: 'contact' },
];

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="mt-16 border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex max-w-[1140px] flex-col items-start justify-between gap-4 px-4 py-8 sm:flex-row sm:items-center sm:px-6">
        <div>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'home' })}
            className="cursor-pointer text-left text-[13px] font-bold text-slate-900 transition-colors hover:text-[#0D52D6] dark:text-slate-100 dark:hover:text-blue-400"
          >
            OmniPedia — Universal Knowledge
          </button>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Open, peer-reviewed encyclopedia built for clarity and verification.
          </p>
        </div>

        <nav aria-label="Footer Links" className="flex flex-wrap items-center gap-6">
          {FOOTER_LINKS.map((link) => (
            <button
              key={link.section}
              type="button"
              onClick={() => onNavigate({ page: 'info', section: link.section })}
              className="cursor-pointer whitespace-nowrap text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              {link.label}
            </button>
          ))}
        </nav>
      </div>
    </footer>
  );
}
