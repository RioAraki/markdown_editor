import { NextResponse } from 'next/server';
import { changeRelation, loadPoint } from '@/lib/knowledgeFileSystem';
import { RELATION_TYPES, type RelationType } from '@shared/knowledge/model';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: RouteContext) {
  const point = loadPoint((await params).id);
  return point ? NextResponse.json(point) : NextResponse.json({ error: 'Page not found' }, { status: 404 });
}

// PATCH { action: 'confirm' | 'remove', type, to } - on the page the relation is written on
export async function PATCH(req: Request, { params }: RouteContext) {
  try {
    const { action, type, to } = await req.json();
    if ((action !== 'confirm' && action !== 'remove') || !RELATION_TYPES.includes(type) || typeof to !== 'string') {
      return NextResponse.json({ error: 'Expected { action: confirm | remove, type, to }' }, { status: 400 });
    }
    return NextResponse.json(changeRelation((await params).id, { type: type as RelationType, to }, action));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to change relation';
    const status = /not found/i.test(message) ? 404 : /invalid/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
