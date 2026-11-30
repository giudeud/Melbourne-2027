import type { AppData, HistoryEntry } from '../types';
import { uid } from './utils';
import { STATUSES } from './constants';

type Coll = 'tasks' | 'projects' | 'transactions' | 'reminders' | 'documents' | 'events' | 'notes' | 'sprints' | 'contacts';

const FEM = new Set(['tasks', 'notes', 'sprints']);
const COLLECTIONS: { key: Coll; label: string; name: (x: Record<string, unknown>) => string }[] = [
  { key: 'tasks', label: 'Tarefa', name: (x) => String(x.title ?? '') },
  { key: 'projects', label: 'Projeto', name: (x) => String(x.name ?? '') },
  { key: 'transactions', label: 'Lançamento', name: (x) => String(x.description ?? '') },
  { key: 'reminders', label: 'Lembrete', name: (x) => String(x.title ?? '') },
  { key: 'documents', label: 'Documento', name: (x) => String(x.name ?? '') },
  { key: 'events', label: 'Evento', name: (x) => String(x.title ?? '') },
  { key: 'notes', label: 'Nota', name: (x) => String(x.title ?? '') },
  { key: 'sprints', label: 'Sprint', name: (x) => String(x.name ?? '') },
  { key: 'contacts', label: 'Contato', name: (x) => String(x.name ?? '') },
];

const FIELD_LABEL: Record<string, string> = {
  title: 'nome', status: 'status', dueDate: 'prazo', scheduledDate: 'dia planejado', priority: 'prioridade', dueTime: 'horário',
  hardDeadline: 'deadline absoluto', dependsOn: 'dependências', projectId: 'projeto', amount: 'valor', description: 'descrição',
  notes: 'observações', checklist: 'checklist', attachments: 'anexos', date: 'data', sprintId: 'sprint', estimateMin: 'estimativa',
};

const IGNORE = new Set(['order', 'lastFired', 'completedAt']);

const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));

function describeChange(coll: Coll, before: Record<string, unknown>, after: Record<string, unknown>): string | null {
  const changed = Object.keys({ ...before, ...after }).filter(
    (k) => !IGNORE.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]),
  );
  if (!changed.length) return null;
  const parts = changed.map((k) => {
    if (coll === 'tasks' && k === 'status') {
      const l = (s: unknown) => STATUSES.find((x) => x.id === s)?.label ?? show(s);
      return `status ${l(before[k])} → ${l(after[k])}`;
    }
    if (['dueDate', 'scheduledDate', 'dueTime', 'amount', 'date', 'priority', 'status'].includes(k)) return `${FIELD_LABEL[k] ?? k} ${show(before[k])} → ${show(after[k])}`;
    return FIELD_LABEL[k] ?? k;
  });
  return parts.join(', ');
}

/** Computes history entries for everything that changed between two states. */
export function diffHistory(prev: AppData, next: AppData): HistoryEntry[] {
  const at = new Date().toISOString();
  const out: HistoryEntry[] = [];
  for (const c of COLLECTIONS) {
    const a = (prev[c.key] ?? []) as unknown as Record<string, unknown>[];
    const b = (next[c.key] ?? []) as unknown as Record<string, unknown>[];
    if (a === b) continue;
    const am = new Map(a.map((x) => [String(x.id), x]));
    const bm = new Map(b.map((x) => [String(x.id), x]));
    for (const [id, x] of bm) {
      const old = am.get(id);
      if (!old) out.push({ id: uid(), at, entity: c.key, entityId: id, action: 'create', summary: `${c.label} ${FEM.has(c.key) ? 'criada' : 'criado'}: “${c.name(x)}”`, snapshot: null });
      else if (old !== x) {
        const s = describeChange(c.key, old, x);
        if (s) out.push({ id: uid(), at, entity: c.key, entityId: id, action: 'update', summary: `${c.label} “${c.name(x)}”: ${s}`, snapshot: old });
      }
    }
    for (const [id, x] of am)
      if (!bm.has(id)) out.push({ id: uid(), at, entity: c.key, entityId: id, action: 'delete', summary: `${c.label} ${FEM.has(c.key) ? 'excluída' : 'excluído'}: “${c.name(x)}”`, snapshot: x });
  }
  return out;
}

export const HISTORY_LIMIT = 1500;
