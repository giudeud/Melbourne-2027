import { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { useStore } from '../store/Store';
import { dueReminders, notify } from '../lib/reminders';
import { planningAlerts, rankOpen } from '../lib/engine';
import { addDaysISO, nowSP, todayISO } from '../lib/utils';

interface Toast {
  id: string;
  title: string;
  body: string;
}

/**
 * Checks reminders every 30s while the app is open (America/Sao_Paulo time), shows an in-app toast and,
 * if permitted, a system notification. Also sends the daily summary (after 08:00) and weekly summary (Mondays).
 * For alarms with the site closed, use the calendar export in Reminders.
 */
export function ReminderRunner() {
  const { data, update } = useStore();
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    const tick = () => {
      const due = dueReminders(data);
      const now = nowSP();
      // occurrences missed for more than a day are marked as seen silently (no flood of old alerts)
      const recent = due.filter(({ stamp }) => stamp.slice(0, 10) >= addDaysISO(now.date, -1));
      const push: Toast[] = recent.map(({ reminder, stamp }) => ({ id: `${reminder.id}-${stamp}`, title: '🔔 Lembrete', body: reminder.title }));
      let daily = false;
      let weekly = false;
      if (now.time >= '08:00' && data.settings.lastDailySummary !== now.date) {
        daily = true;
        const today = todayISO();
        const top = rankOpen(data, (t) => (t.scheduledDate ?? t.dueDate ?? '9999') <= today).slice(0, 3);
        const overdue = data.tasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < today).length;
        const alerts = planningAlerts(data).filter((a) => a.tone === 'crit').length;
        push.push({
          id: `daily-${now.date}`,
          title: 'Resumo do dia',
          body: `${top.length ? 'Comece por: ' + top.map((s) => s.task.title).join(' · ') : 'Nada urgente hoje.'}${overdue ? ` — ${overdue} atrasada(s)` : ''}${alerts ? ` — ${alerts} alerta(s) crítico(s)` : ''}`,
        });
      }
      if (now.weekday === 1 && now.time >= '08:00' && data.settings.lastWeeklySummary !== now.date) {
        weekly = true;
        const end = addDaysISO(now.date, 6);
        const n = data.tasks.filter((t) => t.status !== 'done' && (t.scheduledDate ?? t.dueDate ?? '9999') <= end).length;
        push.push({ id: `weekly-${now.date}`, title: 'Resumo da semana', body: `${n} tarefas planejadas ou com prazo nesta semana. Veja o Dashboard.` });
      }
      if (!push.length && !due.length) return;
      push.forEach((t) => void notify(t.title, t.body, t.id));
      setToasts((cur) => [...cur, ...push.filter((p) => !cur.some((c) => c.id === p.id))]);
      update((d) => ({
        ...d,
        reminders: d.reminders.map((r) => {
          const hit = due.find((x) => x.reminder.id === r.id);
          return hit ? { ...r, lastFired: hit.stamp } : r;
        }),
        settings: {
          ...d.settings,
          ...(daily ? { lastDailySummary: now.date } : {}),
          ...(weekly ? { lastWeeklySummary: now.date } : {}),
        },
      }));
    };
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, [data, update]);

  if (!toasts.length) return null;
  return (
    <div className="fixed z-50 bottom-4 right-4 left-4 sm:left-auto sm:w-96 space-y-2">
      {toasts.slice(-4).map((t) => (
        <div key={t.id} className="bg-white border border-line rounded-xl shadow-lift p-3 flex gap-3" role="status">
          <Bell size={16} className="text-warn shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium">{t.title}</p>
            <p className="text-sm text-ink-muted">{t.body}</p>
          </div>
          <button onClick={() => setToasts((c) => c.filter((x) => x.id !== t.id))} className="text-ink-faint hover:text-ink" aria-label="Fechar">
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
