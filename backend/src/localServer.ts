import http from 'node:http';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { handler as getDashboardHandler } from './handlers/getDashboard.js';
import { handler as scheduledMonitorHandler } from './handlers/scheduledMonitor.js';
import { handler as simulateSpikeHandler } from './handlers/simulateSpike.js';
import { handler as subscriptionsHandler } from './handlers/subscriptions.js';
import { CORS_HEADERS } from './handlers/httpUtils.js';

const PORT = Number(process.env.PORT ?? 4000);

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function toLambdaEvent(
  req: http.IncomingMessage,
  url: URL,
  body: string,
  pathParameters?: Record<string, string>
): APIGatewayProxyEventV2 {
  const queryStringParameters: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    queryStringParameters[key] = value;
  });

  return {
    version: '2.0',
    routeKey: `${req.method ?? 'GET'} ${url.pathname}`,
    rawPath: url.pathname,
    rawQueryString: url.search.replace(/^\?/, ''),
    headers: Object.fromEntries(
      Object.entries(req.headers).map(([k, v]) => [
        k,
        Array.isArray(v) ? v.join(',') : v ?? '',
      ])
    ),
    queryStringParameters,
    pathParameters,
    requestContext: {
      accountId: 'local',
      apiId: 'local-http-api',
      domainName: 'localhost',
      domainPrefix: 'localhost',
      http: {
        method: req.method ?? 'GET',
        path: url.pathname,
        protocol: 'HTTP/1.1',
        sourceIp: '127.0.0.1',
        userAgent: req.headers['user-agent'] ?? 'local',
      },
      requestId: `local-${Date.now()}`,
      routeKey: `${req.method ?? 'GET'} ${url.pathname}`,
      stage: '$default',
      time: new Date().toISOString(),
      timeEpoch: Date.now(),
    },
    body: body || undefined,
    isBase64Encoded: false,
  };
}

function sendLambdaResult(
  res: http.ServerResponse,
  result: APIGatewayProxyStructuredResultV2
): void {
  const status = result.statusCode ?? 200;
  const headers: Record<string, string> = {
    ...CORS_HEADERS,
    ...(result.headers
      ? Object.fromEntries(
          Object.entries(result.headers).map(([k, v]) => [k, String(v)])
        )
      : {}),
  };
  res.writeHead(status, headers);
  res.end(result.body ?? '');
}

const server = http.createServer(async (req, res) => {
  const method = req.method ?? 'GET';
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);

  if (method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }

  try {
    const body = method === 'POST' || method === 'PUT' ? await readBody(req) : '';

    if (
      url.pathname === '/api/health' ||
      url.pathname === '/api/meta' ||
      url.pathname === '/api/dashboard'
    ) {
      const result = await getDashboardHandler(toLambdaEvent(req, url, body));
      sendLambdaResult(res, result);
      return;
    }

    if (url.pathname === '/api/simulate-spike' && method === 'POST') {
      const result = await simulateSpikeHandler(toLambdaEvent(req, url, body));
      sendLambdaResult(res, result);
      return;
    }

    if (url.pathname === '/api/monitor/run' && method === 'POST') {
      const summary = await scheduledMonitorHandler();
      res.writeHead(200, CORS_HEADERS);
      res.end(JSON.stringify(summary));
      return;
    }

    if (
      url.pathname === '/api/alerts/subscribe' ||
      url.pathname === '/api/alerts/subscriptions' ||
      url.pathname === '/api/alerts/history'
    ) {
      const result = await subscriptionsHandler(toLambdaEvent(req, url, body));
      sendLambdaResult(res, result);
      return;
    }

    if (url.pathname.startsWith('/api/alerts/subscriptions/') && method === 'DELETE') {
      const id = url.pathname.split('/').pop() ?? '';
      const result = await subscriptionsHandler(
        toLambdaEvent(req, url, body, { id })
      );
      sendLambdaResult(res, result);
      return;
    }

    res.writeHead(404, CORS_HEADERS);
    res.end(JSON.stringify({ error: `Route not found: ${method} ${url.pathname}` }));
  } catch (err) {
    res.writeHead(500, CORS_HEADERS);
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Internal server error',
      })
    );
  }
});

server.listen(PORT, () => {
  console.log(`AeroGuard Winter local Lambda API running at http://localhost:${PORT}`);
});
