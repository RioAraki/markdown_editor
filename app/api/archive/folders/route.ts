import { NextRequest, NextResponse } from 'next/server';
import { createFolder, deleteFolder, listFolders, renameFolder } from '@/lib/archiveStore';
import { archiveFailure } from '@/lib/archiveResponse';

// Folders are directories under the archive, up to five levels deep, named by
// their path from the root: '求职/字节'. An empty one is a real, empty
// directory, so it survives until documents are put in it.

// POST { name, parent? } - make `name` inside `parent` (the top level if omitted)
export async function POST(request: NextRequest) {
  try {
    const { name, parent } = await request.json();
    const folder = createFolder(name, parent ?? '');
    return NextResponse.json({ success: true, folder, folders: listFolders() });
  } catch (error) {
    return archiveFailure(error, 'Failed to create folder');
  }
}

// PUT { name: path, newName } - rename in place. Documents keep their ids, so
// nothing that points at them changes.
export async function PUT(request: NextRequest) {
  try {
    const { name, newName } = await request.json();
    const folder = renameFolder(name, newName);
    return NextResponse.json({ success: true, folder, folders: listFolders() });
  } catch (error) {
    return archiveFailure(error, 'Failed to rename folder');
  }
}

// DELETE { name: path } - remove the folder; what it held moves up one level
export async function DELETE(request: NextRequest) {
  try {
    const moved = deleteFolder((await request.json()).name);
    return NextResponse.json({ success: true, moved, folders: listFolders() });
  } catch (error) {
    return archiveFailure(error, 'Failed to delete folder');
  }
}
