import {GoogleGenAI, Type} from '@google/genai';
import crypto from 'node:crypto';
import type {
  AiAnalysisData,
  AiAnalysisMode,
  AiAnalyzeResponse,
  AiArticleInput,
  AiBriefingSection,
  AiProviderId,
  AiProviderSelection,
  AiProvidersResponse,
  AiProviderStatus,
  AiTopicItem,
  NewsCategory,
} from '../shared/types.ts';

const DEFAULT_PROVIDER_ORDER: AiProviderId[] = [
  'anthropic',
  'nvidia',
  'gemini',
  'groq',
  'openrouter',
];

const VALID_CATEGORIES = new Set<Exclude<NewsCategory, 'SVE'>>([
  'VESTI',
  'KOLUMNE',
  'SPORT',
  'BIZNIS',
  'TEHNOLOGIJA',
  'KULTURA',
  'ZABAVA',
]);

const ANALYSIS_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 60;

interface CachedAnalysisEntry {
  expiresAt: number;
  response: Omit<AiAnalyzeResponse, 'cached'>;
}

const analysisCache = new Map<string, CachedAnalysisEntry>();

export class AiServiceError extends Error {
  status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = 'AiServiceError';
    this.status = status;
  }
}

function getProviderApiKey(provider: AiProviderId): string | undefined {
  switch (provider) {
    case 'anthropic':
      return process.env.ANTHROPIC_API_KEY?.trim() || undefined;
    case 'nvidia':
      return process.env.NVIDIA_API_KEY?.trim() || undefined;
    case 'gemini':
      return process.env.GEMINI_API_KEY?.trim() || undefined;
    case 'groq':
      return process.env.GROQ_API_KEY?.trim() || undefined;
    case 'openrouter':
      return process.env.OPENROUTER_API_KEY?.trim() || undefined;
  }
}

function getProviderDefaultModel(provider: AiProviderId): string {
  switch (provider) {
    case 'anthropic':
      return process.env.ANTHROPIC_MODEL?.trim() || 'claude-haiku-4-5';
    case 'nvidia':
      return process.env.NVIDIA_MODEL?.trim() || 'meta/llama-3.3-70b-instruct';
    case 'gemini':
      return process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';
    case 'groq':
      return process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile';
    case 'openrouter':
      return process.env.OPENROUTER_MODEL?.trim() || 'google/gemini-2.5-flash';
  }
}

function getProviderLabel(provider: AiProviderId): string {
  switch (provider) {
    case 'anthropic':
      return 'Anthropic Claude';
    case 'nvidia':
      return 'NVIDIA NIM';
    case 'gemini':
      return 'Google Gemini';
    case 'groq':
      return 'Groq';
    case 'openrouter':
      return 'OpenRouter';
  }
}

function getPreferredProviderOrder(): AiProviderId[] {
  const rawPref = (process.env.ACTIVE_AI_PROVIDER || process.env.AI_PROVIDER || '')
    .trim()
    .toLowerCase();
  const envPref = rawPref as AiProviderSelection;
  if (envPref && envPref !== 'auto' && DEFAULT_PROVIDER_ORDER.includes(envPref)) {
    return [envPref, ...DEFAULT_PROVIDER_ORDER.filter((p) => p !== envPref)];
  }
  return [...DEFAULT_PROVIDER_ORDER];
}

export function getAiProvidersStatus(): AiProvidersResponse {
  const order = getPreferredProviderOrder();
  const providers: AiProviderStatus[] = order.map((id) => ({
    id,
    label: getProviderLabel(id),
    model: getProviderDefaultModel(id),
    configured: Boolean(getProviderApiKey(id)),
  }));

  const envPref = (process.env.ACTIVE_AI_PROVIDER || process.env.AI_PROVIDER || '')
    .trim()
    .toLowerCase();
  const defaultProvider: AiProviderSelection =
    envPref === 'anthropic' ||
    envPref === 'nvidia' ||
    envPref === 'gemini' ||
    envPref === 'groq' ||
    envPref === 'openrouter'
      ? envPref
      : 'auto';

  return {
    defaultProvider,
    providers,
  };
}

