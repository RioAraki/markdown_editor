import { NextResponse } from 'next/server';
import { getTodayDate } from '@/lib/dateUtils';
import { listDays } from '@/lib/todoFileSystem';

export const dynamic = 'force-dynamic';

/** Every day that has a list, with its counts, for the calendar. */
export async function GET() {
  try {
    return NextResponse.json({ today: getTodayDate(), days: await listDays() });
  } catch (error) {
    console.error('Error in GET /api/todo:', error);
    return NextResponse.json({ error: 'Failed to list to-do days' }, { status: 500 });
  }
}
