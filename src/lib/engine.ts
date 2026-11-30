/**
 * Planning engine: priority scoring, dependencies, overload and conflict detection, and replanning.
 * Rules: deadlines (dueDate) are NEVER changed here — only the planned day (scheduledDate) is suggested.
 */
import type { AppData, Task } from '../types';
import { addDaysISO, daysUntil, fmtDate, fmtMinutes, todayISO, weekStartISO } from './utils';

export const DEFAULT_ESTIMATE = 30;

export const isOpen = (t: Task) => t.status !== 'done';
/** The day a task shows up in daily planning: planned day, else deadline. */
export const effectiveDate = (t: Task) => t.scheduledDate ?? t.dueDate;

export function taskMap(d: AppData) {
  return new Map(d.tasks.map((t) => [t.id, t]));
}

export function blockers(t: Task, map: Map<string, Task>): Task[] {
  return t.dependsOn.map((id) => map.get(id)).filter((x): x is Task => !!x && x.status !== 'done');
}

export function dependents(t: Task, tasks: Task[]): Task[] {
  return tasks.filter((x) => x.dependsOn.includes(t.id));
}

/** True if adding `depId` as a dependency of `taskId` would create a cycle. */
export function wouldCycle(taskId: string, depId: string, map: Map<string, Task>): boolean {
  if (taskId === depId) return true;
  const seen = new Set<string>();
  const stack = [depId];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === taskId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    map.get(id)?.dependsOn.forEach((x) => stack.push(x));
  }
  return false;
}

export interface Scored {
  task: Task;
  score: number;
  reasons: string[];
  blocked: Task[];
}

/**
 * Priority = deadline + urgency + dependencies + financial impact + importance + effort + consequence.
 * Insertion order is never used.
 */
export function scoreTask(t: Task, d: AppData, map = taskMap(d), today = todayISO(), nowTime = '00:00'): Scored {
  const reasons: string[] = [];
  let s = { urgent: 40, high: 28, medium: 16, low: 6 }[t.priority];
  if (t.priority === 'urgent') reasons.push('urgente');
  const n = daysUntil(t.dueDate);
  if (n !== null) {
    if (n < 0) { s += 60; reasons.push(`atrasada (${-n}d)`); }
    else if (n === 0) { s += 45; reasons.push('prazo hoje'); }
    else if (n === 1) { s += 28; reasons.push('prazo amanhã'); }
    else if (n <= 3) { s += 16; reasons.push(`prazo em ${n} dias`); }
    else if (n <= 7) s += 8;
    if (t.hardDeadline && n <= 1) { s += 20; reasons.push('deadline absoluto'); }
  }
  if (t.dueTime && t.dueDate === today) {
    s += 15;
    if (nowTime < t.dueTime) reasons.push(`até ${t.dueTime}`);
  }
  const proj = d.projects.find((p) => p.id === t.projectId);
  const pn = daysUntil(proj?.deadline);
  if (proj?.hardDeadline && pn !== null && pn >= 0 && pn <= 7) { s += 12; reasons.push(`projeto com deadline ${fmtDate(proj.deadline, false)}`); }
  if (t.scheduledDate && t.scheduledDate <= today) {
    s += t.scheduledDate < today ? 18 : 12;
    if (t.scheduledDate < today) reasons.push('ficou para trás no plano');
  }
  const unblocks = dependents(t, d.tasks).filter(isOpen);
  if (unblocks.length) { s += Math.min(18, unblocks.length * 6); reasons.push(`desbloqueia ${unblocks.length}`); }
  if (t.financialImpact) { s += 8; reasons.push('impacto financeiro'); }
  if ((t.estimateMin ?? DEFAULT_ESTIMATE) <= 15) s += 3;
  const blocked = blockers(t, map);
  if (blocked.length) { s = Math.round(s * 0.35); reasons.unshift(`aguardando ${blocked.length} tarefa(s)`); }
  return { task: t, score: Math.round(s), reasons, blocked };
}

