import { NextResponse } from 'next/server';
import { getTodayDate } from '@/lib/dateUtils';
import { normalize, type TodoDoc } from '@/lib/todo';
import { isDate, openDayWithCarryOver, readBacklog, readDay, writeBacklog, writeDay } from '@/lib/todoFileSystem';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ date: string }> };

// `date` is a day (YYYY-MM-DD) or the word `backlog` for the long-term list.
const BACKLOG = 'backlog';

export async function GET(_req: Request, context: RouteContext) {
  try {
    const { date } = await context.params;
    if (date === BACKLOG) return NextResponse.json(await readBacklog());
    if (!isDate(date)) return NextResponse.json({ error: 'Invalid date format' }, { status: 400 });

    // Only today pulls in what was left unfinished. A past day is history and
    // a future one is a plan made while today is still running.
    const doc = date === getTodayDate() ? await openDayWithCarryOver(date) : ((await readDay(date)) ?? { tasks: [], notes: [] });
    return NextResponse.json(doc);
  } catch (error) {
    console.error('Error in GET /api/todo/[date]:', error);
    return NextResponse.json({ error: 'Failed to read to-do list' }, { status: 500 });
  }
}

export async function PUT(req: Request, context: RouteContext) {
  try {
    const { date } = await context.params;
    const body = (await req.json()) as Partial<TodoDoc>;
    if (!Array.isArray(body.tasks)) return NextResponse.json({ error: 'tasks must be an array' }, { status: 400 });

    const doc: TodoDoc = {
      tasks: normalize(body.tasks),
      notes: Array.isArray(body.notes) ? body.notes.filter((n): n is string => typeof n === 'string') : [],
      carriedFrom: typeof body.carriedFrom === 'string' ? body.carriedFrom : undefined,
    };
    if (date === BACKLOG) await writeBacklog({ ...doc, carriedFrom: undefined });
    else if (isDate(date)) await writeDay(date, doc);
    else return NextResponse.json({ error: 'Invalid date format' }, { status: 400 });

    return NextResponse.json(doc);
  } catch (error) {
    console.error('Error in PUT /api/todo/[date]:', error);
    return NextResponse.json({ error: 'Failed to save to-do list' }, { status: 500 });
  }
}
