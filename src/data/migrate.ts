import type { AppData, Task } from '../types';
import { buildMelbourneSeed } from './seed';
import { PROJECT_IDS } from '../lib/constants';

export const CURRENT_VERSION = 2;

const taskDefaults = (t: Partial<Task>): Task =>
  ({
    checklist: [],
    attachments: [],
    projectId: t.sprintId ? PROJECT_IDS.melbourne : null,
    scheduledDate: null,
    dueTime: null,
    hardDeadline: false,
    estimateMin: null,
    dependsOn: [],
    financialImpact: false,
    stage: null,
    ...t,
    category: t.category ?? 'geral',
  }) as Task;

/**
 * Brings any saved dataset (v1 MELBOURNE ’27 or v2 Command Center) up to the current shape.
 * Nothing existing is removed or overwritten: missing fields get defaults, new content is appended.
 */
export function migrate(raw: Partial<AppData>): AppData {
  const base = buildMelbourneSeed();
  const v = raw.version ?? 1;
  const d: AppData = {
    ...base,
    ...raw,
    finance: { ...base.finance, ...(raw.finance ?? {}), rate: { ...base.finance.rate, ...(raw.finance?.rate ?? {}) } },
    visa: { ...base.visa, ...(raw.visa ?? {}) },
    aupair: { ...base.aupair, ...(raw.aupair ?? {}) },
    settings: { ...base.settings, ...(raw.settings ?? {}) },
    usVisa: { ...base.usVisa, ...(raw.usVisa ?? {}) },
    tasks: (raw.tasks ?? base.tasks).map((t) =>
      // v1 tasks all belonged to the Melbourne plan
      taskDefaults(v < 2 ? { ...t, projectId: PROJECT_IDS.melbourne } : t),
    ),
    documents: (raw.documents ?? base.documents).map((x) => ({
      ...x,
      translationSteps: x.translationSteps ?? { quote: false, sent: false, received: false, reviewed: false, stored: false },
    })),
    projects: raw.projects ?? [],
    transactions: raw.transactions ?? [],
    reminders: raw.reminders ?? [],
    contacts: raw.contacts ?? [],
    history: raw.history ?? [],
    imports: raw.imports ?? [],
    events: raw.events ?? base.events,
    notes: raw.notes ?? [],
    sprints: raw.sprints ?? base.sprints,
  };
  if (!d.projects.some((p) => p.id === PROJECT_IDS.melbourne))
    d.projects = [
      {
        id: PROJECT_IDS.melbourne,
        name: 'Melbourne ’27',
        area: 'imigracao',
        description: 'Work & Holiday (subclass 462) + Au Pair. Planejamento integrado ao Command Center.',
        status: 'active',
        deadline: null,
        hardDeadline: false,
        owner: 'Eu',
        stages: [],
        color: '#1F2937',
        createdAt: new Date().toISOString(),
      },
      ...d.projects,
    ];
  if (v < 2) {
    d.history = [
      {
        id: `mig-${Date.now()}`,
        at: new Date().toISOString(),
        entity: 'sistema',
        entityId: 'migration-v2',
        action: 'update',
        summary: 'MELBOURNE ’27 integrado ao Personal Command Center (dados existentes preservados).',
        snapshot: null,
      },
      ...d.history,
    ];
  }
  d.version = CURRENT_VERSION;
  return d;
}

export function buildSeed(): AppData {
  return migrate(buildMelbourneSeed());
}