function sanitizeArticles(
  articles: AiArticleInput[],
  mode: AiAnalysisMode,
): AiArticleInput[] {
  const cleaned = articles
    .filter(
      (a) =>
        a &&
        typeof a.id === 'string' &&
        typeof a.title === 'string' &&
        a.title.trim().length > 0,
    )
    .map((a) => ({
      id: a.id.trim(),
      title: a.title.trim().slice(0, 180),
      summary: (a.summary || '').replace(/\s+/g, ' ').trim().slice(0, 180),
      category: VALID_CATEGORIES.has(a.category) ? a.category : 'VESTI',
      sourceShortName: (a.sourceShortName || a.sourceName || 'Portal').trim().slice(0, 20),
      sourceName: (a.sourceName || a.sourceShortName || 'Portal').trim().slice(0, 40),
    }));

  if (mode === 'category') {
    return cleaned.slice(0, 36);
  }

  // Briefing mode: pick a balanced sample across categories (up to 7 per category)
  const byCat = new Map<Exclude<NewsCategory, 'SVE'>, AiArticleInput[]>();
  for (const cat of VALID_CATEGORIES) {
    byCat.set(cat, []);
  }
  for (const item of cleaned) {
    const bucket = byCat.get(item.category);
    if (bucket && bucket.length < 7) {
      bucket.push(item);
    }
  }

  const balanced: AiArticleInput[] = [];
  for (const cat of VALID_CATEGORIES) {
    const bucket = byCat.get(cat);
    if (bucket && bucket.length > 0) {
      balanced.push(...bucket);
    }
  }
  return balanced.slice(0, 46);
}

function buildPrompts(params: {
  mode: AiAnalysisMode;
  category: NewsCategory;
  scopeLabel?: string;
  articles: AiArticleInput[];
}): {systemPrompt: string; userPrompt: string} {
  const {mode, category, scopeLabel, articles} = params;

  const serializedArticles = articles
    .map((a) => {
      const desc = a.summary ? ` — ${a.summary}` : '';
      return `[ID:${a.id}] (${a.category} | ${a.sourceShortName}) ${a.title}${desc}`;
    })
    .join('\n');

  const systemPrompt =
    'Ti si precizan, objektivan urednik srpskih vesti. Analiziraš isključivo dostavljene naslove i sažetke vesti. ' +
    'Piši na srpskom jeziku (ekavica, latinica), jasno, sažeto i informativno, bez izmišljanja činjenica van priloženih vesti. ' +
    'Uvek vrati isključivo validan JSON objekat bez dodatnog teksta ili markdown oznaka.';

  const scopeText = scopeLabel ? ` (${scopeLabel})` : '';

  if (mode === 'briefing') {
    const userPrompt =
      `Napravi dnevni tematski pregled svih aktuelnih kategorija vesti${scopeText} na osnovu sledećih ${articles.length} objava:\n\n` +
      `${serializedArticles}\n\n` +
      `Vrati JSON tačno u ovom formatu:\n` +
      `{\n` +
      `  "summaryLead": "1-2 rečenice opšteg uvoda o tome šta danas dominira u svim rubrikama",\n` +
      `  "sections": [\n` +
      `    {\n` +
      `      "category": "VESTI | KOLUMNE | SPORT | BIZNIS | TEHNOLOGIJA | KULTURA | ZABAVA (samo kategorije koje postoje u listi iznad)",\n` +
      `      "headlineTopic": "Kratak naslov glavne teme u toj kategoriji (3-7 reči)",\n` +
      `      "overview": "2-3 rečenice koje objašnjavaju ključne teme i događaje u toj kategoriji",\n` +
      `      "articleIds": ["ID najrelevantnijih vesti iz te kategorije (1 do 4 ID-a)"]\n` +
      `    }\n` +
      `  ],\n` +
      `  "conclusion": "Kratak urednički zaključak u 2-3 rečenice koji povezuje širu sliku dana"\n` +
      `}`;

    return {systemPrompt, userPrompt};
  }

  const categoryLabel = category === 'SVE' ? 'SVE KATEGORIJE' : category;
  const userPrompt =
    `Analiziraj vesti za klasifikaciju "${categoryLabel}"${scopeText} na osnovu sledećih ${articles.length} objava:\n\n` +
    `${serializedArticles}\n\n` +
    `Grupiši vesti u 3 do 6 najvažnijih tematskih celina koje se obrađuju i napiši kratak zaključak.\n` +
    `Vrati JSON tačno u ovom formatu:\n` +
    `{\n` +
    `  "summaryLead": "1-2 rečenice koje sumiraju glavnu atmosferu i fokus u ovoj kategoriji",\n` +
    `  "topics": [\n` +
    `    {\n` +
    `      "title": "Naziv teme (3-8 reči)",\n` +
    `      "overview": "Sažet pregled šta se dešava i kako različiti izvori pokrivaju ovu temu (2-3 rečenice)",\n` +
    `      "articleIds": ["ID povezanih vesti iz gornje liste (1 do 4 ID-a)"]\n` +
    `    }\n` +
    `  ],\n` +
    `  "conclusion": "Kratak zaključak u 2-3 rečenice o ključnom trendu ili ishodu koji sledi"\n` +
    `}`;

  return {systemPrompt, userPrompt};
}

