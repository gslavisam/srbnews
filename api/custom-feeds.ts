import type {IncomingMessage, ServerResponse} from 'node:http';
import {type CustomFeedInput, fetchCustomRssFeeds} from '../src/server/rssService.ts';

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
        reject(new Error('Zahtev je prevelik.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8').trim();
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        resolve({});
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
    const sources = Array.isArray(body.sources) ? (body.sources as CustomFeedInput[]) : [];
    if (sources.length === 0) {
      res.statusCode = 200;
      res.end(JSON.stringify({articles: [], sourceStatus: {}}));
      return;
    }
    const data = await fetchCustomRssFeeds(sources, Boolean(body.refresh));
    res.statusCode = 200;
    res.end(JSON.stringify(data));
  } catch (error) {
    console.error('Error in Vercel /api/custom-feeds:', error);
    res.statusCode = 500;
    res.end(JSON.stringify({error: 'Nije uspelo učitavanje prilagođenih RSS izvora.'}));
  }
}
