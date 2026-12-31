import fs from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ISLAND_ZONES } from '../shared/island.js';
import {
  GOD_INTERVENTIONS,
  SCENARIO_PRESETS,
  VILLAGER_ARCHETYPES,
} from '../shared/presets.js';
import type {
  EffortLevel,
  GameConfig,
  GodInterventionType,
} from '../shared/types.js';
import {
  listAgyModels,
  type AgyChronicleRunner,
  type AgyDecisionRunner,
} from './agy.js';
import { RunManager } from './engine.js';
import { formatRunMarkdown } from './mythic.js';
import { RunStore } from './store.js';

const MAX_BODY_BYTES = 1024 * 1024;

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  setCorsHeaders(res);
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

async function readJsonBody<T = Record<string, unknown>>(
  req: IncomingMessage,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({} as T);
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({} as T);
        return;
      }
      try {
        resolve(JSON.parse(raw) as T);
      } catch {
        reject(new Error('请求体不是合法 JSON'));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

function serveStaticFile(
  distDir: string,
  pathname: string,
  res: ServerResponse,
): boolean {
  if (!fs.existsSync(distDir)) return false;

  const normalized = path.normalize(
    decodeURIComponent(pathname === '/' ? '/index.html' : pathname),
  );
  const resolved = path.resolve(distDir, `.${normalized}`);
  const rootWithSep = distDir.endsWith(path.sep) ? distDir : `${distDir}${path.sep}`;

  if (resolved !== distDir && !resolved.startsWith(rootWithSep)) {
    return false;
  }

  let fileToServe = resolved;
  if (!fs.existsSync(fileToServe) || fs.statSync(fileToServe).isDirectory()) {
    const fallback = path.join(distDir, 'index.html');
    if (!fs.existsSync(fallback)) return false;
    fileToServe = fallback;
  }

  const ext = path.extname(fileToServe).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const content = fs.readFileSync(fileToServe);

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': content.length,
  });
  res.end(content);
  return true;
}

export interface AppServerOptions {
  store?: RunStore;
  runner?: AgyDecisionRunner;
  chronicleRunner?: AgyChronicleRunner;
  cleanupConversations?: (ids: string[]) => Promise<void>;
  distDir?: string;
}