function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(withoutFences);
  } catch {
    const firstBrace = withoutFences.indexOf('{');
    const lastBrace = withoutFences.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(withoutFences.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Model nije vratio ispravan JSON format.');
  }
}

function normalizeAnalysisData(
  raw: unknown,
  mode: AiAnalysisMode,
  validIds: Set<string>,
): AiAnalysisData {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Prazan JSON odgovor modela.');
  }
  const obj = raw as Record<string, unknown>;
  const summaryLead =
    typeof obj.summaryLead === 'string' && obj.summaryLead.trim()
      ? obj.summaryLead.trim()
      : 'Pregled aktuelnih tema na osnovu izabranih vesti.';
  const conclusion =
    typeof obj.conclusion === 'string' && obj.conclusion.trim()
      ? obj.conclusion.trim()
      : 'Pregled obuhvata najzapaženije objave iz trenutnog izbora portala.';

  const filterIds = (ids: unknown): string[] => {
    if (!Array.isArray(ids)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of ids) {
      if (typeof item === 'string') {
        const clean = item.replace(/^ID:/i, '').trim();
        if (validIds.has(clean) && !seen.has(clean)) {
          seen.add(clean);
          out.push(clean);
        }
      }
      if (out.length >= 5) break;
    }
    return out;
  };

  if (mode === 'briefing') {
    const rawSections = Array.isArray(obj.sections) ? obj.sections : [];
    const sections: AiBriefingSection[] = rawSections
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((s) => {
        const rawCat = typeof s.category === 'string' ? s.category.trim().toUpperCase() : 'VESTI';
        const category = VALID_CATEGORIES.has(rawCat as Exclude<NewsCategory, 'SVE'>)
          ? (rawCat as Exclude<NewsCategory, 'SVE'>)
          : 'VESTI';
        return {
          category,
          headlineTopic:
            typeof s.headlineTopic === 'string' && s.headlineTopic.trim()
              ? s.headlineTopic.trim()
              : category,
          overview:
            typeof s.overview === 'string' && s.overview.trim() ? s.overview.trim() : '',
          articleIds: filterIds(s.articleIds),
        };
      })
      .filter((s) => s.overview.length > 0);

    if (sections.length === 0) {
      throw new Error('Model nije izdvojio sekcije po kategorijama.');
    }

    return {
      mode: 'briefing',
      summaryLead,
      sections,
      conclusion,
    };
  }

  const rawTopics = Array.isArray(obj.topics) ? obj.topics : [];
  const topics: AiTopicItem[] = rawTopics
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .map((t) => ({
      title: typeof t.title === 'string' && t.title.trim() ? t.title.trim() : 'Aktuelna tema',
      overview: typeof t.overview === 'string' && t.overview.trim() ? t.overview.trim() : '',
      articleIds: filterIds(t.articleIds),
    }))
    .filter((t) => t.overview.length > 0);

  if (topics.length === 0) {
    throw new Error('Model nije izdvojio teme.');
  }

  return {
    mode: 'category',
    summaryLead,
    topics,
    conclusion,
  };
}

