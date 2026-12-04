import { NextRequest, NextResponse } from 'next/server';
import { createArchive, listArchives } from '@/lib/archiveStore';
import { archiveFailure } from '@/lib/archiveResponse';

export type { ArchiveItem } from '@/lib/archiveStore';

// GET - every document, and the folders they can be filed under
export async function GET() {
  try {
    return NextResponse.json(listArchives());
  } catch (error) {
    return archiveFailure(error, 'Failed to fetch archives');
  }
}

// POST - create a document, at the top level unless a folder is named
export async function POST(request: NextRequest) {
  try {
    const { title, content, originalDate, folder } = await request.json();
    if (!title) return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    return NextResponse.json({ success: true, archive: createArchive({ title, content, originalDate, folder }) });
  } catch (error) {
    return archiveFailure(error, 'Failed to create archive');
  }
}