export function createAppServer(opts: AppServerOptions = {}): {
  server: http.Server;
  manager: RunManager;
} {
  const manager = new RunManager({
    store: opts.store,
    runner: opts.runner,
    chronicleRunner: opts.chronicleRunner,
    cleanupConversations: opts.cleanupConversations,
  });
  const distDir = opts.distDir ?? path.resolve(process.cwd(), 'dist');

  const server = http.createServer(async (req, res) => {
    setCorsHeaders(res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = url.pathname;
    const method = req.method ?? 'GET';

    try {
      // GET /api/models
      if (method === 'GET' && pathname === '/api/models') {
        const refresh = url.searchParams.get('refresh') === '1';
        const models = await listAgyModels(refresh);
        sendJson(res, 200, models);
        return;
      }

      // GET /api/presets
      if (method === 'GET' && pathname === '/api/presets') {
        sendJson(res, 200, {
          scenarios: SCENARIO_PRESETS,
          archetypes: VILLAGER_ARCHETYPES,
          interventions: GOD_INTERVENTIONS,
          zones: ISLAND_ZONES,
        });
        return;
      }

      // GET /api/runs
      if (method === 'GET' && pathname === '/api/runs') {
        sendJson(res, 200, { runs: manager.listRuns() });
        return;
      }

      // POST /api/runs
      if (method === 'POST' && pathname === '/api/runs') {
        const body = await readJsonBody<Partial<GameConfig>>(req);
        const run = manager.createRun(body);
        sendJson(res, 201, { run });
        return;
      }

      // /api/runs/:id...
      const runMatch = pathname.match(/^\/api\/runs\/([^/]+)(?:\/(.*))?$/);
      if (runMatch) {
        const runId = decodeURIComponent(runMatch[1]);
        const subPath = runMatch[2] ?? '';

        // GET /api/runs/:id
        if (method === 'GET' && subPath === '') {
          const run = manager.getRun(runId);
          if (!run) {
            sendJson(res, 404, { error: '实验不存在' });
            return;
          }
          sendJson(res, 200, { run });
          return;
        }

        // DELETE /api/runs/:id
        if (method === 'DELETE' && subPath === '') {
          const deleted = manager.deleteRun(runId);
          if (!deleted) {
            sendJson(res, 404, { error: '实验不存在' });
            return;
          }
          sendJson(res, 200, { ok: true });
          return;
        }

        // POST /api/runs/:id/step
        if (method === 'POST' && subPath === 'step') {
          const result = manager.step(runId);
          if (!result.ok) {
            sendJson(res, result.code ?? 400, { error: result.error });
            return;
          }
          sendJson(res, 200, { ok: true, status: result.status });
          return;
        }

        // POST /api/runs/:id/start
        if (method === 'POST' && subPath === 'start') {
          const result = manager.start(runId);
          if (!result.ok) {
            sendJson(res, result.code ?? 400, { error: result.error });
            return;
          }
          sendJson(res, 200, { ok: true, status: result.status });
          return;
        }

        // POST /api/runs/:id/pause
        if (method === 'POST' && subPath === 'pause') {
          const body = await readJsonBody<{ abort?: boolean }>(req);
          const abort =
            url.searchParams.get('abort') === '1' || Boolean(body.abort);
          const result = manager.pause(runId, abort);
          if (!result.ok) {
            sendJson(res, result.code ?? 400, { error: result.error });
            return;
          }
          sendJson(res, 200, { ok: true, status: result.status });
          return;
        }

        // POST /api/runs/:id/pace
        if (method === 'POST' && subPath === 'pace') {
          const body = await readJsonBody<{
            dayDelayMs?: number;
            pauseOnDilemma?: boolean;
          }>(req);
          const result = manager.setPace(runId, body);
          if (!result.ok) {
            sendJson(res, result.code ?? 400, { error: result.error });
            return;
          }
          sendJson(res, 200, {
            ok: true,
            dayDelayMs: result.dayDelayMs,
            pauseOnDilemma: result.pauseOnDilemma,
            nextDayAt: result.nextDayAt ?? null,
          });
          return;
        }

        // POST /api/runs/:id/intervene
        if (method === 'POST' && subPath === 'intervene') {
          const body = await readJsonBody<{
            type?: GodInterventionType;
            targetVillagerId?: string;
            customText?: string;
          }>(req);
          const result = manager.intervene(runId, body);
          if (!result.ok) {
            sendJson(res, result.code ?? 400, { error: result.error });
            return;
          }
          sendJson(res, 200, {
            ok: true,
            intervention: result.intervention,
            pendingInterventions: result.pendingInterventions,
          });
          return;
        }

        // DELETE /api/runs/:id/intervene/:interventionId
        const invMatch = subPath.match(/^intervene\/([^/]+)$/);
        if (method === 'DELETE' && invMatch) {
          const interventionId = decodeURIComponent(invMatch[1]);
          const result = manager.cancelIntervention(runId, interventionId);
          if (!result.ok) {
            sendJson(res, result.code ?? 400, { error: result.error });
            return;
          }
          sendJson(res, 200, {
            ok: true,
            pendingInterventions: result.pendingInterventions,
          });
          return;
        }

        // POST /api/runs/:id/dilemma
        if (method === 'POST' && subPath === 'dilemma') {
          const body = await readJsonBody<{
            dilemmaId?: string;
            optionId?: string;
          }>(req);
          if (!body.dilemmaId || !body.optionId) {
            sendJson(res, 400, { error: '缺少 dilemmaId 或 optionId' });
            return;
          }
          const result = manager.resolveDilemma(
            runId,
            body.dilemmaId,
            body.optionId,
          );
          if (!result.ok) {
            sendJson(res, result.code ?? 400, { error: result.error });
            return;
          }
          sendJson(res, 200, {
            ok: true,
            dilemma: result.dilemma,
            events: result.events,
            legend: result.legend,
            run: result.run,
          });
          return;
        }

        // POST /api/runs/:id/chronicle
        if (method === 'POST' && subPath === 'chronicle') {
          const body = await readJsonBody<{
            modelId?: string;
            effort?: EffortLevel;
          }>(req);
          const result = await manager.generateChronicle(runId, body);
          if (!result.ok) {
            sendJson(res, result.code ?? 500, { error: result.error });
            return;
          }
          sendJson(res, 200, {
            ok: true,
            saga: result.saga,
            usage: result.usage,
            run: result.run,
          });
          return;
        }

        // GET /api/runs/:id/export
        if (method === 'GET' && subPath === 'export') {
          const run = manager.getRun(runId);
          if (!run) {
            sendJson(res, 404, { error: '实验不存在' });
            return;
          }
          const markdown = formatRunMarkdown(run);
          const safeId = run.id.replace(/[^a-zA-Z0-9_-]/g, '');
          setCorsHeaders(res);
          res.writeHead(200, {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Content-Disposition': `attachment; filename="forty-days-${safeId}.md"`,
            'Content-Length': Buffer.byteLength(markdown, 'utf8'),
          });
          res.end(markdown);
          return;
        }

        // GET /api/runs/:id/events (SSE)
        if (method === 'GET' && subPath === 'events') {
          if (!manager.getRun(runId)) {
            sendJson(res, 404, { error: '实验不存在' });
            return;
          }

          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
            'Access-Control-Allow-Origin': '*',
          });
          res.flushHeaders?.();

          const unsubscribe = manager.subscribe(runId, (event) => {
            res.write(`data: ${JSON.stringify(event)}\n\n`);
          });

          const keepalive = setInterval(() => {
            res.write(': keepalive\n\n');
          }, 15_000);
          keepalive.unref?.();

          req.on('close', () => {
            clearInterval(keepalive);
            unsubscribe?.();
            res.end();
          });
          return;
        }
      }

      if (pathname.startsWith('/api/')) {
        sendJson(res, 404, { error: 'API 路由不存在' });
        return;
      }

      if (method === 'GET' && serveStaticFile(distDir, pathname, res)) {
        return;
      }

      sendJson(res, 404, { error: '未找到资源（前端尚未构建 dist/）' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = msg.includes('JSON') || msg.includes('过大') ? 400 : 500;
      sendJson(res, status, { error: msg });
    }
  });

  return { server, manager };
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const port = Number(process.env.PORT || 4040);
  const host = '127.0.0.1';
  const { server, manager } = createAppServer();

  server.listen(port, host, () => {
    console.log(
      `[forty-days-island] server listening at http://${host}:${port}`,
    );
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`[forty-days-island] received ${signal}, shutting down...`);
    manager.shutdown();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}
