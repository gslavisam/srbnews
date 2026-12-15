import type {IncomingMessage, ServerResponse} from 'node:http';
import {getAiProvidersStatus} from '../src/server/aiService.ts';

export default async function handler(_req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = 200;
  res.end(JSON.stringify(getAiProvidersStatus()));
}
