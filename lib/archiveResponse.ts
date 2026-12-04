import { NextResponse } from 'next/server';
import { ArchiveError } from '@/lib/archiveStore';

/** Turn a failure in an archive route into its HTTP answer. */
export function archiveFailure(error: unknown, fallback: string) {
  if (error instanceof ArchiveError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(fallback, error);
  return NextResponse.json({ error: fallback }, { status: 500 });
}
