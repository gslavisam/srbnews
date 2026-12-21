import type {NewsCategory} from '../shared/types.ts';

export type ArticleCategory = Exclude<NewsCategory, 'SVE'>;

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'dj', е: 'e', ж: 'z',
  з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n',
  њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'c', у: 'u',
  ф: 'f', х: 'h', ц: 'c', ч: 'c', џ: 'dz', ш: 's',
};

export function normalizeSerbianAscii(input: string): string {
  if (!input) return '';
  let out = '';
  const lower = input.toLowerCase();
  for (let i = 0; i < lower.length; i++) {
    const ch = lower[i];
    if (CYRILLIC_TO_LATIN[ch]) {
      out += CYRILLIC_TO_LATIN[ch];
    } else if (ch === 'đ') {
      out += 'dj';
    } else if (ch === 'ž') {
      out += 'z';
    } else if (ch === 'č' || ch === 'ć') {
      out += 'c';
    } else if (ch === 'š') {
      out += 's';
    } else {
      out += ch;
    }
  }
  return out;
}

// Specialist sources or dedicated sub-feeds whose category should never be overridden
const LOCKED_SPECIALIST_SOURCES = new Set([
  'sportklub',
  'sportske',
  'sportal',
  'forbes',
  'bloombergadria',
  'balkangreen',
  'biznisrs',
  'novaekonomija',
  'benchmark',
  'benchmark-forum',
  'netokracija',
  'itvesti',
  'kurir-basara',
  'kurir-licni-stav',
  'pescanik',
  'citymagazine',
]);

const WEEKLY_SOURCE_IDS = new Set(['nin', 'vreme', 'radar', 'nedeljnik']);

interface PathRule {
  pattern: RegExp;
  category: ArticleCategory;
}

const URL_PATH_RULES: PathRule[] = [
  {
    pattern:
      /\/(sport|fudbal|kosarka|tenis|atletika|rukomet|odbojka|vaterpolo|evroliga|superliga|moto-sport|automoto-sport|borilacki-sportovi|zimski-sportovi)(?:\/|$)/i,
    category: 'SPORT',
  },
  {
    pattern:
      /\/(biznis|info-biz|ekonomija|privreda|finansije|trziste|berza|kompanije|energetika|makroekonomija|preduzetnistvo|novac|posao)(?:\/|$)/i,
    category: 'BIZNIS',
  },
  {
    pattern:
      /\/(tehnologija|tehnologije|tehno|tehnopolis|nauka|it-svet|nauka-i-tehnologija|digital|softver|hardver|gejming|internet|ai)(?:\/|$)/i,
    category: 'TEHNOLOGIJA',
  },
  {
    pattern:
      /\/(kultura|kultura-radar|umetnost|pozoriste|knjizevnost|film|izlozbe|muzika-i-film|scena-kultura)(?:\/|$)/i,
    category: 'KULTURA',
  },
  {
    pattern:
      /\/(zabava|zanimljivosti|stars|showbiz|soubiz|jetset|slobodno-vreme|lifestyle|zivot|magazin|ona|horoskop|poznati|estrada|ljubimci)(?:\/|$)/i,
    category: 'ZABAVA',
  },
  {
    pattern:
      /\/(kolumne|kolumna|pogledi|licni-stav|komentar|komentari|dijalog|misljenja|stav|intervju|intervjui|analize)(?:\/|$)/i,
    category: 'KOLUMNE',
  },
];

const TAG_CATEGORY_MAP: Array<{pattern: RegExp; category: ArticleCategory}> = [
  {
    pattern:
      /^(sport|fudbal|kosarka|tenis|atletika|rukomet|odbojka|vaterpolo|evroliga|superliga|nba|premier liga|liga sampiona)$/i,
    category: 'SPORT',
  },
  {
    pattern:
      /^(biznis|ekonomija|privreda|finansije|novac|energetika|trziste|bankarstvo|preduzetnistvo)$/i,
    category: 'BIZNIS',
  },
  {
    pattern:
      /^(tehnologija|tehno|tehnopolis|nauka i tehnologija|it|it svet|vestacka inteligencija|gejming|digital)$/i,
    category: 'TEHNOLOGIJA',
  },
  {
    pattern: /^(kultura|umetnost|knjizevnost|pozoriste|film|izlozbe)$/i,
    category: 'KULTURA',
  },
  {
    pattern:
      /^(zabava|stars|showbiz|soubiz|slobodno vreme|lifestyle|ona|zivot|svet zivotinja|horoskop|poznati|estrada)$/i,
    category: 'ZABAVA',
  },
  {
    pattern:
      /^(kolumne|kolumna|komentar|komentari|dijalog|misljenja|licni stav|stav|intervju|intervjui|esej)$/i,
    category: 'KOLUMNE',
  },
];