export function rankOpen(d: AppData, filter: (t: Task) => boolean = () => true): Scored[] {
  const map = taskMap(d);
  const today = todayISO();
  return d.tasks.filter((t) => isOpen(t) && filter(t)).map((t) => scoreTask(t, d, map, today)).sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------- load / overload
export function dayLoad(d: AppData, iso: string): { minutes: number; tasks: Task[] } {
  const tasks = d.tasks.filter((t) => isOpen(t) && effectiveDate(t) === iso);
  return { minutes: tasks.reduce((a, t) => a + (t.estimateMin ?? DEFAULT_ESTIMATE), 0), tasks };
}

export interface Alert {
  id: string;
  tone: 'crit' | 'warn' | 'info';
  title: string;
  detail?: string;
  href?: string;
}

export function planningAlerts(d: AppData): Alert[] {
  const today = todayISO();
  const cap = d.settings.dailyCapacityMin || 480;
  const map = taskMap(d);
  const out: Alert[] = [];
  const open = d.tasks.filter(isOpen);

  // overload — next 7 days
  for (let i = 0; i < 7; i++) {
    const day = addDaysISO(today, i);
    const { minutes, tasks } = dayLoad(d, day);
    if (minutes > cap)
      out.push({
        id: `load-${day}`,
        tone: minutes > cap * 1.5 ? 'crit' : 'warn',
        title: `Sobrecarga ${i === 0 ? 'hoje' : i === 1 ? 'amanhã' : `em ${fmtDate(day, false)}`}: ${fmtMinutes(minutes)} planejados para ${fmtMinutes(cap)} disponíveis`,
        detail: `${tasks.length} tarefas. Considere mover tarefas sem deadline para outro dia (botão “Replanejar”).`,
        href: '#/tasks',
      });
  }
  // dependency order conflicts & schedule after deadline
  for (const t of open) {
    if (t.scheduledDate && t.dueDate && t.scheduledDate > t.dueDate)
      out.push({ id: `late-${t.id}`, tone: 'crit', title: `“${t.title}” está planejada depois do prazo (${fmtDate(t.dueDate, false)})`, href: '#/tasks' });
    for (const b of blockers(t, map)) {
      const bd = effectiveDate(b);
      const td = effectiveDate(t);
      if (bd && td && bd > td)
        out.push({
          id: `dep-${t.id}-${b.id}`,
          tone: 'warn',
          title: `Dependência fora de ordem: “${t.title}” (${fmtDate(td, false)}) depende de “${b.title}” (${fmtDate(bd, false)})`,
          href: '#/tasks',
        });
    }
  }
  // timed conflicts (same day + same time)
  const timed = new Map<string, Task[]>();
  open.filter((t) => t.dueTime && effectiveDate(t)).forEach((t) => {
    const k = `${effectiveDate(t)} ${t.dueTime}`;
    timed.set(k, [...(timed.get(k) ?? []), t]);
  });
  for (const [k, ts] of timed) if (ts.length > 1) out.push({ id: `time-${k}`, tone: 'warn', title: `Conflito de horário em ${k}: ${ts.map((t) => t.title).join(' · ')}` });

  // hard project deadlines at risk
  for (const p of d.projects.filter((p) => p.hardDeadline && p.deadline && p.status !== 'done')) {
    const left = open.filter((t) => t.projectId === p.id);
    const n = daysUntil(p.deadline);
    if (n !== null && n >= 0 && n <= 7 && left.length) {
      const capLeft = (n + 1) * cap;
      const need = left.reduce((a, t) => a + (t.estimateMin ?? DEFAULT_ESTIMATE), 0);
      if (need > capLeft * 0.6)
        out.push({
          id: `risk-${p.id}`,
          tone: 'crit',
          title: `${p.name}: ${left.length} tarefas (${fmtMinutes(need)}) até ${fmtDate(p.deadline, false)}`,
          detail: 'Ritmo apertado para o deadline absoluto — priorize as tarefas deste projeto.',
          href: `#/projects/${p.id}`,
        });
    }
  }
  return out;
}

// ---------------------------------------------------------------- replanning
export interface PlanChange {
  task: Task;
  from: string | null;
  to: string;
  note?: string;
}

/**
 * Suggests planned days for tasks that slipped (planned in the past) or have a deadline but no planned day.
 * Respects: dependencies (never before a predecessor), deadlines (never after dueDate unless impossible → flagged),
 * daily capacity, and priority score. Never touches dueDate.
 */
export function proposeReplan(d: AppData): PlanChange[] {
  const today = todayISO();
  const cap = d.settings.dailyCapacityMin || 480;
  const map = taskMap(d);
  const load = new Map<string, number>();
  const plan = new Map<string, string>();
  const movable = (t: Task) => isOpen(t) && ((t.scheduledDate && t.scheduledDate < today) || (!t.scheduledDate && !!t.dueDate));

  // tasks staying where they are count toward load
  d.tasks.filter((t) => isOpen(t) && !movable(t)).forEach((t) => {
    const day = effectiveDate(t);
    if (day && day >= today) {
      load.set(day, (load.get(day) ?? 0) + (t.estimateMin ?? DEFAULT_ESTIMATE));
      plan.set(t.id, day);
    }
  });

  const candidates = d.tasks.filter(movable).map((t) => scoreTask(t, d, map, today));
  // topological-ish: place tasks with fewer open predecessors first, then by score
  const depth = (t: Task, seen = new Set<string>()): number => {
    if (seen.has(t.id)) return 0;
    seen.add(t.id);
    return Math.max(0, ...blockers(t, map).map((b) => 1 + depth(b, seen)));
  };
  candidates.sort((a, b) => depth(a.task) - depth(b.task) || b.score - a.score);

  // Weeks with an absolute project deadline are protected: other tasks go after it unless their own deadline forces otherwise.
  const guard = d.projects
    .filter((p) => p.hardDeadline && p.deadline && p.status !== 'done' && p.deadline >= today && p.deadline <= addDaysISO(today, 14))
    .sort((a, b) => (a.deadline! < b.deadline! ? -1 : 1))[0];
  const changes: PlanChange[] = [];
  for (const { task } of candidates) {
    const preds = blockers(task, map).map((b) => plan.get(b.id) ?? effectiveDate(b) ?? today);
    const sortedDays = [today, ...preds].sort();
    let earliest = sortedDays[sortedDays.length - 1];
    let guardNote: string | undefined;
    if (guard && task.projectId !== guard.id && !task.hardDeadline && task.priority !== 'urgent') {
      const after = addDaysISO(guard.deadline!, 1);
      if (!task.dueDate || task.dueDate >= after) earliest = earliest > after ? earliest : after;
      else guardNote = `compete com o deadline de “${guard.name}” (${fmtDate(guard.deadline, false)}) — sugiro adiar o prazo, mas isso precisa da sua autorização`;
    }
    const latest = task.dueDate && task.dueDate >= earliest ? task.dueDate : null;
    const est = task.estimateMin ?? DEFAULT_ESTIMATE;
    let day = earliest;
    let note: string | undefined;
    for (let i = 0; i < 60; i++) {
      if ((load.get(day) ?? 0) + est <= cap) break;
      if (latest && day >= latest) { note = 'dia já cheio, mas é o último possível antes do prazo'; break; }
      day = addDaysISO(day, 1);
    }
    if (task.dueDate && day > task.dueDate) note = `não cabe antes do prazo (${fmtDate(task.dueDate, false)}) — prazo mantido, avalie com atenção`;
    if (task.dueDate && earliest > task.dueDate) note = 'as tarefas das quais ela depende terminam depois do prazo';
    if (guardNote) note = note ? `${guardNote}; ${note}` : guardNote;
    earliest = day;
    load.set(day, (load.get(day) ?? 0) + est);
    plan.set(task.id, day);
    if (day !== task.scheduledDate) changes.push({ task, from: task.scheduledDate, to: day, note });
  }
  return changes;
}

// ---------------------------------------------------------------- weekly stats
export function weekStats(d: AppData, ref = todayISO()) {
  const start = weekStartISO(ref);
  const end = addDaysISO(start, 6);
  const inWeek = (iso: string | null) => !!iso && iso >= start && iso <= end;
  const planned = d.tasks.filter((t) => inWeek(effectiveDate(t)) || (t.completedAt && inWeek(t.completedAt.slice(0, 10))));
  const done = planned.filter((t) => t.status === 'done');
  return { start, end, planned: planned.length, done: done.length, pct: planned.length ? Math.round((done.length / planned.length) * 100) : 0 };
}
