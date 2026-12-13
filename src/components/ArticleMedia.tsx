import { useEffect, useState } from 'react';
import { resolveSubjectImage } from '../services/imageResolver';
import { Article, ResolvedImageInfo } from '../types';

interface ArticleMediaProps {
  /** Verified real photograph URL if already known */
  src?: string;
  /** Subject name or descriptive query used to fetch a real photograph first */
  subject?: string;
  /** Optional canonical Wikipedia article title for lead-photo lookup */
  wikiTitle?: string;
  /** Pre-generated AI image used strictly as Priority 2 fallback when no real photo is available */
  aiFallbackSrc?: string;
  /** Optional URLs already displayed on the same screen to prevent duplicates */
  excludeUrls?: string[];
  alt: string;
  diagramType?: Article['diagramType'];
  className?: string;
  label?: string;
  /** Optional callback receiving attribution & source metadata once resolved */
  onResolved?: (info: ResolvedImageInfo) => void;
  /** Display a small, unobtrusive source credit in the corner of the image (defaults to true) */
  showSourceAttribution?: boolean;
}

function ScientificDiagram({ type, label }: { type?: Article['diagramType']; label?: string }) {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-[#EEF4FF] via-[#F4F7FC] to-[#E6EEFA] dark:from-slate-900 dark:via-slate-800/90 dark:to-slate-900">
      {/* Subtle architectural coordinate grid */}
      <svg
        className="absolute inset-0 h-full w-full opacity-55 dark:opacity-25"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <pattern id={`grid-${type ?? 'default'}`} width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#94A3B8" strokeWidth="0.6" strokeOpacity="0.35" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#grid-${type ?? 'default'})`} />
      </svg>

      {/* Domain-tailored technical vector illustration */}
      <svg
        viewBox="0 0 360 210"
        className="relative z-10 h-full w-full max-w-[360px] p-5 text-[#0D52D6] dark:text-blue-400"
        fill="none"
        aria-hidden="true"
      >
        {type === 'wave' && (
          <>
            <line x1="24" y1="105" x2="336" y2="105" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.2" />
            <line x1="60" y1="24" x2="60" y2="186" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.2" />
            <path
              d="M 24 105 C 60 30, 100 30, 136 105 C 172 180, 212 180, 248 105 C 284 30, 310 30, 336 105"
              stroke="currentColor"
              strokeWidth="2.4"
            />
            <path
              d="M 24 105 C 76 58, 126 152, 180 105 C 234 58, 284 152, 336 105"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="1.5"
              strokeDasharray="5 5"
            />
            <circle cx="136" cy="105" r="4.5" fill="currentColor" />
            <circle cx="248" cy="105" r="4.5" fill="currentColor" />
          </>
        )}

        {type === 'network' && (
          <>
            {[
              [70, 55],
              [70, 105],
              [70, 155],
              [180, 40],
              [180, 85],
              [180, 125],
              [180, 170],
              [290, 75],
              [290, 135],
            ].map(([x, y], idx) => (
              <g key={idx}>
                {idx < 3 &&
                  [40, 85, 125, 170].map((ty, j) => (
                    <line
                      key={j}
                      x1={x}
                      y1={y}
                      x2={180}
                      y2={ty}
                      stroke="currentColor"
                      strokeOpacity="0.22"
                      strokeWidth="1.2"
                    />
                  ))}
                {idx >= 3 &&
                  idx < 7 &&
                  [75, 135].map((ty, j) => (
                    <line
                      key={j}
                      x1={x}
                      y1={y}
                      x2={290}
                      y2={ty}
                      stroke="currentColor"
                      strokeOpacity="0.3"
                      strokeWidth="1.3"
                    />
                  ))}
              </g>
            ))}
            {[
              [70, 55],
              [70, 105],
              [70, 155],
              [180, 40],
              [180, 85],
              [180, 125],
              [180, 170],
              [290, 75],
              [290, 135],
            ].map(([x, y], idx) => (
              <circle
                key={`n-${idx}`}
                cx={x}
                cy={y}
                r="7.5"
                className="fill-white dark:fill-slate-900"
                stroke="currentColor"
                strokeWidth="2"
              />
            ))}
          </>
        )}

        {type === 'orbit' && (
          <>
            <ellipse cx="180" cy="105" rx="118" ry="44" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
            <ellipse
              cx="180"
              cy="105"
              rx="118"
              ry="44"
              transform="rotate(42 180 105)"
              stroke="currentColor"
              strokeOpacity="0.55"
              strokeWidth="1.6"
            />
            <ellipse
              cx="180"
              cy="105"
              rx="118"
              ry="44"
              transform="rotate(-42 180 105)"
              stroke="currentColor"
              strokeOpacity="0.25"
              strokeWidth="1.4"
              strokeDasharray="4 4"
            />
            <circle cx="180" cy="105" r="10" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="2" />
            <circle cx="96" cy="74" r="5" fill="currentColor" />
            <circle cx="264" cy="136" r="5" fill="currentColor" />
          </>
        )}

        {type === 'gear' && (
          <>
            <circle cx="145" cy="108" r="52" stroke="currentColor" strokeWidth="2" strokeDasharray="7 5" />
            <circle cx="145" cy="108" r="36" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" />
            <circle cx="145" cy="108" r="8" fill="currentColor" />
            <circle cx="228" cy="86" r="30" stroke="currentColor" strokeWidth="2" strokeDasharray="6 4" />
            <circle cx="228" cy="86" r="16" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.4" />
            <circle cx="228" cy="86" r="5" fill="currentColor" />
            <line x1="145" y1="108" x2="228" y2="86" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.5" />
          </>
        )}

        {type === 'spectrum' && (
          <>
            <ellipse cx="180" cy="105" rx="112" ry="56" stroke="currentColor" strokeWidth="2.2" />
            <ellipse cx="180" cy="105" rx="80" ry="38" stroke="currentColor" strokeOpacity="0.6" strokeWidth="1.6" />
            <ellipse cx="180" cy="105" rx="48" ry="20" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.4" />
            <line x1="68" y1="105" x2="292" y2="105" stroke="currentColor" strokeOpacity="0.25" strokeDasharray="4 4" />
            <line x1="180" y1="36" x2="180" y2="174" stroke="currentColor" strokeOpacity="0.25" strokeDasharray="4 4" />
          </>
        )}

        {type === 'tectonics' && (
          <>
            <path d="M 30 140 Q 110 92, 180 124 T 330 100" stroke="currentColor" strokeWidth="2.2" />
            <path d="M 30 162 Q 110 118, 180 148 T 330 128" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.6" />
            <path d="M 162 118 L 195 168" stroke="currentColor" strokeWidth="2" strokeDasharray="5 4" />
            <path d="M 92 78 L 122 78 M 114 72 L 122 78 L 114 84" stroke="currentColor" strokeWidth="1.8" />
            <path d="M 268 78 L 238 78 M 246 72 L 238 78 L 246 84" stroke="currentColor" strokeWidth="1.8" />
          </>
        )}

        {type === 'zeta' && (
          <>
            <line x1="40" y1="105" x2="320" y2="105" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.2" />
            <line x1="180" y1="22" x2="180" y2="188" stroke="currentColor" strokeWidth="2" strokeDasharray="5 4" />
            <rect x="130" y="28" width="100" height="154" fill="currentColor" fillOpacity="0.07" stroke="currentColor" strokeOpacity="0.25" />
            {[48, 76, 134, 162].map((y, idx) => (
              <circle key={idx} cx="180" cy={y} r="4.5" fill="currentColor" />
            ))}
          </>
        )}

        {type === 'ecology' && (
          <>
            <path d="M 60 164 C 95 96, 150 56, 290 48" stroke="currentColor" strokeWidth="2.2" />
            <path d="M 110 148 C 145 128, 195 128, 250 156" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.8" />
            <circle cx="155" cy="96" r="24" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="220" cy="78" r="18" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="195" cy="128" r="14" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeWidth="1.4" />
          </>
        )}

        {type === 'catalysis' && (
          <>
            <line x1="36" y1="168" x2="324" y2="168" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.2" />
            <path
              d="M 48 134 C 102 134, 130 34, 180 34 C 230 34, 258 152, 312 152"
              stroke="currentColor"
              strokeOpacity="0.35"
              strokeWidth="1.6"
              strokeDasharray="5 4"
            />
            <path
              d="M 48 134 C 104 134, 136 86, 180 86 C 224 86, 256 152, 312 152"
              stroke="currentColor"
              strokeWidth="2.4"
            />
            <circle cx="180" cy="86" r="4.5" fill="currentColor" />
          </>
        )}

        {(!type || type === 'civic') && (
          <>
            <rect x="64" y="54" width="232" height="106" rx="4" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
            <line x1="64" y1="84" x2="296" y2="84" stroke="currentColor" strokeWidth="1.8" />
            {[102, 140, 180, 220, 258].map((x) => (
              <line key={x} x1={x} y1="84" x2={x} y2="160" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.8" />
            ))}
            <path d="M 56 54 L 180 24 L 304 54 Z" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeWidth="1.8" />
          </>
        )}
      </svg>

      {label && (
        <span className="pointer-events-none absolute right-3 bottom-2.5 font-mono text-[10px] tracking-wide text-slate-500 dark:text-slate-400">
          {label}
        </span>
      )}
    </div>
  );
}

