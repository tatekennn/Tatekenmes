import { apiBase, apiEntries, apiOrigin, errorSchema } from '@/lib/haas/endpoints';
import { json, methodNotAllowed, OPTIONS } from '@/lib/haas/http';

export { OPTIONS, methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE };

function response(description: string, schema: object, textResponse = false) {
  return {
    description,
    headers: { 'Access-Control-Allow-Origin': { schema: { type: 'string', const: '*' } } },
    content: {
      'application/json': { schema },
      ...(textResponse ? { 'text/plain': { schema: { type: 'string' } } } : {}),
    },
  };
}

export function GET() {
  return json({
    openapi: '3.1.0',
    info: {
      title: 'HaaS (Haki as a Service)',
      version: '1.0.0',
      description: '覇気.com が提供するエージェント向け API。覇気インストールや計算に対応。認証不要。',
    },
    servers: [{ url: apiOrigin }],
    externalDocs: { description: 'HaaS の使い方', url: `${apiOrigin}/muse` },
    paths: Object.fromEntries(apiEntries.map(([path, endpoint]) => [
      `${apiBase}/${path}`,
      {
        get: {
          operationId: path.replace('/', '_'),
          summary: endpoint.summary,
          description: endpoint.description,
          parameters: endpoint.parameters ?? [],
          responses: {
            200: response('成功', endpoint.response, endpoint.textResponse),
            ...(endpoint.parameters ? { 400: response('無効なクエリ', errorSchema) } : {}),
            500: response('サーバーエラー', errorSchema),
          },
        },
      },
    ])),
  });
}
