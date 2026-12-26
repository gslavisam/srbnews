import {cleanDecodedText} from '../shared/htmlEntities.ts';
import type {ParsedArticleResponse, ReaderBlock} from '../shared/types.ts';

export const GLOBAL_NOISE_SELECTORS: string[] = [
  '.latest-sidebar',
  '.latest-news-sidebar',
  '.sidebar',
  '.news-slider',
  '.news-item-title',
  '.news-item-time',
  '.news-item-description',
  '.news-box',
  '.news-list-carousel',
  'article.news-item',
  'article.news',
  '.single-related-news',
  '.single-category-box',
  '.other-news-wrapper',
  '.single-news-sidebar',
  '.single-news-tags',
  '.tags-box',
  '.tags',
  '.tags-wrapper',
  '.tags-article-block-wrapper',
  '.single-news-share',
  '.single-news-comments',
  '.comments-title',
  '.comments-area',
  '.comment-form',
  '.comment-thread',
  '.wpd-comment-text',
  '.google-source-wrapper',
  '.banner',
  '.banner-wrapper',
  '.banner-placeholder',
  '.wrapperAd',
  '.ad-loading-placeholder',
  '.full-news-label',
  '.font-size-action',
  '.related-news',
  '.related-news__wrap',
  '.related-articles',
  '.related-posts',
  '.related-widget-wrapper',
  '.recommended-widget-wrapper',
  '.article__related',
  '.article__images',
  '.article__author',
  '.audio-player',
  '.audioStory',
  '.pulsembed_embed',
  '.exchange__widget',
  '.social-share-sticky',
  '.social-share-bottom',
  '.social-share-bar',
  '.social-share',
  '.uc-social-bar',
  '.uc-embed',
  '.post-disclaimer',
  '.widget',
  '.block-widget',
  '.widget_text',
  '.embed-container',
  '.embed-video',
  '.wp-embedded-content',
  '.code-block',
  '.newsletter-box',
  '.newsletter-form-wrapper',
  '.thankyou-notice',
  '.send-message-wrapper',
  '.linkedin-banner',
  '.copy-to-clipboard',
  '.btn-center',
  '.live-blog-box',
  'script',
  'style',
  'template',
];

