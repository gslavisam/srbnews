import type {IncomingMessage, ServerResponse} from 'node:http';
import {extractReadableArticle, isAllowedArticleUrl} from '../src/server/readabilityService.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const parsedUrl = new URL(req.url || '/api/article', 'http://localhost');
  const rawUrl = parsedUrl.searchParams.get('url') || '';

  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (!rawUrl) {
    res.statusCode = 400;
    res.end(JSON.stringify({error: 'Nedostaje URL članka.'}));
    return;
  }

  if (!isAllowedArticleUrl(rawUrl)) {
    res.statusCode = 403;
    res.end(JSON.stringify({error: 'Adresa portala nije na listi dozvoljenih izvora.'}));
    return;
  }

  try {
    const article = await extractReadableArticle(rawUrl);
    res.statusCode = 200;
    res.setHeader(
      'Cache-Control',
      article.fallbackOnly
        ? 'no-store'
        : 'public, s-maxage=86400, stale-while-revalidate=604800, max-age=86400',
    );
    res.end(JSON.stringify(article));
  } catch (error) {
    console.error('Error in Vercel /api/article:', error);
    res.statusCode = 502;
    res.end(JSON.stringify({error: 'Članak nije dostupan za čist prikaz.'}));
  }
}