interface KeywordRule {
  stem: RegExp;
  weight: number;
}

const KEYWORD_RULES: Record<Exclude<ArticleCategory, 'VESTI'>, KeywordRule[]> = {
  SPORT: [
    {stem: /\b(fudbal|kosark|tenis|vaterpol|odbojk|rukomet|atletik|boks|plivanj)\w*/g, weight: 2},
    {stem: /\b(partizan|crven[ae] zvezd|djokovic|jokic|bogdanovic|doncic|alcaraz|siner)\w*/g, weight: 2},
    {stem: /\b(evrolig|superlig|premijer lig|liga sampiona|nba|wta|atp|uefa|fifa|fiba|mundijal|olimpij)\w*/g, weight: 2},
    {stem: /\b(trener|selektor|golman|napadac|vezista|plejmejker|stadion|utakmic|mec|derbi|turnir|medalja|trofej|poena|asistencij|skokova|golova|penal)\w*/g, weight: 1},
  ],
  BIZNIS: [
    {stem: /\b(narodna banka|nbs|inflacij|bdp|recesij|kamatn[ae] stop|kreditn|hipotek|berz[ae]|akcij[ae]|dividende)\w*/g, weight: 2},
    {stem: /\b(minimalac|prosecn[ae] plat|penzij|porez|pdv|akciz|fiskaln|budzet|javni dug|subvencij|tender|javn[ae] nabavk)\w*/g, weight: 1.5},
    {stem: /\b(izvoz|uvoz|investicij|strani ulagac|fabrika|preduzetni|kompanij|akvizicij|stecaj|poskupljenj|pojeftinjenj|cena goriva|cena struje|kurs evra)\w*/g, weight: 1.5},
  ],
  TEHNOLOGIJA: [
    {stem: /\b(vestack[ae] inteligencij|openai|chatgpt|gemini|claude|nvidia|apple|iphone|android|samsung|microsoft|google|meta|whatsapp|instagram|tiktok)\w*/g, weight: 2},
    {stem: /\b(softver|hardver|aplikacij|pametn[ih] telefon|procesor|grafick[ae] kart|cyber|haker|sajber|kriptovalut|bitkoin|startap|kvantn|poluprovodnik)\w*/g, weight: 2},
    {stem: /\b(azuriranj|operativni sistem|windows|linux|macos|browser|pretrazivac|algoritam|server|cloud|robotik)\w*/g, weight: 1.5},
  ],
  KULTURA: [
    {stem: /\b(pozorist|predstav[ae]|premijer[ae]|izlozb[ae]|muzej|galerij|knjizevn|roman|pesnik|pisac|nagrada za knjizevnost|nin-ov|fest|bitef|belf|bemus|sajam knjiga)\w*/g, weight: 2},
    {stem: /\b(film|reditelj|kinematograf|filharmonij|simfonijsk|opera|balet|slikar|vajar|arheolog|spomenik kulture)\w*/g, weight: 1.5},
  ],
  ZABAVA: [
    {stem: /\b(rijaliti|zadruga|elita|evrovizij|pesma za evroviziju|horoskop|astrolo|zvezde granda)\w*/g, weight: 2},
    {stem: /\b(estrada|pevacica|pevac|starleta|razvod|vencanje|trudnoca|glamour|moda|recept|saveti za|putovanja|destinacij)\w*/g, weight: 1.5},
  ],
  KOLUMNE: [
    {stem: /\b(kolumna|licni stav|komentar dana|intervju nedelje|intervju za|u svom komentaru|autorski tekst)\w*/g, weight: 2.5},
  ],
};

