import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { AlertTriangle, ArrowRight, Bell, CalendarClock, CheckCircle2, Clock, Info, Lock, Wand2 } from 'lucide-react';
import type { Task } from '../types';
import { useStore } from '../store/Store';
import { setTaskStatus } from '../lib/tasks';
import { dayLoad, effectiveDate, planningAlerts, rankOpen, weekStats, type Scored } from '../lib/engine';
import { occurrencesBetween } from '../lib/reminders';
import { addDaysISO, daysUntil, fmtDate, fmtMinutes, fmtMoney, fmtWeekday, nowSP, pct, relativeDue, todayISO } from '../lib/utils';
import { Badge, Button, Card, Progress, SectionTitle } from '../components/ui';
import { ProjectTag, BlockedBadge, DueLabel } from '../components/TaskBits';
import { TaskModal } from '../components/TaskModal';
import { ReplanModal } from '../components/ReplanModal';

function Row({ s, onOpen, onToggle, showReasons }: { s: Scored; onOpen: () => void; onToggle: () => void; showReasons?: boolean }) {
  const t = s.task;
  return (
    <div className={clsx('flex items-center gap-3 px-4 py-2.5', s.blocked.length && 'opacity-70')}>
      <input type="checkbox" aria-label={`Concluir ${t.title}`} className="accent-[#3F7D58] h-4 w-4 shrink-0" checked={t.status === 'done'} onChange={onToggle} disabled={s.blocked.length > 0} title={s.blocked.length ? 'Aguardando outras tarefas' : ''} />
      <button className="flex-1 min-w-0 text-left" onClick={onOpen}>
        <p className={clsx('text-sm truncate', t.status === 'done' && 'line-through text-ink-faint')}>{t.title}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
          <ProjectTag id={t.projectId} />
          <DueLabel t={t} />
          <BlockedBadge t={t} />
          {showReasons && s.reasons.length > 0 && <span className="text-[11px] text-ink-faint">{s.reasons.slice(0, 3).join(' · ')}</span>}
        </div>
      </button>
      {t.estimateMin ? <span className="text-[11px] text-ink-faint hidden sm:inline">{fmtMinutes(t.estimateMin)}</span> : null}
    </div>
  );
}

