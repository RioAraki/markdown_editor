import { NextResponse } from 'next/server';
import { loadIndex } from '@/lib/knowledgeFileSystem';

export const dynamic = 'force-dynamic';

/** Taxonomy, every page without its body, and the edges between them: all the graph needs. */
export async function GET() {
  try {
    return NextResponse.json(loadIndex());
  } catch (error) {
    console.error('Error in GET /api/knowledge:', error);
    return NextResponse.json({ error: 'Failed to read the knowledge base' }, { status: 500 });
  }
}
