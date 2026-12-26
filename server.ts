import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {SOURCES_CATALOG} from './src/shared/sources.ts';
import type {
  AiAnalysisMode,
  AiArticleInput,
  AiProviderSelection,
  NewsCategory,
} from './src/shared/types.ts';
import {
  AiServiceError,
  analyzeNewsWithAi,
  getAiProvidersStatus,
} from './src/server/aiService.ts';
import {extractReadableArticle, isAllowedArticleUrl} from './src/server/readabilityService.ts';
import {
  type CustomFeedInput,
  fetchCustomRssFeeds,
  getAggregatedNews,
  warmAllFeeds,
} from './src/server/rssService.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({limit: '256kb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true});
  });

  app.get('/api/sources', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json({sources: SOURCES_CATALOG});
  });

  app.get('/api/news', async (req, res) => {
    try {
      const rawSources = typeof req.query.sources === 'string' ? req.query.sources : '';
      const sourceIds = rawSources
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const rawCategory =
        typeof req.query.category === 'string'
          ? (req.query.category.toUpperCase() as NewsCategory)
          : 'SVE';

      const sort = req.query.sort === 'popular' ? 'popular' : 'latest';
      const limit = Number(req.query.limit || 2000);
      const forceRefresh = req.query.refresh === '1';

      const data = await getAggregatedNews({
        sourceIds: sourceIds.length > 0 ? sourceIds : undefined,
        category: rawCategory,
        sort,
        limit: Number.isFinite(limit) ? limit : 2000,
        forceRefresh,
      });

      res.setHeader('Cache-Control', 'public, s-maxage=180, max-age=60');
      res.json(data);
    } catch (error) {
      console.error('Error in /api/news:', error);
      res.status(500).json({error: 'Nije uspelo učitavanje vesti.'});
    }
  });

  app.get('/api/article', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!rawUrl) {
      res.status(400).json({error: 'Nedostaje URL članka.'});
      return;
    }

    if (!isAllowedArticleUrl(rawUrl)) {
      res.status(403).json({error: 'Adresa portala nije na listi dozvoljenih izvora.'});
      return;
    }

    try {
      const article = await extractReadableArticle(rawUrl);
      res.setHeader(
        'Cache-Control',
        article.fallbackOnly
          ? 'no-store'
          : 'public, s-maxage=86400, stale-while-revalidate=604800, max-age=86400',
      );
      res.json(article);
    } catch (error) {
      console.error('Error in /api/article:', error);
      res.status(502).json({error: 'Članak nije dostupan za čist prikaz.'});
    }
  });

  app.post('/api/custom-feeds', async (req, res) => {
    try {
      const body = req.body as {sources?: CustomFeedInput[]; refresh?: boolean} | undefined;
      const sources = Array.isArray(body?.sources) ? body.sources : [];
      if (sources.length === 0) {
        res.json({articles: [], sourceStatus: {}});
        return;
      }
      const data = await fetchCustomRssFeeds(sources, Boolean(body?.refresh));
      res.json(data);
    } catch (error) {
      console.error('Error in /api/custom-feeds:', error);
      res.status(500).json({error: 'Nije uspelo učitavanje prilagođenih RSS izvora.'});
    }
  });

  app.get('/api/ai-providers', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getAiProvidersStatus());
  });

  app.post('/api/ai-analyze', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        mode?: AiAnalysisMode;
        category?: NewsCategory;
        scopeLabel?: string;
        provider?: AiProviderSelection;
        articles?: AiArticleInput[];
        forceRefresh?: boolean;
      };

      const result = await analyzeNewsWithAi({
        mode: body.mode === 'briefing' ? 'briefing' : 'category',
        category: body.category || 'SVE',
        scopeLabel: typeof body.scopeLabel === 'string' ? body.scopeLabel : undefined,
        provider: body.provider || 'auto',
        articles: Array.isArray(body.articles) ? body.articles : [],
        forceRefresh: Boolean(body.forceRefresh),
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (error) {
      if (error instanceof AiServiceError) {
        res.status(error.status).json({error: error.message});
        return;
      }
      console.error('Error in /api/ai-analyze:', error);
      res.status(500).json({error: 'Greška prilikom AI analize vesti.'});
    }
  });

  const httpServer = http.createServer(app);

  if (!isProduction) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : {server: httpServer},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Serbian News server listening on http://0.0.0.0:${PORT}`);
    warmAllFeeds();
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
