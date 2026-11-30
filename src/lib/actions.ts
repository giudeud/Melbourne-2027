import type { AppData } from '../types';
import type { Plan } from './nlp';
import { newTask, setTaskStatus } from './tasks';
import { todayISO, uid } from './utils';

/** Applies a confirmed natural-language plan. Returns the new state and the id of the task involved (for “essa tarefa”). */
export function applyPlan(d: AppData, plan: Plan): { data: AppData; taskId: string | null } {
  switch (plan.kind) {
    case 'create_task': {
      const t = newTask({ ...plan.task });
      return { data: { ...d, tasks: [...d.tasks, t] }, taskId: t.id };
    }
    case 'complete_task':
      return { data: setTaskStatus(d, plan.taskId, 'done'), taskId: plan.taskId };
    case 'create_reminder':
      return { data: { ...d, reminders: [...d.reminders, { ...plan.reminder, id: uid(), lastFired: null }] }, taskId: plan.reminder.taskId };
    case 'add_dependency':
      return {
        data: { ...d, tasks: d.tasks.map((t) => (t.id === plan.taskId ? { ...t, dependsOn: [...t.dependsOn, plan.depId] } : t)) },
        taskId: plan.taskId,
      };
    case 'settle_tx':
      return {
        data: { ...d, transactions: d.transactions.map((x) => (x.id === plan.txId ? { ...x, status: plan.status, date: x.date ?? todayISO() } : x)) },
        taskId: null,
      };
  }
}
