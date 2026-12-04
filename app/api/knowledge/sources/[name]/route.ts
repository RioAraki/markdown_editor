import { NextResponse } from 'next/server';
import { loadSource } from '@/lib/knowledgeFileSystem';

export const dynamic = 'force-dynamic';

/** The conversation excerpt a page cites, so its claims can be checked against what was said. */
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const text = loadSource((await params).name);
  return text === null ? NextResponse.json({ error: 'Source not found' }, { status: 404 }) : NextResponse.json({ text });
}
