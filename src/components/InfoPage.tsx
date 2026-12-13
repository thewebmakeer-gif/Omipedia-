import { FormEvent, useState } from 'react';
import { Check } from 'lucide-react';
import { InfoSection, RouteState } from '../types';

interface InfoPageProps {
  section: InfoSection;
  onNavigate: (next: RouteState) => void;
}

const SECTION_COPY: Record<
  InfoSection,
  { title: string; lead: string; paragraphs: string[] }
> = {
  about: {
    title: 'About OmniPedia',
    lead: 'An open, peer-reviewed universal encyclopedia designed for clarity, transparent citations, and durable scholarly verification.',
    paragraphs: [
      'OmniPedia organizes human knowledge across eight foundational portals—Science, Technology, History, Geography, Mathematics, Nature, Space, and Culture—pairing clear prose with primary-source citations and structured fact summaries.',
      'Every entry follows a standardized editorial protocol: claims trace directly to peer-reviewed literature, archival primary documents, or accredited observational datasets, and revision timestamps remain clearly visible alongside each article.',
    ],
  },
  community: {
    title: 'Editorial Community',
    lead: 'Contributors, subject-matter reviewers, and archival editors collaborating to keep universal knowledge accurate and accessible.',
    paragraphs: [
      'Subject portals are stewarded by open working groups spanning universities, research laboratories, museums, and independent scholars. Proposed revisions undergo structured fact verification before entering the stable reading edition.',
      'Readers can propose clarifications, updated metrics, or primary-source citations directly from any article header using the Edit Article tool.',
    ],
  },
  privacy: {
    title: 'Privacy & Reader Trust',
    lead: 'Reading and learning should remain private, distraction-free, and free from behavioral tracking.',
    paragraphs: [
      'OmniPedia does not sell reader data, inject third-party advertising trackers, or require an account to search, browse portals, or read full encyclopedia entries.',
      'Local display preferences—such as your selected light or dark reading theme—are stored exclusively in your browser.',
    ],
  },
  contact: {
    title: 'Contact the Editorial Desk',
    lead: 'Reach our archival reviewers regarding citation corrections, institutional partnerships, or portal directories.',
    paragraphs: [
      'Use the form below to send a message to the OmniPedia editorial desk. For article-specific corrections, you can also submit a structured revision directly on the relevant entry page.',
    ],
  },
};

export function InfoPage({ section, onNavigate }: InfoPageProps) {
  const content = SECTION_COPY[section];
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !message.trim()) return;
    setSent(true);
    setName('');
    setEmail('');
    setMessage('');
  };

  return (
    <div className="mx-auto max-w-[1140px] px-4 pt-7 sm:px-6 sm:pt-9">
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
        <span className="font-semibold text-slate-900 dark:text-slate-100">{content.title}</span>
      </nav>

      <div className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-9 dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
          {content.title}
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
          {content.lead}
        </p>

        <div className="mt-6 space-y-4 border-t border-slate-100 pt-6 text-[14.5px] leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-400">
          {content.paragraphs.map((p, idx) => (
            <p key={idx}>{p}</p>
          ))}
        </div>

        {section === 'contact' && (
          <div className="mt-6 border-t border-slate-100 pt-6 dark:border-slate-800">
            {sent ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-blue-200 bg-[#EEF4FF] p-4 text-sm font-medium text-[#0D52D6] dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-300">
                <Check className="h-4 w-4 shrink-0" />
                <span>Your message has been logged for the OmniPedia editorial desk.</span>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="contact-name"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Name
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0D52D6] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="contact-email"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Email
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="reader@example.org"
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0D52D6] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="contact-message"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Message
                  </label>
                  <textarea
                    id="contact-message"
                    rows={4}
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Share a citation correction, inquiry, or institutional question..."
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0D52D6] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  className="cursor-pointer rounded-lg bg-[#0D52D6] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#0A44B3]"
                >
                  Send Inquiry
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
