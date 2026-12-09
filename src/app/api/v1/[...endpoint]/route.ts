import { apiEntries, QueryError } from '@/lib/haas/endpoints';
import { corsHeaders, json, methodNotAllowed, OPTIONS } from '@/lib/haas/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export { OPTIONS, methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE };

const endpoints = new Map(apiEntries);

export async function GET(request: Request, { params }: { params: Promise<{ endpoint: string[] }> }) {
  const { endpoint } = await params;
  const handler = endpoints.get(endpoint.join('/'));
  if (!handler) return json({ error: 'エンドポイントが見つかりません。' }, 404);

  try {
    const body = handler.run(new URL(request.url).searchParams);
    return typeof body === 'string'
      ? new Response(body, {
        headers: { ...corsHeaders, 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
      })
      : json(body);
  } catch (error) {
    if (error instanceof QueryError) return json({ error: error.message }, 400);
    console.error('HaaS request failed', { endpoint: endpoint.join('/'), name: error instanceof Error ? error.name : 'UnknownError' });
    return json({ error: '処理に失敗しました。' }, 500);
  }
}
