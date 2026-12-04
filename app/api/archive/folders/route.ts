import { NextRequest, NextResponse } from 'next/server';
import { createFolder, deleteFolder, listFolders, renameFolder } from '@/lib/archiveStore';
import { archiveFailure } from '@/lib/archiveResponse';

// Folders are one level of directories under the archive. An empty one is a
// real, empty directory, so it survives until documents are put in it.

export async function POST(request: NextRequest) {
  try {
    const folder = createFolder((await request.json()).name);
    return NextResponse.json({ success: true, folder, folders: listFolders() });
  } catch (error) {
    return archiveFailure(error, 'Failed to create folder');
  }
}

// PUT - rename. Documents keep their ids, so nothing that points at them changes.
export async function PUT(request: NextRequest) {
  try {
    const { name, newName } = await request.json();
    const folder = renameFolder(name, newName);
    return NextResponse.json({ success: true, folder, folders: listFolders() });
  } catch (error) {
    return archiveFailure(error, 'Failed to rename folder');
  }
}

// DELETE - remove the folder and move its documents back to the top level
export async function DELETE(request: NextRequest) {
  try {
    const moved = deleteFolder((await request.json()).name);
    return NextResponse.json({ success: true, moved, folders: listFolders() });
  } catch (error) {
    return archiveFailure(error, 'Failed to delete folder');
  }
}