async function callAnthropic(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<{text: string; modelUsed: string}> {
  const sendRequest = async (targetModel: string) => {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: targetModel,
        max_tokens: 1800,
        temperature: 0.3,
        system: systemPrompt,
        messages: [{role: 'user', content: userPrompt}],
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      const err = new Error(`Anthropic HTTP ${res.status}: ${errText}`) as Error & {status?: number};
      err.status = res.status;
      throw err;
    }

    const data = (await res.json()) as {
      content?: Array<{type?: string; text?: string}>;
    };
    const text = (data.content || [])
      .filter((block) => block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('\n')
      .trim();

    if (!text) {
      throw new Error('Anthropic nije vratio tekstualni odgovor.');
    }

    return {text, modelUsed: targetModel};
  };

  try {
    return await sendRequest(model);
  } catch (err) {
    const status = (err as {status?: number}).status;
    // If no explicit ANTHROPIC_MODEL was overridden and the model alias 404s, try claude-3-5-haiku-latest once
    if (status === 404 && !process.env.ANTHROPIC_MODEL?.trim() && model !== 'claude-3-5-haiku-latest') {
      return await sendRequest('claude-3-5-haiku-latest');
    }
    throw err;
  }
}

async function callGemini(
  apiKey: string,
  model: string,
  mode: AiAnalysisMode,
  systemPrompt: string,
  userPrompt: string,
): Promise<{text: string; modelUsed: string}> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
  });

  const responseSchema =
    mode === 'briefing'
      ? {
          type: Type.OBJECT,
          properties: {
            summaryLead: {type: Type.STRING},
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: {type: Type.STRING},
                  headlineTopic: {type: Type.STRING},
                  overview: {type: Type.STRING},
                  articleIds: {type: Type.ARRAY, items: {type: Type.STRING}},
                },
                required: ['category', 'headlineTopic', 'overview', 'articleIds'],
              },
            },
            conclusion: {type: Type.STRING},
          },
          required: ['summaryLead', 'sections', 'conclusion'],
        }
      : {
          type: Type.OBJECT,
          properties: {
            summaryLead: {type: Type.STRING},
            topics: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: {type: Type.STRING},
                  overview: {type: Type.STRING},
                  articleIds: {type: Type.ARRAY, items: {type: Type.STRING}},
                },
                required: ['title', 'overview', 'articleIds'],
              },
            },
            conclusion: {type: Type.STRING},
          },
          required: ['summaryLead', 'topics', 'conclusion'],
        };

  const response = await ai.models.generateContent({
    model,
    contents: userPrompt,
    config: {
      systemInstruction: systemPrompt,
      responseMimeType: 'application/json',
      responseSchema,
    },
  });

  const text = (response.text || '').trim();
  if (!text) {
    throw new Error('Gemini nije vratio tekstualni odgovor.');
  }

  return {text, modelUsed: model};
}

async function callOpenAICompatible(
  endpoint: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  extraHeaders: Record<string, string> = {},
): Promise<{text: string; modelUsed: string}> {
  const execute = async (useJsonMode: boolean) => {
    const payload: Record<string, unknown> = {
      model,
      messages: [
        {role: 'system', content: systemPrompt},
        {role: 'user', content: userPrompt},
      ],
      temperature: 0.3,
    };
    if (useJsonMode) {
      payload.response_format = {type: 'json_object'};
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...extraHeaders,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text();
      const err = new Error(`HTTP ${res.status}: ${errText}`) as Error & {status?: number};
      err.status = res.status;
      throw err;
    }

    const data = (await res.json()) as {
      choices?: Array<{message?: {content?: string}}>;
    };
    const text = (data.choices?.[0]?.message?.content || '').trim();
    if (!text) {
      throw new Error('Model nije vratio sadržaj.');
    }
    return {text, modelUsed: model};
  };

  try {
    return await execute(true);
  } catch (err) {
    const status = (err as {status?: number}).status;
    if (status === 400) {
      return await execute(false);
    }
    throw err;
  }
}

