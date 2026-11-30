/**
 * Plan files: a private JSON (kept OUT of the public repository) with projects, tasks, finance entries,
 * reminders, people and documents. Importing merges by id — running it twice never duplicates anything,
 * and items you already edited are never overwritten.
 */
import type { AppData, Contact, DocumentItem, Project, Reminder, Task, Transaction, UsVisa } from '../types';
import { newTask } from './tasks';

export interface PlanFile {
  kind: 'command-center-plan';
  version: 1;
  name: string;
  createdAt: string;
  projects?: Project[];
  tasks?: Partial<Task>[];
  transactions?: Transaction[];
  reminders?: Reminder[];
  contacts?: Contact[];
  documents?: DocumentItem[];
  usVisa?: Partial<UsVisa>;
}

export const isPlanFile = (x: unknown): x is PlanFile => !!x && typeof x === 'object' && (x as PlanFile).kind === 'command-center-plan';

export function planCounts(d: AppData, p: PlanFile) {
  const missing = <T extends { id: string }>(cur: T[], add?: { id?: string }[]) => (add ?? []).filter((x) => x.id && !cur.some((c) => c.id === x.id)).length;
  return {
    projects: missing(d.projects, p.projects),
    tasks: missing(d.tasks, p.tasks),
    transactions: missing(d.transactions, p.transactions),
    reminders: missing(d.reminders, p.reminders),
    contacts: missing(d.contacts, p.contacts),
    documents: missing(d.documents, p.documents),
  };
}

export function mergePlan(d: AppData, p: PlanFile): AppData {
  const add = <T extends { id: string }>(cur: T[], extra: T[] | undefined) => [...cur, ...(extra ?? []).filter((x) => !cur.some((c) => c.id === x.id))];
  const tasks = (p.tasks ?? []).map((t) => newTask(t));
  const usVisa = { ...d.usVisa };
  if (p.usVisa)
    (Object.keys(p.usVisa) as (keyof UsVisa)[]).forEach((k) => {
      const cur = usVisa[k];
      if (cur === '' || cur === null || cur === 'unknown' || cur === 'not_paid') (usVisa as Record<string, unknown>)[k] = p.usVisa![k];
    });
  return {
    ...d,
    projects: add(d.projects, p.projects),
    tasks: add(d.tasks, tasks),
    transactions: add(d.transactions, p.transactions),
    reminders: add(d.reminders, p.reminders),
    contacts: add(d.contacts, p.contacts),
    documents: add(d.documents, p.documents),
    usVisa,
  };
}
