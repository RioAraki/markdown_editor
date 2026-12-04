import { NextRequest, NextResponse } from 'next/server';
import { deleteArchive, getArchive, updateArchive } from '@/lib/archiveStore';
import { archiveFailure } from '@/lib/archiveResponse';

type RouteContext = { params: Promise<{ id: string }> };

// The id is the document's filename. It stays the same whichever folder the
// document is in, so these routes never need to know the folder.

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    return NextResponse.json({ archive: getArchive((await params).id) });
  } catch (error) {
    return archiveFailure(error, 'Failed to fetch archive');
  }
}

// PUT - change the title, the content, the folder (`folder: ''` is the top level), or several at once
export async function PUT(request: NextRequest, { params }: RouteContext) {
  try {
    const { title, content, folder } = await request.json();
    return NextResponse.json({ success: true, archive: await updateArchive((await params).id, { title, content, folder }) });
  } catch (error) {
    return archiveFailure(error, 'Failed to update archive');
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    deleteArchive((await params).id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return archiveFailure(error, 'Failed to delete archive');
  }
}