function classifyByKeywords(
  title: string,
  summary: string,
  minScore = 2.6,
): ArticleCategory | null {
  const normTitle = normalizeSerbianAscii(title);
  const normSummary = normalizeSerbianAscii(summary);

  let bestCat: Exclude<ArticleCategory, 'VESTI'> | null = null;
  let bestScore = 0;

  const categories = Object.keys(KEYWORD_RULES) as Array<Exclude<ArticleCategory, 'VESTI'>>;
  for (const cat of categories) {
    let score = 0;
    for (const rule of KEYWORD_RULES[cat]) {
      rule.stem.lastIndex = 0;
      const titleMatches = normTitle.match(rule.stem);
      if (titleMatches) {
        score += Math.min(2, titleMatches.length) * rule.weight * 1.4;
      }
      rule.stem.lastIndex = 0;
      const summaryMatches = normSummary.match(rule.stem);
      if (summaryMatches) {
        score += Math.min(2, summaryMatches.length) * rule.weight * 0.7;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCat = cat;
    }
  }

  // Require strong enough confidence so general news mentioning a single peripheral word isn't flipped
  return bestScore >= minScore ? bestCat : null;
}

export interface ClassifyArticleInput {
  sourceId: string;
  feedCategory: ArticleCategory;
  link: string;
  title: string;
  summary: string;
  rssCategories?: string[];
}

export function classifyArticleCategory(input: ClassifyArticleInput): ArticleCategory {
  const {sourceId, feedCategory, link, title, summary, rssCategories = []} = input;

  // 1. Respect specialist sources and explicit non-general dedicated sub-feeds
  if (LOCKED_SPECIALIST_SOURCES.has(sourceId)) {
    return feedCategory;
  }
  if (feedCategory !== 'VESTI' && feedCategory !== 'KOLUMNE') {
    return feedCategory;
  }

  // Extract normalized URL path and normalized RSS category tags
  let pathname = '';
  try {
    pathname = normalizeSerbianAscii(new URL(link).pathname);
  } catch {
    pathname = normalizeSerbianAscii(link);
  }

  const normalizedTags = rssCategories
    .map((c) => normalizeSerbianAscii(c).trim())
    .filter(Boolean);

  // Weather forecasts (even when placed under /magazin/) belong in VESTI
  if (/\/vremenska-prognoza(?:\/|$)/i.test(pathname)) {
    return 'VESTI';
  }

  // 2. Check explicit URL path section hints (Combination step 1a)
  let pathCategory: ArticleCategory | null = null;
  for (const rule of URL_PATH_RULES) {
    if (rule.pattern.test(pathname)) {
      pathCategory = rule.category;
      break;
    }
  }

  // 3. Check RSS <category> tag hints (Combination step 1b)
  let tagCategory: ArticleCategory | null = null;
  for (const tag of normalizedTags) {
    for (const rule of TAG_CATEGORY_MAP) {
      if (rule.pattern.test(tag)) {
        tagCategory = rule.category;
        break;
      }
    }
    if (tagCategory) break;
  }

  const hasExplicitGeneralNewsPath =
    /\/(?:vesti\/)?(drustvo|hronika|politika|svet|global|region|beograd|novi-sad|nis)\//i.test(
      pathname,
    );

  // Handle weekly magazines (NIN, Vreme, Radar, Nedeljnik):
  // Default is KOLUMNE, but reclassify clear news/culture/biznis/sport items accurately
  if (WEEKLY_SOURCE_IDS.has(sourceId)) {
    if (pathCategory === 'KOLUMNE' || tagCategory === 'KOLUMNE') {
      return 'KOLUMNE';
    }
    if (pathCategory && pathCategory !== 'VESTI') {
      return pathCategory;
    }
    if (tagCategory && tagCategory !== 'VESTI') {
      return tagCategory;
    }
    const hasNewsPath = /\/(vesti|drustvo|hronika|svet|global|region|politika)\//i.test(pathname);
    const hasNewsTag = normalizedTags.some((t) =>
      /^(vesti|najnovije vesti|drustvo|hronika|svet|global|region|politika)$/i.test(t),
    );
    const normTitle = normalizeSerbianAscii(title);
    const looksLikeOpinion =
      /\b(kolumna|intervju|komentar|licni stav|analiza|zasto|esej|razgovor|pise)\b/i.test(
        normTitle,
      );
    const looksLikeDailyBulletin =
      !looksLikeOpinion &&
      /\b(saopstio|saopstila|saopstenje|stavio na raspolaganje|uhapsen|poginuo|poginul|povredjen|evakuisan|traga se|obustavljen|otkazan|odlozen|upozorenje rhmz|apeluje)\b/i.test(
        normTitle,
      );

    if (hasNewsPath || hasNewsTag || looksLikeDailyBulletin) {
      const kw = classifyByKeywords(title, summary, hasExplicitGeneralNewsPath ? 4.2 : 2.6);
      return kw && kw !== 'KOLUMNE' ? kw : 'VESTI';
    }

    const kw = classifyByKeywords(title, summary);
    if (kw) return kw;

    return feedCategory;
  }

  // General VESTI feed from portals (N1, Danas, RTS, B92, Nova, Politika, Beta, Tanjug, Blic, Telegraf, Kurir, 021, etc.)
  if (pathCategory) return pathCategory;
  if (tagCategory) return tagCategory;

  // Fallback to Serbian keyword scoring (Combination step 2)
  const kwCategory = classifyByKeywords(title, summary, hasExplicitGeneralNewsPath ? 4.2 : 2.6);
  if (kwCategory) return kwCategory;

  return feedCategory;
}
