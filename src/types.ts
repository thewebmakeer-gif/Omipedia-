export type CategoryId =
  | 'science'
  | 'technology'
  | 'history'
  | 'geography'
  | 'mathematics'
  | 'nature'
  | 'space'
  | 'culture';

export interface CategoryInfo {
  id: CategoryId;
  name: string;
  articleCount: string;
  subdisciplinesCount: number;
  peerReviewedRate: string;
  description: string;
  subdisciplines: string[];
  heroImage?: string;
  aiFallbackImage?: string;
  imageQuery?: string;
  heroAlt: string;
  diagramTheme: 'observatory' | 'circuit' | 'chronicle' | 'topography' | 'geometry' | 'botany' | 'cosmos' | 'archive';
}

export interface ArticleSubsection {
  id: string;
  number: string;
  title: string;
  paragraphs: string[];
}

export interface ArticleSection {
  id: string;
  number: string;
  title: string;
  paragraphs: string[];
  subsections?: ArticleSubsection[];
}

export interface ArticleFact {
  label: string;
  value: string;
}

export interface ArticleReference {
  id: number;
  authors: string;
  year: string;
  title: string;
  publication: string;
}

export interface Article {
  slug: string;
  title: string;
  subtitle: string;
  excerpt: string;
  categoryId: CategoryId;
  secondaryCategoryIds?: CategoryId[];
  categoryBadge: string;
  breadcrumbCategory: string;
  subdiscipline: string;
  readTime: string;
  updatedDate: string;
  viewsLabel?: string;
  heroImage?: string;
  aiFallbackImage?: string;
  imageQuery?: string;
  wikiTitle?: string;
  heroCaption: string;
  diagramType?: 'orbit' | 'wave' | 'network' | 'gear' | 'tectonics' | 'zeta' | 'ecology' | 'catalysis' | 'civic' | 'spectrum';
  leadParagraphs: string[];
  sections: ArticleSection[];
  facts: ArticleFact[];
  references: ArticleReference[];
  relatedSlugs: string[];
  relatedWikiTitles?: string[];
  sourceUrl?: string;
  isFeatured?: boolean;
  isTrending?: boolean;
  recentUpdate?: {
    summary: string;
    timeAgo: string;
  };
  tags: string[];
}

export interface ResolvedImageInfo {
  url: string;
  fallbackUrls?: string[];
  source: 'real' | 'ai' | 'placeholder';
  provider: 'Wikimedia Commons' | 'Wikipedia' | 'Unsplash' | 'Pexels' | 'OmniPedia AI' | 'Placeholder';
  attribution?: string;
  license?: string;
  sourcePageUrl?: string;
  width?: number;
  height?: number;
  isPortrait?: boolean;
}

export interface DynamicHomepageItem {
  slug: string;
  wikiTitle: string;
  title: string;
  excerpt: string;
  categoryId: CategoryId;
  categoryBadge: string;
  readTime: string;
  updatedDate: string;
  timestamp?: string;
  viewsLabel?: string;
  heroImage?: string;
  heroCaption: string;
  diagramType?: Article['diagramType'];
  updateSummary?: string;
  timeAgo?: string;
}

export interface DynamicPopularTopic {
  label: string;
  mobileLabel: string;
  slug: string;
  wikiTitle: string;
  viewsLabel?: string;
}

export interface HomepageFeedData {
  fetchedAt: string;
  feedDate: string;
  featured: DynamicHomepageItem;
  popularTopics: DynamicPopularTopic[];
  trending: DynamicHomepageItem[];
  recentlyUpdated: DynamicHomepageItem[];
  stale?: boolean;
}

export type InfoSection = 'about' | 'community' | 'privacy' | 'contact';

export type RouteState =
  | { page: 'home' }
  | { page: 'categories' }
  | { page: 'category'; categoryId: CategoryId }
  | { page: 'article'; slug: string }
  | { page: 'search'; query: string }
  | { page: 'info'; section: InfoSection };
