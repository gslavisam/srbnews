import type {IncomingMessage, ServerResponse} from 'node:http';
import {getAggregatedNews} from '../src/server/rssService.ts';
import type {NewsCategory} from '../src/shared/types.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const parsedUrl = new URL(req.url || '/api/news', 'http://localhost');
    const rawSources = parsedUrl.searchParams.get('sources') || '';
    const sourceIds = rawSources
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const rawCategory = (parsedUrl.searchParams.get('category') || 'SVE').toUpperCase() as NewsCategory;
    const sort = parsedUrl.searchParams.get('sort') === 'popular' ? 'popular' : 'latest';
    const rawLimit = Number(parsedUrl.searchParams.get('limit') || 2000);
    const forceRefresh = parsedUrl.searchParams.get('refresh') === '1';

    const data = await getAggregatedNews({
      sourceIds: sourceIds.length > 0 ? sourceIds : undefined,
      category: rawCategory,
      sort,
      limit: Number.isFinite(rawLimit) ? rawLimit : 2000,
      forceRefresh,
    });

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      forceRefresh
        ? 'no-store'
        : 'public, s-maxage=180, stale-while-revalidate=600, max-age=60',
    );
    res.end(JSON.stringify(data));
  } catch (error) {
    console.error('Error in Vercel /api/news:', error);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({error: 'Nije uspelo učitavanje vesti.'}));
  }
}
