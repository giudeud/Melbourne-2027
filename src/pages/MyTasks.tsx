import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { CalendarDays, KanbanSquare, List, Pencil, Plus, Trash2, Wand2 } from 'lucide-react';
import type { Task } from '../types';
import { useStore } from '../store/Store';
import { applyFilters, deleteTask, emptyFilters, newTask, setTaskStatus, type TaskFilters } from '../lib/tasks';
import { STATUSES } from '../lib/constants';
import { effectiveDate, scoreTask, taskMap } from '../lib/engine';
import { addDaysISO, fmtDate, fmtMinutes, todayISO, weekStartISO } from '../lib/utils';
import { Badge, Button, Card, Empty, IconButton, PageHeader, PriorityBadge, Segmented, Select } from '../components/ui';
import { BlockedBadge, DueLabel, FiltersBar, ProjectTag } from '../components/TaskBits';
import { TaskModal } from '../components/TaskModal';
import { ReplanModal } from '../components/ReplanModal';
import Kanban from './Kanban';
import CalendarPage from './Calendar';

type View = 'list' | 'calendar' | 'kanban';
const GROUPS = ['Atrasadas', 'Hoje', 'Amanhã', 'Esta semana', 'Próximas semanas', 'Sem data definida', 'Concluídas'] as const;

