import { useState } from 'react';
import clsx from 'clsx';
import { ArrowLeft, Clock, KanbanSquare, List, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Project, Task } from '../types';
import { useStore } from '../store/Store';
import { AREAS, PROJECT_IDS, PROJECT_STATUSES, TX_STATUS_LABEL, areaLabel } from '../lib/constants';
import { blockers, scoreTask, taskMap } from '../lib/engine';
import { newTask, setTaskStatus } from '../lib/tasks';
import { fmtDate, fmtMoney, pct, relativeDue, todayISO, uid } from '../lib/utils';
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Progress, SectionTitle, Segmented, Select, Textarea } from '../components/ui';
import { BlockedBadge, DueLabel } from '../components/TaskBits';
import { TaskModal } from '../components/TaskModal';
import Kanban from './Kanban';

const COLORS = ['#B42318', '#3F7D58', '#7A5C8E', '#4B6584', '#B7791F', '#8C5A3C', '#3D7A8A', '#1F2937', '#52525B', '#71717A'];

export function ProjectModal({ project, onClose }: { project: Project; onClose: () => void }) {
  const { data, update } = useStore();
  const [p, setP] = useState(project);
  const [stages, setStages] = useState(project.stages.join('\n'));
  const isNew = !data.projects.some((x) => x.id === p.id);
  const set = <K extends keyof Project>(k: K, v: Project[K]) => setP({ ...p, [k]: v });
  const save = () => {
    if (!p.name.trim()) return;
    const old = data.projects.find((x) => x.id === p.id);
    if (old && old.hardDeadline && old.deadline !== p.deadline && !confirm(`Este projeto tem DEADLINE ABSOLUTO (${fmtDate(old.deadline)}). Confirma a alteração para ${fmtDate(p.deadline)}?`)) return;
    const next = { ...p, stages: stages.split('\n').map((x) => x.trim()).filter(Boolean) };
    update((d) => ({ ...d, projects: isNew ? [...d.projects, next] : d.projects.map((x) => (x.id === p.id ? next : x)) }));
    onClose();
  };
  return (
    <Modal open wide onClose={onClose} title={isNew ? 'Novo projeto' : 'Editar projeto'} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save} disabled={!p.name.trim()}>Salvar</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Nome" className="sm:col-span-2"><Input autoFocus value={p.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Descrição" className="sm:col-span-2"><Textarea value={p.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <Field label="Área">
          <Select value={p.area} onChange={(e) => set('area', e.target.value as Project['area'])}>
            {AREAS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </Select>
        </Field>
        <Field label="Status">
          <Select value={p.status} onChange={(e) => set('status', e.target.value as Project['status'])}>
            {PROJECT_STATUSES.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </Select>
        </Field>
        <Field label="Prazo"><Input type="date" value={p.deadline ?? ''} onChange={(e) => set('deadline', e.target.value || null)} /></Field>
        <Field label="Responsável"><Input value={p.owner} onChange={(e) => set('owner', e.target.value)} /></Field>
        <label className="inline-flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" className="accent-[#B42318] h-4 w-4" checked={p.hardDeadline} onChange={(e) => set('hardDeadline', e.target.checked)} /> Deadline absoluto
        </label>
        <Field label="Etapas (uma por linha)" className="sm:col-span-2"><Textarea value={stages} onChange={(e) => setStages(e.target.value)} /></Field>
        <Field label="Cor" className="sm:col-span-2">
          <div className="flex gap-2 flex-wrap">
            {COLORS.map((c) => (
              <button key={c} type="button" onClick={() => set('color', c)} className={clsx('h-7 w-7 rounded-full border-2', p.color === c ? 'border-ink' : 'border-transparent')} style={{ background: c }} aria-label={c} />
            ))}
          </div>
        </Field>
      </div>
    </Modal>
  );
}

export const blankProject = (): Project => ({
  id: uid(), name: '', area: 'pessoal', description: '', status: 'active', deadline: null, hardDeadline: false, owner: 'Eu', stages: [], color: '#52525B', createdAt: new Date().toISOString(),
});

function ProjectCard({ p }: { p: Project }) {
  const { data } = useStore();
  const ts = data.tasks.filter((t) => t.projectId === p.id);
  const done = ts.filter((t) => t.status === 'done').length;
  const next = ts.filter((t) => t.status !== 'done').map((t) => scoreTask(t, data)).sort((a, b) => b.score - a.score)[0];
  return (
    <a href={`#/projects/${p.id}`} className="block">
      <Card className="p-4 h-full hover:border-ink-faint transition-colors">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-medium text-sm inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: p.color }} />{p.name}</p>
            <p className="text-xs text-ink-muted mt-0.5">{areaLabel(p.area)} · {PROJECT_STATUSES.find((s) => s.id === p.status)?.label}</p>
          </div>
          {p.deadline && <Badge tone={p.hardDeadline ? 'crit' : 'neutral'}>{p.hardDeadline && <Clock size={10} />}{fmtDate(p.deadline, false)}</Badge>}
        </div>
        <div className="flex items-center gap-3 mt-3">
          <Progress value={pct(done, ts.length)} />
          <span className="text-xs tabular-nums text-ink-muted whitespace-nowrap">{done}/{ts.length}</span>
        </div>
        {next && <p className="text-xs text-ink-muted mt-2 truncate">Próximo: {next.task.title}</p>}
      </Card>
    </a>
  );
}

