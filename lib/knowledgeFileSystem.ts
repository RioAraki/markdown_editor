import path from 'path';
import { guardedFs as fs } from '@/lib/guardedFs';
import { atomicWriteFileSync } from '@/lib/atomicFile';
import { resolveServerPaths } from '@/lib/serverPaths';
import {
  edgesOf, parsePoint, problemsOf, replaceRelations,
  type Edge, type Point, type Problem, type Relation, type Taxonomy,
} from '@shared/knowledge/model';
import { parseChanges, type Change } from '@shared/knowledge/changes';

/**
 * The knowledge base the nightly extraction writes (data/knowledge). The editor
 * only reads it, apart from confirming or removing a relation the model guessed.
 */

const KB = () => resolveServerPaths().knowledge;
const ID = /^[a-z0-9][a-z0-9-]*$/;

export type PointSummary = Omit<Point, 'body'>;

export interface KnowledgeIndex {
  taxonomy: Taxonomy;
  points: PointSummary[];
  edges: Edge[];
  problems: Problem[];
}

function readTaxonomy(): Taxonomy {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(KB(), 'taxonomy.json'), 'utf8'));
    return Array.isArray(parsed?.domains) ? parsed : { domains: [] };
  } catch {
    return { domains: [] };
  }
}

function readPoints(): Point[] {
  const dir = path.join(KB(), 'points');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.md') && ID.test(f.slice(0, -3)))
    .map((f) => parsePoint(f.slice(0, -3), fs.readFileSync(path.join(dir, f), 'utf8')));
}

export function loadIndex(): KnowledgeIndex {
  const taxonomy = readTaxonomy();
  const points = readPoints();
  return {
    taxonomy,
    points: points.map(({ body: _body, ...rest }) => rest),
    edges: edgesOf(points),
    problems: problemsOf(points, taxonomy),
  };
}

export function loadPoint(id: string): Point | null {
  if (!ID.test(id)) return null;
  const file = path.join(KB(), 'points', `${id}.md`);
  if (!fs.existsSync(file)) return null;
  return parsePoint(id, fs.readFileSync(file, 'utf8'));
}

/** An excerpt in sources/, which a page cites by its file name. */
export function loadSource(name: string): string | null {
  if (!/^[\w.-]+$/.test(name)) return null;
  const file = path.join(KB(), 'sources', `${name}.md`);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

/** The change log the extraction run appends to, oldest first. */
export function loadChanges(): Change[] {
  const file = path.join(KB(), 'changes.jsonl');
  return fs.existsSync(file) ? parseChanges(fs.readFileSync(file, 'utf8')) : [];
}

/**
 * Confirm (inferred → stated) or remove one relation, on the page it is
 * written on. Only the relations block of that file changes.
 */
export function changeRelation(owner: string, relation: Pick<Relation, 'type' | 'to'>, action: 'confirm' | 'remove'): Point {
  if (!ID.test(owner)) throw new Error('Invalid page id');
  const file = path.join(KB(), 'points', `${owner}.md`);
  if (!fs.existsSync(file)) throw new Error('Page not found');
  const text = fs.readFileSync(file, 'utf8');
  const point = parsePoint(owner, text);
  const match = (r: Relation) => r.type === relation.type && r.to === relation.to;
  if (!point.relations.some(match)) throw new Error('Relation not found');
  const relations = action === 'remove'
    ? point.relations.filter((r) => !match(r))
    : point.relations.map((r) => (match(r) ? { ...r, inferred: false } : r));
  atomicWriteFileSync(file, replaceRelations(text, relations));
  return parsePoint(owner, fs.readFileSync(file, 'utf8'));
}