const GLOBAL_NOISE_TEXT_PATTERNS: RegExp[] = [
  /^Link has been copied to clipboard$/i,
  /^Pratite nas na društvenim mrežama:?$/i,
  /^Koje je (?:vaše|tvoje) mišljenje o ovoj temi\??$/i,
  /^Učestvuj(?:te)? u diskusiji ili pročitaj(?:te)? komentare$/i,
  /^Pridružite se diskusiji$/i,
  /^Mišljenja iznešena u komentarima\b/i,
  /^Smatra se da ste slanjem komentara\b/i,
  /^Administratorima Južnih vesti\b/i,
  /^©\s*\d{4}.*All rights reserved/i,
  /^Developed by Cubes$/i,
  /^[_\-=*•\s]{5,}$/,
  /^\$bp\s*\(|^document\.addEventListener\s*\(/i,
  /^Čitaj mi!?$|^Читај ми!?$/i,
  /^Slušaj vest$/i,
  /^text size$/i,
  /^Podeli\s*:?$/i,
  /^Izdvajamo\b/i,
  /^Ne propustite\b/i,
  /^Preporučujemo$/i,
  /^Već imate nalog\?/i,
  /^Prijavite se na naš newsletter/i,
  /^Ukoliko želite da dobijate najnovije vesti/i,
  /^Sve najnovije (?:vesti|informacije)\b.*\bUŽIVO/i,
  /^Tražite još vesti za temu\b/i,
  /^Pravo novinarstvo košta\b/i,
  /^Hvala vam što prenosite tekstove CINS-a/i,
  /^Više informacija:\s*cins\.rs\/uslovi-koriscenja/i,
  /^Preuzimanje delova teksta je dozvoljeno\b/i,
  /^Pošaljite nam Vaše snimke\b/i,
  /^Telegraf\.rs zadržava sva prava\b/i,
  /^[A-ZŠĐČĆŽa-zšđčćž0-9.-]+\s+zadržava sva prava nad sadržajem\b/i,
  /^Najnovije iz rubrike\b/i,
  /^(?:BONUS\s+)?VIDEO\s*:/i,
  /^Pročitajte\s+(?:još|i\s+prvi\s+deo)\b/i,
  /^Više o ovoj temi pročitajte\b/i,
  /^(?:Foto|Printscreen|Ilustracija)\s*:\s*[^.]{0,90}$/i,
  /<%\s*[\w.]+\s*%>/,
];

interface PortalRule {
  id: string;
  siteName: string;
  matchHost: (hostname: string) => boolean;
  /** CSS selector for single primary container */
  contentSelectors?: string[];
  /** Custom block collector (e.g. United Media live-blog + rich-text-blocks) */
  collectElements?: (doc: Document) => Element[];
  /** Remove selectors scoped inside container before collecting blocks */
  removeSelectors?: string[];
  /** Lead paragraph inside container that should be extracted, removed from container, and prepended */
  introInsideSelector?: string;
  /** Lead paragraph elsewhere in doc (outside container) to prepend if missing */
  leadSelectors?: string[];
  /** Title selectors in priority order */
  titleSelectors?: string[];
  /** Author selectors in priority order */
  authorSelectors?: string[];
  /** Remove paragraphs/list items made almost entirely of a link */
  stripLinkOnlyBlocks?: boolean;
  /** Remove <li> containing only a single <a> */
  stripLinkOnlyLi?: boolean;
  /** Extra portal-specific block filter */
  filterBlock?: (block: ReaderBlock) => boolean;
}

const STANDARD_SINGLE_NEWS_REMOVE = [
  '.font-size-action',
  '.full-news-label',
  '.single-news-tags',
  '.single-news-sidebar',
  '.single-news-author',
  '.tags-wrapper',
  '.tags-box',
  '.tags',
  '.google-source-wrapper',
  '.banner',
  '.banner-wrapper',
  '.wrapperAd',
  '.single-news-share',
  '.single-news-comments',
  '.comments-title',
  '.btn-center',
  '.related-news',
  '.related-articles',
  '.live-blog-box',
  '.newsletter-box',
  '.news-item-data',
  '.footer-info',
  '.article-paywall-rest',
  '.linkedin-banner',
  '.wp-embedded-content',
  'script',
  'style',
];

function hostEqualsOrSub(hostname: string, root: string): boolean {
  return hostname === root || hostname.endsWith(`.${root}`);
}

const PORTAL_RULES: PortalRule[] = [
  {
    id: 'sportal',
    siteName: 'Sportal',
    matchHost: (h) => h === 'sportal.blic.rs',
    collectElements: (doc) => {
      const legacy = doc.querySelector('.article__text');
      if (legacy) return [legacy];
      const blocks = Array.from(doc.querySelectorAll('main .max-w-155.font-default'));
      return blocks;
    },
    removeSelectors: [
      '.article__related',
      '.audio-player',
      '.article__images',
      '.pulsembed_embed',
      '.news__image',
      '[class*="bg-blue-50"]',
      '[class*="bg-red-50"]',
      'script',
      'style',
    ],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1'],
    filterBlock: (b) => !/^(?:BONUS\s+)?VIDEO\b/i.test(b.text),
  },
  {
    id: 'blic',
    siteName: 'Blic',
    matchHost: (h) => hostEqualsOrSub(h, 'blic.rs') && h !== 'sportal.blic.rs',
    contentSelectors: ['.article__text'],
    removeSelectors: [
      '.article__author',
      '.audio-player',
      '.article__related',
      '.article__images',
      '.pulsembed_embed',
      '.news__image',
      'article.news',
      '.banner',
      '.wrapperAd',
      'script',
      'style',
    ],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1.article__title', 'h1'],
    authorSelectors: ['.article__author-name'],
    filterBlock: (b) => !/^BONUS\s+VIDEO\s*:/i.test(b.text),
  },
  {
    id: 'b92',
    siteName: 'B92',
    matchHost: (h) => hostEqualsOrSub(h, 'b92.net'),
    contentSelectors: ['.single-news-content'],
    removeSelectors: STANDARD_SINGLE_NEWS_REMOVE,
    leadSelectors: ['.single-news-short-description'],
    titleSelectors: ['h1.single-news-title', 'h1'],
    authorSelectors: ['.single-news-author', '.author-source'],
    stripLinkOnlyLi: true,
  },
  {
    id: 'tanjug',
    siteName: 'Tanjug',
    matchHost: (h) => hostEqualsOrSub(h, 'tanjug.rs'),
    contentSelectors: ['.single-news-content'],
    removeSelectors: STANDARD_SINGLE_NEWS_REMOVE,
    titleSelectors: ['h1.single-news-title', 'h1'],
  },
  {
    id: 'bloombergadria',
    siteName: 'Bloomberg Adria',
    matchHost: (h) => hostEqualsOrSub(h, 'bloombergadria.com'),
    contentSelectors: ['.single-news-content'],
    removeSelectors: STANDARD_SINGLE_NEWS_REMOVE,
    leadSelectors: ['.single-news-short-description'],
    titleSelectors: ['h1.single-news-title', 'h1'],
    authorSelectors: ['.single-news-author', '.author-source'],
    filterBlock: (b) => !/^Linkedin pretraživač može ograničiti/i.test(b.text),
  },
  {
    id: 'balkangreen',
    siteName: 'Balkan Green Energy News',
    matchHost: (h) => hostEqualsOrSub(h, 'balkangreenenergynews.com'),
    contentSelectors: ['.single-news-content'],
    removeSelectors: STANDARD_SINGLE_NEWS_REMOVE,
    leadSelectors: ['.single-news-short-description'],
    titleSelectors: ['h1.single-news-title', 'h1'],
    authorSelectors: ['.single-news-author', '.author-source'],
  },
  {
    id: 'novaekonomija',
    siteName: 'Nova Ekonomija',
    matchHost: (h) => hostEqualsOrSub(h, 'novaekonomija.rs'),
    contentSelectors: ['.single-news-content', '.single-news-box'],
    removeSelectors: STANDARD_SINGLE_NEWS_REMOVE,
    titleSelectors: ['h1.single-news-title', 'h1'],
    authorSelectors: ['.single-news-author'],
  },
  {
    id: 'danas',
    siteName: 'Danas',
    matchHost: (h) => h === 'danas.rs' || h === 'www.danas.rs',
    contentSelectors: ['.post-content'],
    introInsideSelector: '.post-intro-content',
    removeSelectors: [
      '.post-featured-image',
      '.social-share-sticky',
      '.social-share',
      '.social-share-bottom',
      '.post-disclaimer',
      '.comment-form',
      '.comment-thread',
      '.widget',
      '.block-widget',
      '.widget_text',
      '.embed-container',
      '.wp-embedded-content',
      '.code-block',
      '.tags',
      'script',
      'style',
    ],
    titleSelectors: ['h1'],
    authorSelectors: ['.post-author [rel="author"]', '.post-author a', '.author-name'],
    filterBlock: (b) =>
      !/^Pratite nas na našoj Facebook\b|^Pretplatite se na PDF izdanje\b|^Naslovna strana Danasa\b|^Klub čitalaca Danasa\b|^Pretplati se i postani deo Kluba/i.test(
        b.text,
      ),
  },
  {
    id: 'forbes',
    siteName: 'Forbes Srbija',
    matchHost: (h) => h === 'forbes.n1info.rs',
    contentSelectors: ['.post-editor-content'],
    removeSelectors: [
      '.ad-loading-placeholder',
      '.social-share-bar',
      '.tags-article-block-wrapper',
      '.related-news',
      'script',
      'style',
    ],
    titleSelectors: ['h1'],
  },
  {
    id: 'sportklub',
    siteName: 'Sport Klub',
    matchHost: (h) => hostEqualsOrSub(h, 'sportklub.rs') || h === 'sportklub.n1info.rs',
    contentSelectors: ['.entry-content'],
    removeSelectors: [
      '.uc-social-bar',
      '.uc-embed',
      '.banner-placeholder',
      '.tags',
      '.related-news',
      'script',
      'style',
    ],
    titleSelectors: ['h1'],
  },
  {
    id: 'n1',
    siteName: 'N1',
    matchHost: (h) => h === 'n1info.rs' || h === 'www.n1info.rs',
    collectElements: (doc) => {
      const wrapper = doc.querySelector('article.article-wrapper');
      if (!wrapper) return [];
      const lead = wrapper.querySelector('p.font-semibold');
      const ordered = Array.from(
        wrapper.querySelectorAll('.entry-header h2, .entry-header h3, .rich-text-block'),
      );
      if (ordered.length > 0) {
        return lead ? [lead, ...ordered] : ordered;
      }
      return lead ? [lead] : [];
    },
    removeSelectors: [
      '.ad-loading-placeholder',
      '.social-share-bar',
      '.tags-article-block-wrapper',
      '.live-blog-header',
      '.uc-social-bar',
      'script',
      'style',
      'template',
    ],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1'],
  },
  {
    id: 'nova',
    siteName: 'Nova.rs',
    matchHost: (h) => h === 'nova.rs' || h === 'www.nova.rs',
    collectElements: (doc) => {
      const wrapper = doc.querySelector('article.article-wrapper');
      if (!wrapper) return [];
      const lead = wrapper.querySelector('p.font-semibold');
      const ordered = Array.from(
        wrapper.querySelectorAll('.entry-header h2, .entry-header h3, .rich-text-block'),
      );
      if (ordered.length > 0) {
        return lead ? [lead, ...ordered] : ordered;
      }
      return lead ? [lead] : [];
    },
    removeSelectors: [
      '.ad-loading-placeholder',
      '.social-share-bar',
      '.tags-article-block-wrapper',
      '.live-blog-header',
      'script',
      'style',
      'template',
    ],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1'],
  },
  {
    id: 'telegraf',
    siteName: 'Telegraf',
    matchHost: (h) => hostEqualsOrSub(h, 'telegraf.rs'),
    contentSelectors: ['.article-content'],
    removeSelectors: [
      '.gam-mobile-position',
      '.gam-mobile-and-desktop-position',
      '.related-widget-wrapper',
      '.recommended-widget-wrapper',
      '.send-message-wrapper',
      '.article-tags',
      '.tags',
      'script',
      'style',
    ],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1'],
    filterBlock: (b) => !/^\(Telegraf\.rs\)$/i.test(b.text),
  },
  {
    id: 'kurir',
    siteName: 'Kurir',
    matchHost: (h) => hostEqualsOrSub(h, 'kurir.rs'),
    contentSelectors: ['.article-body'],
    leadSelectors: ['.article-lead'],
    removeSelectors: [
      '.audioStory',
      '.article-ad',
      '.article-gallery',
      '.related-news__wrap',
      '.embed-video',
      '.nl-card__content',
      '.article-author',
      '.article-image',
      '.tags',
      'script',
      'style',
    ],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1'],
    authorSelectors: ['.article-author a', '.article-author'],
    filterBlock: (b) => !/^Izvor:\s*Kurir televizija/i.test(b.text),
  },
  {
    id: 'rts',
    siteName: 'RTS',
    matchHost: (h) => hostEqualsOrSub(h, 'rts.rs'),
    contentSelectors: ['.story-wrapper'],
    removeSelectors: [
      '.ttsWrapper',
      '.storyInfo',
      '#sharer',
      '.banner-E',
      '.tags',
      '.tagRelated',
      '.storyInfoBlock',
      'script',
      'style',
    ],
    titleSelectors: ['h1.storyMainTitle', 'h1'],
    filterBlock: (b) =>
      !/^Везани чланци$/i.test(b.text) &&
      !/^(?:понедељак|уторак|среда|четвртак|петак|субота|недеља),\s*\d{1,2}\.\d{1,2}\.\d{4}/i.test(
        b.text,
      ),
  },
  {
    id: 'beta',
    siteName: 'Beta',
    matchHost: (h) => hostEqualsOrSub(h, 'beta.rs'),
    contentSelectors: ['.content.text-dark', '.content'],
    removeSelectors: ['.tags', '.related-news', 'script', 'style'],
    titleSelectors: ['h1'],
    filterBlock: (b) => !/access_time\s*\d{1,2}:\d{2}/i.test(b.text),
  },
  {
    id: 'juznevesti',
    siteName: 'Južne vesti',
    matchHost: (h) => hostEqualsOrSub(h, 'juznevesti.com'),
    contentSelectors: ['.prose.max-w-none:not(.mb-2xl)'],
    removeSelectors: ['.newsletter-form-wrapper', 'form.comment-form', '.comments', '.mb-2xl', 'script', 'style'],
    titleSelectors: ['h1'],
  },
  {
    id: 'vreme',
    siteName: 'Vreme',
    matchHost: (h) => hostEqualsOrSub(h, 'vreme.com'),
    contentSelectors: ['.single-news-full-content'],
    removeSelectors: ['.wp-embedded-content', '.single-news-tags', '.newsletter-box', '.related-news', 'script', 'style'],
    titleSelectors: ['h1'],
  },
  {
    id: 'cins',
    siteName: 'CINS',
    matchHost: (h) => hostEqualsOrSub(h, 'cins.rs'),
    contentSelectors: ['.entry-content.clear', '.entry-content'],
    removeSelectors: ['.newsletter-box', '.thankyou-notice', '.wp-embedded-content', '.sharedaddy', 'script', 'style'],
    titleSelectors: ['h1'],
  },
  {
    id: 'ozonpress',
    siteName: 'Ozon Press',
    matchHost: (h) => hostEqualsOrSub(h, 'ozonpress.net'),
    contentSelectors: ['.blog-content'],
    removeSelectors: ['form.comment-form', '.wp-embedded-content', '.related-news', 'script', 'style'],
    titleSelectors: ['h1'],
  },
  {
    id: 'itvesti',
    siteName: 'IT Vesti',
    matchHost: (h) => hostEqualsOrSub(h, 'itvesti.info'),
    contentSelectors: ['.post-body.entry-content', '.post-body'],
    removeSelectors: ['.post-footer', '.post-share-buttons', '.related-posts', 'script', 'style'],
    titleSelectors: ['h1.post-title', 'h3.post-title', 'h1'],
  },
  {
    id: 'glassumadije',
    siteName: 'Glas Šumadije',
    matchHost: (h) => hostEqualsOrSub(h, 'glassumadije.rs'),
    contentSelectors: ['.entry-content'],
    removeSelectors: ['.comments-area', 'form.comment-form', '.wp-embedded-content', 'script', 'style'],
    titleSelectors: ['h1'],
  },
  {
    id: 'rse',
    siteName: 'Radio Slobodna Evropa',
    matchHost: (h) => hostEqualsOrSub(h, 'slobodnaevropa.org'),
    contentSelectors: ['.wsw'],
    leadSelectors: ['.intro', '.pg-head__intro'],
    removeSelectors: ['.copy-to-clipboard', '.share', '.media-pholder', '.wsw__embed', 'script', 'style'],
    titleSelectors: ['h1.title', 'h1'],
    filterBlock: (b) => !/^Podelite$/i.test(b.text),
  },
  {
    id: 'bbc',
    siteName: 'BBC News na srpskom',
    matchHost: (h) => hostEqualsOrSub(h, 'bbc.com') || hostEqualsOrSub(h, 'bbc.co.uk'),
    collectElements: (doc) => {
      const main = doc.querySelector('main');
      if (!main) return [];
      return Array.from(main.querySelectorAll(':scope > div > p, :scope > div > h2, :scope > div > h3, :scope > div > ul, :scope > div > blockquote'));
    },
    removeSelectors: ['figure', 'figcaption', 'aside', 'nav', 'script', 'style'],
    stripLinkOnlyBlocks: true,
    stripLinkOnlyLi: true,
    titleSelectors: ['main h1', 'h1'],
    filterBlock: (b) =>
      !/^Autor fotografije\b/i.test(b.text) &&
      !/^BBC na srpskom je od sada\b/i.test(b.text) &&
      !/^Pratite nas na Fejsbuku\b/i.test(b.text) &&
      !/^Ako imate predlog teme za nas\b/i.test(b.text) &&
      !/^Možda će vas zanimati\b/i.test(b.text),
  },
  {
    id: 'dw',
    siteName: 'Deutsche Welle',
    matchHost: (h) => hostEqualsOrSub(h, 'dw.com'),
    contentSelectors: ['.rich-text'],
    leadSelectors: ['.teaser-text', 'p.teaser-text'],
    authorSelectors: ['.author-details', '.author-name', '[rel="author"]'],
    removeSelectors: ['.advertisement', '.ad-container', '.sharing', 'figure', 'script', 'style'],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1'],
    filterBlock: (b) => !/^Priredio:|^Pratite nas|^DW\s+na\s+/i.test(b.text),
  },
  {
    id: 'aljazeera',
    siteName: 'Al Jazeera Balkans',
    matchHost: (h) => hostEqualsOrSub(h, 'aljazeera.net'),
    contentSelectors: ['.wysiwyg'],
    leadSelectors: ['.article__subhead'],
    authorSelectors: ['.article-author-name', '.author-link'],
    removeSelectors: ['.more-on', '.article-inline-related', '.ads', 'figure', 'script', 'style'],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1'],
    filterBlock: (b) => !/^Izvor:\s*Al Jazeera|^Pratite nas\b/i.test(b.text),
  },
  {
    id: 'insajder',
    siteName: 'Insajder',
    matchHost: (h) => hostEqualsOrSub(h, 'insajder.net'),
    contentSelectors: ['article'],
    removeSelectors: ['figure', 'figcaption', '.share', '.tags', '.related', 'script', 'style'],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1'],
    filterBlock: (b) => !(b.text.length < 70 && /,\s*foto\s*:/i.test(b.text)),
  },
  {
    id: 'novosti',
    siteName: 'Večernje novosti',
    matchHost: (h) => hostEqualsOrSub(h, 'novosti.rs'),
    contentSelectors: ['.single-news-content'],
    removeSelectors: STANDARD_SINGLE_NEWS_REMOVE,
    leadSelectors: ['.single-news-short-description'],
    titleSelectors: ['h1.single-news-title', 'h1'],
    authorSelectors: ['.single-news-author', '.author-source'],
    filterBlock: (b) => !/^Pratite nas i putem iOS i android aplikacije/i.test(b.text),
  },
  {
    id: 'mondo',
    siteName: 'Mondo',
    matchHost: (h) => hostEqualsOrSub(h, 'mondo.rs'),
    contentSelectors: ['.article-body'],
    leadSelectors: ['.article-header-lead', '.article-lead'],
    removeSelectors: ['.article-ad', '.related-news__wrap', '.audioStory', '.embed-video', '.tags', '.article-author', '.article-image', 'script', 'style'],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1'],
    filterBlock: (b) => !/^Svet poznatih nadohvat ruke\b|^Pratite nas na\b/i.test(b.text),
  },
  {
    id: 'dnevnik',
    siteName: 'Dnevnik',
    matchHost: (h) => hostEqualsOrSub(h, 'dnevnik.rs'),
    contentSelectors: ['article'],
    removeSelectors: ['figure', '.tags', '.share', '.related', 'script', 'style'],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1'],
  },
  {
    id: 'espreso',
    siteName: 'Espreso',
    matchHost: (h) => hostEqualsOrSub(h, 'espreso.co.rs'),
    contentSelectors: ['article'],
    removeSelectors: ['.related-news', '.article-ad', '.embed-video', '.tags', '.social-share', 'figure', 'script', 'style'],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1'],
    filterBlock: (b) => !/^\(Espreso(?:\/|\))/i.test(b.text),
  },
  {
    id: 'novimagazin',
    siteName: 'Novi magazin',
    matchHost: (h) => hostEqualsOrSub(h, 'novimagazin.rs'),
    contentSelectors: ['.tdb_single_content .tdb-block-inner', 'article'],
    removeSelectors: ['form', '#respond', '.comment-respond', '.comments-area', '.td-post-sharing', '.tdb-post-meta', 'script', 'style'],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1.tdb-title-text', 'h1'],
    filterBlock: (b) => !/ak_js_1|document\.getElementById/i.test(b.text),
  },
  {
    id: 'meridiansport',
    siteName: 'Meridian Sport',
    matchHost: (h) => hostEqualsOrSub(h, 'meridiansport.rs'),
    contentSelectors: ['.entry-content', 'article'],
    removeSelectors: ['.sharedaddy', '.related-posts', '.tags', '.comments-area', 'figure', 'script', 'style'],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1'],
  },
  {
    id: 'masina',
    siteName: 'Mašina',
    matchHost: (h) => hostEqualsOrSub(h, 'masina.rs'),
    contentSelectors: ['.entry-content'],
    removeSelectors: ['.sharedaddy', '.related-posts', '.tags', '.donation', 'script', 'style'],
    stripLinkOnlyBlocks: true,
    titleSelectors: ['h1'],
    filterBlock: (b) =>
      !/^Svaka individualna donacija nam pomaže\b|^Doniraj iz zemlje|^Podrži nezavisno novinarstvo$/i.test(
        b.text,
      ),
  },
];

function isLinkOnlyNode(node: Element): boolean {
  const nodeText = cleanDecodedText(node.textContent || '');
  if (!nodeText) return true;

  const anchors = node.querySelectorAll('a');
  if (anchors.length === 1) {
    const linkText = cleanDecodedText(anchors[0].textContent || '');
    const linkRatio = linkText.length / Math.max(1, nodeText.length);
    if (
      linkText &&
      (linkRatio >= 0.85 ||
        (linkText.length >= 25 && /pratite u našem (?:blogu|uživo)/i.test(nodeText)))
    ) {
      return true;
    }
  }
  return false;
}

function isGlobalNoiseText(text: string): boolean {
  if (!text) return true;
  return GLOBAL_NOISE_TEXT_PATTERNS.some((pattern) => pattern.test(text));
}

export function cleanArticleDom(doc: Document): void {
  doc.querySelectorAll(GLOBAL_NOISE_SELECTORS.join(', ')).forEach((el) => el.remove());
}

export function filterReaderBlocks(
  blocks: ReaderBlock[],
  extraFilter?: (block: ReaderBlock) => boolean,
): ReaderBlock[] {
  return blocks
    .filter((block) => {
      if (isGlobalNoiseText(block.text)) return false;
      if (extraFilter && !extraFilter(block)) return false;
      return true;
    })
    .slice(0, 80);
}

export function cleanByline(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = cleanDecodedText(raw)
    .replace(/^(Autor|Izvor)\s*:\s*/i, '')
    .replace(/(Pon|Uto|Sre|Čet|Pet|Sub|Ned),?\s*\d{1,2}\.\d{1,2}\.\d{4}\.?.*$/i, '')
    .replace(/Komentariši.*$/i, '')
    .trim();
  return cleaned || null;
}

function extractBlocksFromRoots(
  roots: Element[],
  options: {
    stripLinkOnlyBlocks?: boolean;
    stripLinkOnlyLi?: boolean;
    filterBlock?: (block: ReaderBlock) => boolean;
  },
): ReaderBlock[] {
  const blocks: ReaderBlock[] = [];
  const seenText = new Set<string>();
  const seenNodes = new Set<Element>();

  const pushNode = (el: Element) => {
    if (seenNodes.has(el)) return;
    seenNodes.add(el);

    const tag = el.tagName.toLowerCase();
    if (tag === 'li' && options.stripLinkOnlyLi) {
      const link =
        el.children.length === 1 && el.children[0].tagName === 'A' ? el.children[0] : null;
      if (link && (el.textContent || '').trim() === (link.textContent || '').trim()) {
        return;
      }
    }
    if ((tag === 'p' || tag === 'li') && options.stripLinkOnlyBlocks && isLinkOnlyNode(el)) {
      return;
    }

    const text = cleanDecodedText(el.textContent || '');
    if (text.length < 18) return;
    if (seenText.has(text)) return;
    seenText.add(text);

    let type: ReaderBlock['type'] = 'p';
    if (tag === 'h2') type = 'h2';
    else if (tag === 'h3' || tag === 'h4') type = 'h3';
    else if (tag === 'blockquote') type = 'blockquote';
    else if (tag === 'li') type = 'li';

    blocks.push({type, text});
  };

  for (const root of roots) {
    const tag = root.tagName.toLowerCase();
    if (tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'p' || tag === 'blockquote' || tag === 'li') {
      pushNode(root);
      continue;
    }

    const elements = root.querySelectorAll('h2, h3, h4, p, blockquote, li');
    elements.forEach((el) => pushNode(el));
  }

  return filterReaderBlocks(blocks, options.filterBlock);
}

function extractTitle(doc: Document, selectors: string[] = ['h1']): string {
  for (const sel of selectors) {
    const el = doc.querySelector(sel);
    if (!el) continue;
    const clone = el.cloneNode(true) as Element;
    clone.querySelectorAll('.live-label, .live-dot').forEach((n) => n.remove());
    const text = cleanDecodedText(clone.textContent || '');
    if (text) return text;
  }
  const ogTitle = doc.querySelector('meta[property="og:title"]')?.getAttribute('content');
  return cleanDecodedText(ogTitle || doc.title || '');
}

function extractAuthor(doc: Document, selectors: string[] = []): string | null {
  for (const sel of selectors) {
    const text = doc.querySelector(sel)?.textContent;
    const cleaned = cleanByline(text);
    if (cleaned) return cleaned;
  }
  return null;
}

export function extractPortalArticle(
  doc: Document,
  currentUrl: URL,
  leadImage: string | null,
): ParsedArticleResponse | null {
  const hostname = currentUrl.hostname.toLowerCase();
  const rule = PORTAL_RULES.find((r) => r.matchHost(hostname));
  if (!rule) return null;

  let roots: Element[] = [];
  if (rule.collectElements) {
    roots = rule.collectElements(doc);
  } else if (rule.contentSelectors) {
    for (const sel of rule.contentSelectors) {
      const found = doc.querySelector(sel);
      if (found) {
        roots = [found];
        break;
      }
    }
  }

  if (roots.length === 0) return null;

  // Clean noise selectors within matched roots
  if (rule.removeSelectors && rule.removeSelectors.length > 0) {
    const removeSel = rule.removeSelectors.join(', ');
    for (const root of roots) {
      root.querySelectorAll(removeSel).forEach((el) => el.remove());
    }
  }

  let introText = '';
  if (rule.introInsideSelector && roots[0]) {
    const introEl = roots[0].querySelector(rule.introInsideSelector);
    if (introEl) {
      introText = cleanDecodedText(introEl.textContent || '');
      roots[0].querySelectorAll(rule.introInsideSelector).forEach((el) => el.remove());
    }
  }

  const blocks = extractBlocksFromRoots(roots, {
    stripLinkOnlyBlocks: rule.stripLinkOnlyBlocks,
    stripLinkOnlyLi: rule.stripLinkOnlyLi,
    filterBlock: rule.filterBlock,
  });

  if (introText.length >= 20) {
    const prefix = introText.slice(0, 40).toLowerCase();
    if (!blocks[0] || !blocks[0].text.toLowerCase().startsWith(prefix)) {
      blocks.unshift({type: 'p', text: introText});
    }
  }

  if (rule.leadSelectors) {
    for (const sel of rule.leadSelectors) {
      const leadText = cleanDecodedText(doc.querySelector(sel)?.textContent || '');
      if (leadText.length >= 20) {
        const prefix = leadText.slice(0, 40).toLowerCase();
        if (!blocks[0] || !blocks[0].text.toLowerCase().startsWith(prefix)) {
          blocks.unshift({type: 'p', text: leadText});
        }
        break;
      }
    }
  }

  if (blocks.length === 0) {
    return null;
  }

  const title = extractTitle(doc, rule.titleSelectors);
  const byline = extractAuthor(doc, rule.authorSelectors);
  const publishedTime =
    doc.querySelector('meta[property="article:published_time"]')?.getAttribute('content') || null;

  return {
    title,
    byline,
    siteName: rule.siteName,
    publishedTime,
    leadImage,
    excerpt: null,
    blocks: blocks.slice(0, 80),
    url: currentUrl.toString(),
    fallbackOnly: false,
  };
}