function ProjectDetail({ p }: { p: Project }) {
  const { data, update } = useStore();
  const [editing, setEditing] = useState(false);
  const [task, setTask] = useState<Task | null>(null);
  const [view, setView] = useState<'stages' | 'kanban'>('stages');
  const ts = data.tasks.filter((t) => t.projectId === p.id);
  const done = ts.filter((t) => t.status === 'done').length;
  const map = taskMap(data);
  const txs = data.transactions.filter((x) => x.projectId === p.id);
  const stageNames = [...p.stages, ...new Set(ts.map((t) => t.stage).filter((x): x is string => !!x && !p.stages.includes(x)))];
  const groups: [string, Task[]][] = (
    [...stageNames.map((s) => [s, ts.filter((t) => t.stage === s)]), ['Sem etapa', ts.filter((t) => !t.stage || !stageNames.includes(t.stage))]] as [string, Task[]][]
  ).filter(([, l]) => l.length > 0);
  const sortTasks = (l: Task[]) =>
    [...l].sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || ((a.scheduledDate ?? a.dueDate ?? '9999') < (b.scheduledDate ?? b.dueDate ?? '9999') ? -1 : 1));

  const remove = () => {
    if (!confirm(`Excluir o projeto “${p.name}”? As ${ts.length} tarefas continuam existindo, sem projeto.`)) return;
    update((d) => ({ ...d, projects: d.projects.filter((x) => x.id !== p.id), tasks: d.tasks.map((t) => (t.projectId === p.id ? { ...t, projectId: null } : t)) }));
    location.hash = '#/projects';
  };

  return (
    <div className="space-y-6">
      <a href="#/projects" className="text-sm text-ink-muted hover:text-ink inline-flex items-center gap-1"><ArrowLeft size={14} /> Projetos</a>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight inline-flex items-center gap-2.5"><span className="h-3 w-3 rounded-full" style={{ background: p.color }} />{p.name}</h1>
          <p className="text-sm text-ink-muted mt-1 max-w-2xl">{p.description}</p>
          <div className="flex flex-wrap gap-2 mt-2 text-xs">
            <Badge>{areaLabel(p.area)}</Badge>
            <Badge>{PROJECT_STATUSES.find((s) => s.id === p.status)?.label}</Badge>
            {p.owner && <Badge>Responsável: {p.owner}</Badge>}
            {p.deadline && <Badge tone={p.hardDeadline ? 'crit' : 'neutral'}>{p.hardDeadline ? 'Deadline absoluto' : 'Prazo'}: {fmtDate(p.deadline)} · {relativeDue(p.deadline)}</Badge>}
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          {p.id === PROJECT_IDS.melbourne && <a href="#/melbourne"><Button>Abrir módulo Melbourne</Button></a>}
          {p.id === PROJECT_IDS.vistoEua && <a href="#/immigration/usvisa"><Button>Abrir Visa tracker</Button></a>}
          <Button onClick={() => setEditing(true)}><Pencil size={14} /> Editar</Button>
          <Button variant="danger" onClick={remove}><Trash2 size={14} /></Button>
        </div>
      </div>
      <Card className="p-4 flex items-center gap-4">
        <Progress value={pct(done, ts.length)} className="h-2" />
        <span className="text-sm font-semibold tabular-nums">{pct(done, ts.length)}%</span>
        <span className="text-xs text-ink-muted whitespace-nowrap">{done}/{ts.length} tarefas</span>
      </Card>

      <div className="flex flex-wrap gap-2 items-center">
        <Segmented value={view} onChange={setView} options={[{ id: 'stages', label: <><List size={13} /> Etapas</> }, { id: 'kanban', label: <><KanbanSquare size={13} /> Kanban</> }]} />
        <Button variant="primary" size="sm" className="ml-auto" onClick={() => setTask(newTask({ projectId: p.id, status: 'todo' }))}><Plus size={14} /> Tarefa</Button>
      </div>

      {view === 'kanban' ? (
        <Kanban key={p.id} projectId={p.id} embedded />
      ) : (
        <div className="space-y-5">
          {groups.length === 0 && <Empty>Nenhuma tarefa neste projeto.</Empty>}
          {groups.map(([g, list]) => (
            <section key={g}>
              <div className="flex items-center gap-2 mb-2 text-[13px] font-semibold">
                {g} <span className="text-xs font-normal text-ink-faint">{list.filter((t) => t.status === 'done').length}/{list.length}</span>
              </div>
              <Card className="divide-y divide-line">
                {sortTasks(list).map((t) => {
                  const b = blockers(t, map);
                  return (
                    <div key={t.id} className="flex items-center gap-3 px-4 py-2.5">
                      <input type="checkbox" aria-label={`Concluir ${t.title}`} className="accent-[#3F7D58] h-4 w-4 shrink-0" checked={t.status === 'done'} onChange={() => update((d) => setTaskStatus(d, t.id, t.status === 'done' ? 'todo' : 'done'))} />
                      <button className="flex-1 min-w-0 text-left" onClick={() => setTask(t)}>
                        <p className={clsx('text-sm', t.status === 'done' && 'line-through text-ink-faint')}>{t.title}</p>
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5 items-center">
                          {t.scheduledDate && <span className="text-[11px] text-ink-muted">{fmtDate(t.scheduledDate, false)}</span>}
                          <DueLabel t={t} />
                          <BlockedBadge t={t} />
                          {b.length > 0 && <span className="text-[11px] text-ink-faint truncate"><Lock size={10} className="inline -mt-0.5" /> {b.map((x) => x.title).join(' · ')}</span>}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </Card>
            </section>
          ))}
        </div>
      )}

      {txs.length > 0 && (
        <div>
          <SectionTitle action={<a href="#/finance" className="text-xs text-ink-muted hover:text-ink">Finance</a>}>Financeiro do projeto</SectionTitle>
          <Card className="divide-y divide-line">
            {txs.map((x) => (
              <div key={x.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="flex-1 truncate">{x.type === 'income' ? '↓' : '↑'} {x.description}</span>
                <Badge tone={x.status === 'paid' || x.status === 'received' ? 'ok' : 'neutral'}>{TX_STATUS_LABEL[x.type][x.status]}</Badge>
                <span className="tabular-nums w-28 text-right">{x.amount === null ? <span className="text-ink-faint">a definir</span> : fmtMoney(x.amount, x.currency)}</span>
              </div>
            ))}
          </Card>
        </div>
      )}
      {editing && <ProjectModal project={p} onClose={() => setEditing(false)} />}
      {task && <TaskModal task={task} onClose={() => setTask(null)} />}
    </div>
  );
}

export default function Projects({ id }: { id?: string }) {
  const { data } = useStore();
  const [creating, setCreating] = useState<Project | null>(null);
  const [area, setArea] = useState('all');
  if (id) {
    const p = data.projects.find((x) => x.id === id);
    if (p) return <ProjectDetail key={p.id} p={p} />;
  }
  const today = todayISO();
  const list = data.projects
    .filter((p) => area === 'all' || p.area === area)
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || (a.deadline ?? '9999') .localeCompare(b.deadline ?? '9999'));
  return (
    <div>
      <PageHeader
        title="Projects"
        subtitle="Projetos pessoais e profissionais com etapas, responsáveis, prazos e progresso."
        actions={<Button variant="primary" onClick={() => setCreating(blankProject())}><Plus size={15} /> Novo projeto</Button>}
      />
      <div className="flex flex-wrap gap-1.5 mb-4">
        {[{ id: 'all', label: 'Todos' }, ...AREAS].map((a) => (
          <button key={a.id} onClick={() => setArea(a.id)} className={clsx('h-8 px-2.5 rounded-lg text-xs border', area === a.id ? 'bg-ink text-white border-ink' : 'bg-white border-line text-ink-soft hover:bg-stone-50')}>
            {a.label}
          </button>
        ))}
      </div>
      {list.length === 0 && <Empty>Nenhum projeto.</Empty>}
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {list.map((p) => <ProjectCard key={p.id} p={p} />)}
      </div>
      <p className="text-[11px] text-ink-faint mt-4">Hoje: {fmtDate(today)}. Novos módulos podem ser criados como projetos — todos compartilham tarefas, calendário e finanças.</p>
      {creating && <ProjectModal project={creating} onClose={() => setCreating(null)} />}
    </div>
  );
}
