import { NextResponse } from 'next/server';
import { loadChanges } from '@/lib/knowledgeFileSystem';

export const dynamic = 'force-dynamic';

/** What each extraction run and segment did to the knowledge base, oldest first. */
export async function GET() {
  try {
    return NextResponse.json({ changes: loadChanges() });
  } catch (error) {
    console.error('Error in GET /api/knowledge/changes:', error);
    return NextResponse.json({ error: 'Failed to read the change log' }, { status: 500 });
  }
}
