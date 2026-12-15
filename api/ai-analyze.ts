import type {IncomingMessage, ServerResponse} from 'node:http';
import {AiServiceError, analyzeNewsWithAi} from '../src/server/aiService.ts';
import type {
  AiAnalysisMode,
  AiArticleInput,
  AiProviderSelection,
  NewsCategory,
} from '../src/shared/types.ts';

const MAX_BODY_BYTES = 256 * 1024;

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const maybeReq = req as IncomingMessage & {body?: unknown};
  if (maybeReq.body && typeof maybeReq.body === 'object') {
    return maybeReq.body as Record<string, unknown>;
  }
  if (typeof maybeReq.body === 'string') {
    return JSON.parse(maybeReq.body) as Record<string, unknown>;
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new AiServiceError('Zahtev je prevelik za obradu.', 413));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8').trim();
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        reject(new AiServiceError('Neispravan JSON format zahteva.', 400));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({error: 'Metoda nije dozvoljena.'}));
    return;
  }

  try {
    const body = await readJsonBody(req);
    const result = await analyzeNewsWithAi({
      mode: body.mode === 'briefing' ? ('briefing' as AiAnalysisMode) : 'category',
      category: (typeof body.category === 'string' ? body.category : 'SVE') as NewsCategory,
      scopeLabel: typeof body.scopeLabel === 'string' ? body.scopeLabel : undefined,
      provider: (typeof body.provider === 'string' ? body.provider : 'auto') as AiProviderSelection,
      articles: Array.isArray(body.articles) ? (body.articles as AiArticleInput[]) : [],
      forceRefresh: Boolean(body.forceRefresh),
    });

    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch (error) {
    if (error instanceof AiServiceError) {
      res.statusCode = error.status;
      res.end(JSON.stringify({error: error.message}));
      return;
    }
    console.error('Error in Vercel /api/ai-analyze:', error);
    res.statusCode = 500;
    res.end(JSON.stringify({error: 'Greška prilikom AI analize vesti.'}));
  }
}
