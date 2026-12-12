import type {IncomingMessage, ServerResponse} from 'node:http';
import {SOURCES_CATALOG} from '../src/shared/sources.ts';

export default function handler(_req: IncomingMessage, res: ServerResponse) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, max-age=3600');
  res.end(JSON.stringify({sources: SOURCES_CATALOG}));
}