export function ArticleMedia({
  src,
  subject,
  wikiTitle,
  aiFallbackSrc,
  excludeUrls,
  alt,
  diagramType,
  className = '',
  label,
  onResolved,
  showSourceAttribution = true,
}: ArticleMediaProps) {
  const [resolved, setResolved] = useState<ResolvedImageInfo | null>(null);
  const [isResolving, setIsResolving] = useState<boolean>(Boolean(src || subject || wikiTitle));
  const [candidateIndex, setCandidateIndex] = useState<number>(0);
  const [imgLoaded, setImgLoaded] = useState<boolean>(false);
  const [retriedAfterSrcFailure, setRetriedAfterSrcFailure] = useState<boolean>(false);

  const excludeKey = (excludeUrls ?? []).join('|');

  useEffect(() => {
    const controller = new AbortController();
    setCandidateIndex(0);
    setImgLoaded(false);
    setRetriedAfterSrcFailure(false);

    if (!src && !subject && !wikiTitle) {
      if (aiFallbackSrc) {
        const aiInfo: ResolvedImageInfo = {
          url: aiFallbackSrc,
          source: 'ai',
          provider: 'OmniPedia AI',
        };
        setResolved(aiInfo);
        setIsResolving(false);
        onResolved?.(aiInfo);
      } else {
        setResolved({ url: '', source: 'placeholder', provider: 'Placeholder' });
        setIsResolving(false);
      }
      return () => controller.abort();
    }

    setIsResolving(true);

    void resolveSubjectImage({
      subject: subject || wikiTitle || alt,
      wikiTitle,
      preferredRealUrl: src,
      aiFallbackSrc,
      excludeUrls,
      signal: controller.signal,
    })
      .then((info) => {
        if (controller.signal.aborted) return;
        setResolved(info);
        setIsResolving(false);
        onResolved?.(info);
      })
      .catch((err) => {
        if (controller.signal.aborted || (err as Error)?.name === 'AbortError') return;
        const fallbackInfo: ResolvedImageInfo = aiFallbackSrc
          ? { url: aiFallbackSrc, source: 'ai', provider: 'OmniPedia AI' }
          : { url: '', source: 'placeholder', provider: 'Placeholder' };
        setResolved(fallbackInfo);
        setIsResolving(false);
        onResolved?.(fallbackInfo);
      });

    return () => controller.abort();
  }, [src, subject, wikiTitle, aiFallbackSrc, excludeKey]);

  // Build ordered URL fallback chain: Primary Real Photo -> Secondary Real Photos -> AI Fallback
  const candidateUrls: string[] = [];
  if (resolved?.url) candidateUrls.push(resolved.url);
  if (resolved?.fallbackUrls) {
    for (const u of resolved.fallbackUrls) {
      if (u && !candidateUrls.includes(u)) candidateUrls.push(u);
    }
  }
  if (aiFallbackSrc && !candidateUrls.includes(aiFallbackSrc)) {
    candidateUrls.push(aiFallbackSrc);
  }

  const activeUrl = candidateUrls[candidateIndex];

  const handleImageError = () => {
    setImgLoaded(false);
    if (candidateIndex + 1 < candidateUrls.length) {
      setCandidateIndex((prev) => prev + 1);
      return;
    }

    // If a pre-supplied preferredRealUrl failed before Wikimedia Commons was queried, query Commons now
    if (!retriedAfterSrcFailure && src && (subject || wikiTitle)) {
      setRetriedAfterSrcFailure(true);
      setIsResolving(true);
      const nextExcludes = [...(excludeUrls ?? []), src, ...(activeUrl && activeUrl !== src ? [activeUrl] : [])];
      void resolveSubjectImage({
        subject: subject || wikiTitle || alt,
        wikiTitle,
        preferredRealUrl: undefined,
        aiFallbackSrc,
        excludeUrls: nextExcludes,
      })
        .then((info) => {
          setCandidateIndex(0);
          setResolved(info);
          setIsResolving(false);
          onResolved?.(info);
        })
        .catch(() => {
          const fallbackInfo: ResolvedImageInfo = aiFallbackSrc
            ? { url: aiFallbackSrc, source: 'ai', provider: 'OmniPedia AI' }
            : { url: '', source: 'placeholder', provider: 'Placeholder' };
          setCandidateIndex(0);
          setResolved(fallbackInfo);
          setIsResolving(false);
          onResolved?.(fallbackInfo);
        });
      return;
    }

    // Exhausted real photos and AI fallback -> cleanly show default placeholder (never broken image)
    setCandidateIndex(candidateUrls.length);
    onResolved?.({ url: '', source: 'placeholder', provider: 'Placeholder' });
  };

  if (isResolving && !activeUrl) {
    return (
      <div
        className={`relative overflow-hidden bg-slate-100 dark:bg-slate-800 ${className}`}
        aria-busy="true"
        aria-label={`Loading image for ${alt}`}
      >
        <div className="h-full w-full animate-pulse bg-gradient-to-br from-slate-100 via-slate-200/70 to-slate-100 dark:from-slate-800 dark:via-slate-700/60 dark:to-slate-800" />
      </div>
    );
  }

  if (!activeUrl) {
    return (
      <div className={className} role="img" aria-label={alt}>
        <ScientificDiagram type={diagramType} label={label} />
      </div>
    );
  }

  const isPortrait = Boolean(resolved?.isPortrait && candidateIndex === 0);

  const isUsingAiFallback =
    resolved?.source === 'ai' || (Boolean(aiFallbackSrc) && activeUrl === aiFallbackSrc);

  const sourceCreditLabel = (() => {
    if (!showSourceAttribution || !imgLoaded) return null;
    if (isUsingAiFallback) return 'Editorial illustration';
    if (resolved?.provider === 'Unsplash' || resolved?.provider === 'Pexels') {
      return `Photo: ${resolved.provider}`;
    }
    if (resolved?.source === 'real') {
      return 'Photo: Wikimedia Commons';
    }
    return null;
  })();

  return (
    <div className={`relative overflow-hidden bg-slate-100 dark:bg-slate-800 ${className}`}>
      {!imgLoaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 animate-pulse bg-gradient-to-br from-slate-100 via-slate-200/70 to-slate-100 dark:from-slate-800 dark:via-slate-700/60 dark:to-slate-800"
        />
      )}
      <img
        key={activeUrl}
        src={activeUrl}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => setImgLoaded(true)}
        onError={handleImageError}
        className={`h-full w-full object-cover transition-opacity duration-300 ${
          isPortrait ? 'object-top' : 'object-center'
        } ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
      />
      {sourceCreditLabel && (
        <span
          aria-label={`Image source: ${sourceCreditLabel}`}
          className="pointer-events-none absolute right-2 bottom-2 rounded bg-slate-950/60 px-1.5 py-0.5 text-[10px] leading-tight font-medium tracking-tight text-white/90 backdrop-blur-[2px]"
        >
          {sourceCreditLabel}
        </span>
      )}
    </div>
  );
}