export default function MyTasks() {
  const { data, update } = useStore();
  const [view, setView] = useState<View>(() => {
    try {
      return (localStorage.getItem('cc:tasksView') as View) || 'list';
    } catch {
      return 'list';
    }
  });
  const [f, setF] = useState<TaskFilters>({ ...emptyFilters });
  const [showDone, setShowDone] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [replan, setReplan] = useState(false);
  const today = todayISO();

  const changeView = (v: View) => {
    setView(v);
    try {
      localStorage.setItem('cc:tasksView', v);
    } catch {
      /* ignore */
    }
  };

  const groups = useMemo(() => {
    const map = taskMap(data);
    const tomorrow = addDaysISO(today, 1);
    const weekEnd = addDaysISO(weekStartISO(today), 6);
    const m = new Map<string, { t: Task; score: number }[]>();
    applyFilters(data.tasks, f).forEach((t) => {
      let g: (typeof GROUPS)[number];
      const day = effectiveDate(t);
      if (t.status === 'done') {
        if (!showDone) return;
        g = 'Concluídas';
      } else if (t.dueDate && t.dueDate < today) g = 'Atrasadas';
      else if (!day) g = 'Sem data definida';
      else if (day <= today) g = 'Hoje';
      else if (day === tomorrow) g = 'Amanhã';
      else if (day <= weekEnd) g = 'Esta semana';
      else g = 'Próximas semanas';
      m.set(g, [...(m.get(g) ?? []), { t, score: scoreTask(t, data, map, today).score }]);
    });
    return GROUPS.filter((g) => m.has(g)).map((g) => {
      const list = m.get(g)!;
      if (g === 'Esta semana' || g === 'Próximas semanas')
        list.sort((a, b) => (effectiveDate(a.t)! < effectiveDate(b.t)! ? -1 : effectiveDate(a.t)! > effectiveDate(b.t)! ? 1 : b.score - a.score));
      else if (g === 'Concluídas') list.sort((a, b) => ((b.t.completedAt ?? '') > (a.t.completedAt ?? '') ? 1 : -1));
      else list.sort((a, b) => b.score - a.score);
      return [g, list] as const;
    });
  }, [data, f, showDone, today]);

  const total = groups.reduce((a, [, l]) => a + l.length, 0);

  return (
    <div>
      <PageHeader
        title="My Tasks"
        subtitle="Ordenadas por prioridade real: prazo, urgência, dependências, impacto financeiro e esforço."
        actions={
          <>
            <Segmented
              value={view}
              onChange={changeView}
              options={[
                { id: 'list', label: <><List size={13} /> Lista</> },
                { id: 'calendar', label: <><CalendarDays size={13} /> Calendário</> },
                { id: 'kanban', label: <><KanbanSquare size={13} /> Kanban</> },
              ]}
            />
            <Button onClick={() => setReplan(true)}><Wand2 size={14} /> Replanejar</Button>
            <Button variant="primary" onClick={() => setEditing(newTask({ status: 'todo', scheduledDate: today }))}><Plus size={15} /> Nova tarefa</Button>
          </>
        }
      />

      {view === 'kanban' && <Kanban embedded />}
      {view === 'calendar' && <CalendarPage embedded tasksOnly />}

      {view === 'list' && (
        <>
          <FiltersBar f={f} setF={setF} />
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <label className="inline-flex items-center gap-2 text-sm text-ink-muted">
              <input type="checkbox" className="accent-[#3F7D58]" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Mostrar concluídas
            </label>
            <span className="text-xs text-ink-faint ml-auto">{total} tarefas</span>
          </div>
          {groups.length === 0 && <Empty>Nenhuma tarefa encontrada com esses filtros.</Empty>}
          <div className="space-y-6">
            {groups.map(([g, list]) => {
              const minutes = list.filter((x) => x.t.status !== 'done').reduce((a, x) => a + (x.t.estimateMin ?? 30), 0);
              return (
                <section key={g}>
                  <div className="flex items-center gap-2 mb-2 text-[13px] font-semibold">
                    <span className={clsx(g === 'Atrasadas' && 'text-crit')}>{g}</span>
                    <span className="text-ink-faint font-normal text-xs">{list.length}</span>
                    {(g === 'Hoje' || g === 'Amanhã') && <span className="text-ink-faint font-normal text-xs">· ~{fmtMinutes(minutes)}</span>}
                  </div>
                  <Card className="divide-y divide-line">
                    {list.map(({ t }) => (
                      <div key={t.id} className="flex items-center gap-3 px-3 sm:px-4 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Concluir ${t.title}`}
                          className="accent-[#3F7D58] h-4 w-4 shrink-0"
                          checked={t.status === 'done'}
                          onChange={() => update((d) => setTaskStatus(d, t.id, t.status === 'done' ? 'todo' : 'done'))}
                        />
                        <button className="flex-1 min-w-0 text-left" onClick={() => setEditing(t)}>
                          <p className={clsx('text-sm truncate', t.status === 'done' && 'line-through text-ink-faint')}>{t.title}</p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                            <ProjectTag id={t.projectId} />
                            {t.scheduledDate && t.scheduledDate !== t.dueDate && (g === 'Esta semana' || g === 'Próximas semanas') && (
                              <span className="text-[11px] text-ink-muted">planejada {fmtDate(t.scheduledDate, false)}</span>
                            )}
                            <DueLabel t={t} />
                            <BlockedBadge t={t} />
                          </div>
                        </button>
                        <div className="hidden md:flex items-center gap-2">
                          <PriorityBadge p={t.priority} />
                          {t.status === 'in_progress' && <Badge tone="warn">Em andamento</Badge>}
                        </div>
                        <Select
                          aria-label="Status"
                          className="w-[118px] h-8 text-xs hidden sm:block"
                          value={t.status}
                          onChange={(e) => update((d) => setTaskStatus(d, t.id, e.target.value as Task['status']))}
                        >
                          {STATUSES.map((s) => (
                            <option key={s.id} value={s.id}>{s.label}</option>
                          ))}
                        </Select>
                        <IconButton label="Editar" onClick={() => setEditing(t)}><Pencil size={14} /></IconButton>
                        <IconButton label="Excluir" className="hover:text-crit" onClick={() => confirm(`Excluir “${t.title}”? (fica registrado no histórico e pode ser restaurado)`) && update((d) => deleteTask(d, t.id))}>
                          <Trash2 size={14} />
                        </IconButton>
                      </div>
                    ))}
                  </Card>
                </section>
              );
            })}
          </div>
        </>
      )}
      {editing && <TaskModal task={editing} onClose={() => setEditing(null)} />}
      {replan && <ReplanModal onClose={() => setReplan(false)} />}
    </div>
  );
}