async function runSingleProvider(params: {
  provider: AiProviderId;
  mode: AiAnalysisMode;
  systemPrompt: string;
  userPrompt: string;
}): Promise<{text: string; modelUsed: string}> {
  const {provider, mode, systemPrompt, userPrompt} = params;
  const apiKey = getProviderApiKey(provider);
  if (!apiKey) {
    throw new Error(`Nedostaje API ključ za provajdera ${provider}.`);
  }
  const model = getProviderDefaultModel(provider);

  switch (provider) {
    case 'anthropic':
      return callAnthropic(apiKey, model, systemPrompt, userPrompt);
    case 'nvidia':
      return callOpenAICompatible(
        'https://integrate.api.nvidia.com/v1/chat/completions',
        apiKey,
        model,
        systemPrompt,
        userPrompt,
      );
    case 'gemini':
      return callGemini(apiKey, model, mode, systemPrompt, userPrompt);
    case 'groq':
      return callOpenAICompatible(
        'https://api.groq.com/openai/v1/chat/completions',
        apiKey,
        model,
        systemPrompt,
        userPrompt,
      );
    case 'openrouter': {
      const referer =
        process.env.APP_URL?.trim() ||
        (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');
      return callOpenAICompatible(
        'https://openrouter.ai/api/v1/chat/completions',
        apiKey,
        model,
        systemPrompt,
        userPrompt,
        {
          'HTTP-Referer': referer,
          'X-Title': 'Serbian News',
        },
      );
    }
  }
}

const PROVIDER_TIMEOUT_MS = 25_000;

function withProviderTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Provajder ${label} nije odgovorio na vreme.`));
    }, PROVIDER_TIMEOUT_MS);

    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function analyzeNewsWithAi(input: {
  mode: AiAnalysisMode;
  category: NewsCategory;
  scopeLabel?: string;
  provider?: AiProviderSelection;
  articles: AiArticleInput[];
  forceRefresh?: boolean;
}): Promise<AiAnalyzeResponse> {
  const mode: AiAnalysisMode = input.mode === 'briefing' ? 'briefing' : 'category';
  const category: NewsCategory = input.category || 'SVE';
  const requestedProvider: AiProviderSelection = input.provider || 'auto';
  const preparedArticles = sanitizeArticles(input.articles || [], mode);

  if (preparedArticles.length === 0) {
    throw new AiServiceError('Nema dovoljno vesti za AI analizu u ovom prikazu.', 400);
  }

  const orderedProviders = getPreferredProviderOrder();
  const configuredProviders = orderedProviders.filter((p) => Boolean(getProviderApiKey(p)));

  if (configuredProviders.length === 0) {
    throw new AiServiceError(
      'AI pregled trenutno nije dostupan jer nijedan AI provajder nije podešen na serveru.',
      503,
    );
  }

  let candidateProviders: AiProviderId[];
  if (requestedProvider !== 'auto') {
    if (!getProviderApiKey(requestedProvider)) {
      throw new AiServiceError(
        `Izabrani provajder (${getProviderLabel(requestedProvider)}) nije podešen na serveru.`,
        400,
      );
    }
    candidateProviders = [requestedProvider];
  } else {
    candidateProviders = configuredProviders;
  }

  const idsHash = crypto
    .createHash('sha1')
    .update(preparedArticles.map((a) => `${a.id}:${a.title}`).join('|'))
    .digest('hex')
    .slice(0, 16);

  const cacheKey = `${mode}|${category}|${input.scopeLabel || ''}|${requestedProvider}|${idsHash}`;
  const now = Date.now();

  if (!input.forceRefresh) {
    const cached = analysisCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return {
        ...cached.response,
        cached: true,
      };
    }
  }

  const {systemPrompt, userPrompt} = buildPrompts({
    mode,
    category,
    scopeLabel: input.scopeLabel,
    articles: preparedArticles,
  });

  const validIds = new Set(preparedArticles.map((a) => a.id));
  const errors: string[] = [];

  for (const provider of candidateProviders) {
    try {
      const {text, modelUsed} = await withProviderTimeout(
        runSingleProvider({
          provider,
          mode,
          systemPrompt,
          userPrompt,
        }),
        getProviderLabel(provider),
      );

      const parsedJson = extractJsonObject(text);
      const data = normalizeAnalysisData(parsedJson, mode, validIds);

      const responsePayload: Omit<AiAnalyzeResponse, 'cached'> = {
        provider,
        model: modelUsed,
        generatedAt: new Date().toISOString(),
        analyzedCount: preparedArticles.length,
        data,
      };

      if (analysisCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = analysisCache.keys().next().value;
        if (oldestKey) analysisCache.delete(oldestKey);
      }
      analysisCache.set(cacheKey, {
        expiresAt: now + ANALYSIS_CACHE_TTL_MS,
        response: responsePayload,
      });

      return {
        ...responsePayload,
        cached: false,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[AI Analyze] Provider "${provider}" failed:`, msg);
      errors.push(`${getProviderLabel(provider)}: ${msg}`);
    }
  }

  throw new AiServiceError(
    'AI analiza trenutno nije uspela ni preko jednog aktivnog provajdera. Pokušaj ponovo za trenutak.',
    502,
  );
}