export default function Dashboard() {
  const { data, update } = useStore();
  const [editing, setEditing] = useState<Task | null>(null);
  const [replan, setReplan] = useState(false);
  const today = todayISO();
  const now = nowSP();
  const cap = data.settings.dailyCapacityMin || 480;

  const ranked = useMemo(() => rankOpen(data), [data]);
  const todayList = ranked.filter((s) => (effectiveDate(s.task) ?? '9999') <= today);
  const overdue = ranked.filter((s) => s.task.dueDate && s.task.dueDate < today);
  const todayOnly = todayList.filter((s) => !(s.task.dueDate && s.task.dueDate < today));
  const nowTask = todayList.find((s) => !s.blocked.length) ?? ranked.find((s) => !s.blocked.length);
  const doneToday = data.tasks.filter((t) => t.status === 'done' && t.completedAt && t.completedAt.slice(0, 10) === today);
  const load = dayLoad(data, today);

  const hardNext = useMemo(() => {
    const items: { title: string; date: string; time: string | null; href: string; left: number }[] = [];
    data.tasks.filter((t) => t.status !== 'done' && t.hardDeadline && t.dueDate && t.dueDate >= today).forEach((t) => items.push({ title: t.title, date: t.dueDate!, time: t.dueTime, href: '#/tasks', left: 0 }));
    data.projects.filter((p) => p.hardDeadline && p.deadline && p.deadline >= today && p.status !== 'done').forEach((p) =>
      items.push({ title: p.name, date: p.deadline!, time: null, href: `#/projects/${p.id}`, left: data.tasks.filter((t) => t.projectId === p.id && t.status !== 'done').length }),
    );
    return items.sort((a, b) => (a.date + (a.time ?? '99') < b.date + (b.time ?? '99') ? -1 : 1));
  }, [data, today]);
  const critical = hardNext.find((x) => !(x.date === today && x.time && x.time < now.time)) ?? hardNext[0];

  const alerts = useMemo(() => planningAlerts(data), [data]);
  const week = weekStats(data);

  const upcoming = useMemo(() => {
    const end = addDaysISO(today, 7);
    const items: { date: string; time: string; title: string; kind: string }[] = [];
    data.reminders.filter((r) => r.enabled).forEach((r) => occurrencesBetween(r, today, end).forEach((d) => (d > today || r.time >= now.time) && items.push({ date: d, time: r.time, title: r.title, kind: 'Lembrete' })));
    data.events.filter((e) => e.date >= today && e.date <= end).forEach((e) => items.push({ date: e.date, time: '', title: e.title, kind: 'Evento' }));
    data.aupair.families.filter((f) => f.interviewDate && f.interviewDate >= today && f.interviewDate <= end).forEach((f) => items.push({ date: f.interviewDate!, time: '', title: `Entrevista: ${f.name}`, kind: 'Au Pair' }));
    return items.sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1)).slice(0, 8);
  }, [data, today, now.time]);

  const projects = data.projects.filter((p) => p.status === 'active').map((p) => {
    const ts = data.tasks.filter((t) => t.projectId === p.id);
    return { p, total: ts.length, done: ts.filter((t) => t.status === 'done').length };
  });

  // finance snapshot
  const tx = data.transactions;
  const toReceive = tx.filter((x) => x.type === 'income' && (x.status === 'pending' || x.status === 'planned'));
  const toPay = tx.filter((x) => x.type === 'expense' && (x.status === 'pending' || x.status === 'planned'));
  const sumBRL = (l: typeof tx) => l.filter((x) => x.currency === 'BRL' && x.amount !== null).reduce((a, x) => a + (x.amount ?? 0), 0);
  const undefinedCount = [...toReceive, ...toPay].filter((x) => x.amount === null).length;
  const finAlerts = [...toPay, ...toReceive].filter((x) => x.dueDate && x.dueDate <= addDaysISO(today, 10)).sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1));
  const reserve = data.finance.deposits.reduce((a, x) => a + x.amountAud, 0);

  const toggle = (t: Task) => update((d) => setTaskStatus(d, t.id, t.status === 'done' ? 'todo' : 'done'));
  const greeting = now.time < '12:00' ? 'Bom dia' : now.time < '18:00' ? 'Boa tarde' : 'Boa noite';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <p className="text-sm text-ink-muted capitalize">{fmtWeekday(today)}, {fmtDate(today)} · {now.time}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{greeting}{data.settings.userName ? `, ${data.settings.userName}` : ''}.</h1>
        </div>
        <Button onClick={() => setReplan(true)}><Wand2 size={14} /> Replanejar</Button>
      </div>

      {data.projects.length <= 1 && (
        <Card className="p-4 text-sm flex flex-col sm:flex-row sm:items-center gap-3">
          <p className="flex-1">Seu plano pessoal ainda não foi importado. Ele fica num arquivo privado (fora do GitHub) e entra em <strong>Settings → Importar plano</strong>, sem duplicar nada.</p>
          <a href="#/settings"><Button variant="primary">Importar plano</Button></a>
        </Card>
      )}

      {/* 1 + 3: agora / próximo deadline */}
      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="p-5 lg:col-span-2 border-ink/20">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">O que fazer agora</p>
          {nowTask ? (
            <div className="mt-2 flex flex-col sm:flex-row sm:items-center gap-3">
              <button className="flex-1 min-w-0 text-left" onClick={() => setEditing(nowTask.task)}>
                <p className="text-lg font-semibold leading-snug">{nowTask.task.title}</p>
                <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1 items-center">
                  <ProjectTag id={nowTask.task.projectId} />
                  <DueLabel t={nowTask.task} />
                  {nowTask.task.estimateMin && <span className="text-[11px] text-ink-faint">~{fmtMinutes(nowTask.task.estimateMin)}</span>}
                </div>
                <p className="text-xs text-ink-muted mt-2">Por quê: {nowTask.reasons.join(' · ') || 'maior prioridade disponível'}</p>
              </button>
              <Button variant="primary" onClick={() => toggle(nowTask.task)}><CheckCircle2 size={15} /> Concluir</Button>
            </div>
          ) : (
            <p className="text-sm text-ink-muted mt-2">Nenhuma tarefa disponível agora.</p>
          )}
        </Card>
        <a href={critical?.href ?? '#/calendar'} className="block">
          <Card className={clsx('p-5 h-full', critical && (daysUntil(critical.date) ?? 9) <= 1 ? 'border-crit/40 bg-crit-soft/40' : '')}>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Próximo deadline crítico</p>
            {critical ? (
              <>
                <p className="text-base font-semibold mt-2 leading-snug">{critical.title}</p>
                <p className="text-sm mt-1">
                  <Clock size={13} className="inline -mt-0.5 mr-1 text-crit" />
                  {fmtDate(critical.date, false)}{critical.time ? ` até ${critical.time}` : ''} · <span className="text-crit font-medium">{relativeDue(critical.date)}</span>
                </p>
                {critical.left > 0 && <p className="text-xs text-ink-muted mt-1">{critical.left} tarefas abertas no projeto</p>}
              </>
            ) : (
              <p className="text-sm text-ink-muted mt-2">Nenhum deadline absoluto à frente.</p>
            )}
          </Card>
        </a>
      </div>

      {/* alerts */}
      {alerts.length > 0 && (
        <div className="space-y-2">
          {alerts.slice(0, 5).map((a) => (
            <a key={a.id} href={a.href ?? '#/tasks'} className={clsx('flex gap-3 rounded-xl border p-3 text-sm', a.tone === 'crit' ? 'border-crit/30 bg-crit-soft' : a.tone === 'warn' ? 'border-warn/30 bg-warn-soft' : 'border-line bg-white')}>
              {a.tone === 'info' ? <Info size={16} className="shrink-0 mt-0.5" /> : <AlertTriangle size={16} className={clsx('shrink-0 mt-0.5', a.tone === 'crit' ? 'text-crit' : 'text-warn')} />}
              <div>
                <p className="font-medium">{a.title}</p>
                {a.detail && <p className="text-xs text-ink-muted mt-0.5">{a.detail}</p>}
              </div>
            </a>
          ))}
          {alerts.length > 5 && <p className="text-xs text-ink-faint">+{alerts.length - 5} alertas</p>}
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* 2: hoje */}
          <div>
            <SectionTitle action={<a href="#/tasks" className="text-xs text-ink-muted hover:text-ink inline-flex items-center gap-1">My Tasks <ArrowRight size={12} /></a>}>
              Hoje · {todayOnly.length} abertas · {doneToday.length} concluídas
            </SectionTitle>
            <div className="flex items-center gap-3 mb-2">
              <Progress value={Math.min(100, pct(load.minutes, cap))} tone={load.minutes > cap ? 'dark' : 'ok'} />
              <span className={clsx('text-[11px] whitespace-nowrap', load.minutes > cap ? 'text-crit font-medium' : 'text-ink-faint')}>
                {fmtMinutes(load.minutes)} / {fmtMinutes(cap)}
              </span>
            </div>
            <Card className="divide-y divide-line">
              {todayOnly.length === 0 && <p className="p-4 text-sm text-ink-faint">Nada planejado para hoje.</p>}
              {todayOnly.map((s) => <Row key={s.task.id} s={s} showReasons onOpen={() => setEditing(s.task)} onToggle={() => toggle(s.task)} />)}
            </Card>
          </div>

          {/* 4: atrasadas */}
          {overdue.length > 0 && (
            <div>
              <SectionTitle>
                <span className="text-crit">Atrasadas · {overdue.length}</span>
              </SectionTitle>
              <Card className="divide-y divide-line border-crit/30">
                {overdue.map((s) => <Row key={s.task.id} s={s} onOpen={() => setEditing(s.task)} onToggle={() => toggle(s.task)} />)}
              </Card>
            </div>
          )}

          {/* deadlines */}
          <div>
            <SectionTitle>Deadlines</SectionTitle>
            <Card className="divide-y divide-line">
              {hardNext.length === 0 && <p className="p-4 text-sm text-ink-faint">Sem deadlines absolutos.</p>}
              {hardNext.slice(0, 6).map((x, i) => (
                <a key={i} href={x.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-stone-50">
                  <div className="w-12 shrink-0 text-center">
                    <p className="text-[10px] uppercase text-ink-faint">{fmtDate(x.date, false).split(' ')[1]}</p>
                    <p className="text-lg font-semibold leading-none">{fmtDate(x.date, false).split(' ')[0]}</p>
                  </div>
                  <p className="flex-1 text-sm truncate">{x.title}</p>
                  <span className="text-xs text-ink-muted whitespace-nowrap">{x.time ? `até ${x.time} · ` : ''}{relativeDue(x.date)}</span>
                </a>
              ))}
            </Card>
          </div>
        </div>

        <div className="space-y-6">
          {/* week progress */}
          <div>
            <SectionTitle>Progresso semanal</SectionTitle>
            <Card className="p-4">
              <div className="flex items-baseline justify-between">
                <p className="text-2xl font-semibold tabular-nums">{week.pct}%</p>
                <p className="text-xs text-ink-muted">{week.done}/{week.planned} tarefas · {fmtDate(week.start, false)}–{fmtDate(week.end, false)}</p>
              </div>
              <Progress value={week.pct} className="mt-3" />
            </Card>
          </div>

          {/* 6: finanças */}
          <div>
            <SectionTitle action={<a href="#/finance" className="text-xs text-ink-muted hover:text-ink">Finance</a>}>Situação financeira</SectionTitle>
            <Card className="p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs text-ink-muted">A receber</p>
                  <p className="font-semibold tabular-nums">{fmtMoney(sumBRL(toReceive), 'BRL')}</p>
                  <p className="text-[11px] text-ink-faint">{toReceive.length} lançamento(s)</p>
                </div>
                <div>
                  <p className="text-xs text-ink-muted">A pagar</p>
                  <p className="font-semibold tabular-nums">{fmtMoney(sumBRL(toPay), 'BRL')}</p>
                  <p className="text-[11px] text-ink-faint">{toPay.length} lançamento(s)</p>
                </div>
              </div>
              {undefinedCount > 0 && <p className="text-[11px] text-warn">{undefinedCount} valor(es) ainda a definir — totais incompletos.</p>}
              {finAlerts.length > 0 && (
                <ul className="text-xs space-y-1 border-t border-line pt-2">
                  {finAlerts.slice(0, 4).map((x) => (
                    <li key={x.id} className="flex justify-between gap-2">
                      <span className="truncate">{x.type === 'income' ? '↓' : '↑'} {x.description}</span>
                      <span className={clsx('whitespace-nowrap', x.dueDate! < today ? 'text-crit' : 'text-ink-muted')}>{fmtDate(x.dueDate, false)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-ink-faint border-t border-line pt-2">Reserva Melbourne: {fmtMoney(reserve, 'AUD')} de {fmtMoney(data.finance.goalAud, 'AUD')}</p>
            </Card>
          </div>

          {/* 5: projetos */}
          <div>
            <SectionTitle action={<a href="#/projects" className="text-xs text-ink-muted hover:text-ink">Projetos</a>}>Projetos em andamento</SectionTitle>
            <Card className="p-4 space-y-3">
              {projects.map(({ p, total, done }) => (
                <a key={p.id} href={`#/projects/${p.id}`} className="block">
                  <div className="flex justify-between text-xs mb-1 gap-2">
                    <span className="inline-flex items-center gap-1.5 truncate"><span className="h-2 w-2 rounded-full shrink-0" style={{ background: p.color }} />{p.name}</span>
                    <span className="text-ink-faint tabular-nums whitespace-nowrap">{p.deadline && p.hardDeadline ? <Badge tone="crit" className="mr-1">{fmtDate(p.deadline, false)}</Badge> : null}{done}/{total}</span>
                  </div>
                  <Progress value={pct(done, total)} />
                </a>
              ))}
            </Card>
          </div>

          {/* compromissos */}
          <div>
            <SectionTitle action={<a href="#/reminders" className="text-xs text-ink-muted hover:text-ink">Reminders</a>}>Próximos compromissos</SectionTitle>
            <Card className="divide-y divide-line">
              {upcoming.length === 0 && <p className="p-4 text-sm text-ink-faint">Nada nos próximos 7 dias.</p>}
              {upcoming.map((u, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="w-16 shrink-0 text-xs text-ink-muted">{u.date === today ? 'hoje' : fmtDate(u.date, false)}{u.time && ` ${u.time}`}</span>
                  {u.kind === 'Lembrete' ? <Bell size={12} className="text-warn shrink-0" /> : <CalendarClock size={12} className="text-ink-faint shrink-0" />}
                  <span className="truncate">{u.title}</span>
                </div>
              ))}
            </Card>
          </div>

          {ranked.some((s) => s.blocked.length) && (
            <p className="text-[11px] text-ink-faint inline-flex items-center gap-1.5"><Lock size={11} /> Tarefas com cadeado aguardam outras tarefas e não podem ser concluídas antes.</p>
          )}
        </div>
      </div>
      {editing && <TaskModal task={editing} onClose={() => setEditing(null)} />}
      {replan && <ReplanModal onClose={() => setReplan(false)} />}
    </div>
  );
}
