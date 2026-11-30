import { useState } from 'react';
import clsx from 'clsx';
import { Bell, BellOff, CalendarPlus, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Reminder } from '../types';
import { useStore } from '../store/Store';
import { RECURRENCES } from '../lib/constants';
import { buildICS, nextOccurrence, notificationsSupported, notify, requestNotifications } from '../lib/reminders';
import { downloadFile, fmtDate, nowSP, todayISO, uid } from '../lib/utils';
import { Badge, Button, Card, Empty, Field, IconButton, Input, Modal, PageHeader, SectionTitle, Select, Textarea } from '../components/ui';

function ReminderModal({ r, onClose }: { r: Reminder; onClose: () => void }) {
  const { data, update } = useStore();
  const [x, setX] = useState(r);
  const isNew = !data.reminders.some((y) => y.id === x.id);
  const set = <K extends keyof Reminder>(k: K, v: Reminder[K]) => setX({ ...x, [k]: v });
  const save = () => {
    if (!x.title.trim() || !x.date || !x.time) return;
    const changedTiming = !isNew && (r.date !== x.date || r.time !== x.time || r.recurrence !== x.recurrence);
    const next = changedTiming ? { ...x, lastFired: null } : x;
    update((d) => ({ ...d, reminders: isNew ? [...d.reminders, next] : d.reminders.map((y) => (y.id === x.id ? next : y)) }));
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={isNew ? 'Novo lembrete' : 'Editar lembrete'} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!x.title.trim() || !x.date || !x.time} onClick={save}>Salvar</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Lembrete" className="sm:col-span-2"><Input autoFocus value={x.title} onChange={(e) => set('title', e.target.value)} /></Field>
        <Field label="Data"><Input type="date" value={x.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label="Horário (Brasília)"><Input type="time" value={x.time} onChange={(e) => set('time', e.target.value)} /></Field>
        <Field label="Repetição">
          <Select value={x.recurrence} onChange={(e) => set('recurrence', e.target.value as Reminder['recurrence'])}>
            {RECURRENCES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </Select>
        </Field>
        {x.recurrence !== 'none' && <Field label="Repetir até"><Input type="date" value={x.until ?? ''} onChange={(e) => set('until', e.target.value || null)} /></Field>}
        <Field label="Tarefa vinculada" className="sm:col-span-2">
          <Select value={x.taskId ?? ''} onChange={(e) => set('taskId', e.target.value || null)}>
            <option value="">Nenhuma</option>
            {data.tasks.filter((t) => t.status !== 'done' || t.id === x.taskId).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </Select>
        </Field>
        <Field label="Notas" className="sm:col-span-2"><Textarea value={x.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export default function Reminders() {
  const { data, update } = useStore();
  const [editing, setEditing] = useState<Reminder | null>(null);
  const [perm, setPerm] = useState<string>(notificationsSupported() ? Notification.permission : 'unsupported');
  const today = todayISO();
  const now = nowSP();
  const withNext = data.reminders
    .map((r) => ({ r, next: nextOccurrence(r, today) }))
    .map(({ r, next }) => ({ r, next: next === today && r.time < now.time && r.recurrence !== 'none' ? nextOccurrence(r, addOne(today)) : next }))
    .sort((a, b) => ((a.next ?? '9999') + a.r.time < (b.next ?? '9999') + b.r.time ? -1 : 1));
  const active = withNext.filter((x) => x.r.enabled && x.next && !(x.next === today && x.r.time < now.time && x.r.recurrence === 'none' && x.r.lastFired));
  const past = withNext.filter((x) => !active.includes(x));

  const enable = async () => {
    const p = await requestNotifications();
    setPerm(p);
    if (p === 'granted') {
      update((d) => ({ ...d, settings: { ...d.settings, notifyEnabled: true } }));
      void notify('Notificações ativadas', 'Você receberá lembretes enquanto o Command Center estiver aberto.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reminders"
        subtitle="Lembretes pontuais e recorrentes (horário de Brasília)."
        actions={<Button variant="primary" onClick={() => setEditing({ id: uid(), title: '', date: today, time: '09:00', recurrence: 'none', until: null, taskId: null, projectId: null, enabled: true, lastFired: null, notes: '' })}><Plus size={15} /> Lembrete</Button>}
      />

      <div className="grid md:grid-cols-2 gap-4">
        <Card className="p-5">
          <p className="font-medium text-sm inline-flex items-center gap-2"><CalendarPlus size={15} /> Alarmes no celular (recomendado)</p>
          <p className="text-xs text-ink-muted mt-1.5">
            Baixe o arquivo de calendário e abra no iPhone/Mac (Calendário) ou importe no Google Agenda. Cada lembrete vira um evento com alarme no horário, e cada prazo
            gera um alerta às 9h da véspera — <strong>funciona mesmo com o site fechado</strong>. Depois de mudar lembretes, baixe de novo.
          </p>
          <div className="flex flex-wrap gap-2 mt-3">
            <Button variant="primary" onClick={() => downloadFile('command-center-lembretes.ics', buildICS(data), 'text/calendar')}><CalendarPlus size={14} /> Lembretes + prazos (.ics)</Button>
            <Button onClick={() => downloadFile('command-center-so-lembretes.ics', buildICS(data, { reminders: true, deadlines: false }), 'text/calendar')}>Só lembretes</Button>
          </div>
        </Card>
        <Card className="p-5">
          <p className="font-medium text-sm inline-flex items-center gap-2">{perm === 'granted' ? <Bell size={15} className="text-ok" /> : <BellOff size={15} />} Notificações do navegador</p>
          <p className="text-xs text-ink-muted mt-1.5">
            Disparam no horário enquanto o Command Center estiver aberto (inclusive em outra aba). No iPhone, funcionam com o site adicionado à Tela de Início.
            Resumo diário às 8h e resumo semanal às segundas.
          </p>
          <div className="flex flex-wrap gap-2 mt-3 items-center">
            {perm === 'unsupported' && <span className="text-xs text-warn">Este navegador não suporta notificações.</span>}
            {perm === 'denied' && <span className="text-xs text-crit">Notificações bloqueadas nas configurações do navegador.</span>}
            {perm === 'default' && <Button variant="primary" onClick={enable}>Ativar notificações</Button>}
            {perm === 'granted' && (
              <>
                <Badge tone="ok">Ativadas</Badge>
                <Button size="sm" onClick={() => notify('Teste', 'As notificações estão funcionando.')}>Testar</Button>
              </>
            )}
          </div>
        </Card>
      </div>

      <div>
        <SectionTitle>Próximos · {active.length}</SectionTitle>
        {active.length === 0 ? <Empty>Nenhum lembrete ativo.</Empty> : (
          <Card className="divide-y divide-line">
            {active.map(({ r, next }) => <Row key={r.id} r={r} next={next} onEdit={() => setEditing(r)} />)}
          </Card>
        )}
      </div>
      {past.length > 0 && (
        <div>
          <SectionTitle>Encerrados ou pausados · {past.length}</SectionTitle>
          <Card className="divide-y divide-line opacity-80">
            {past.map(({ r, next }) => <Row key={r.id} r={r} next={next} onEdit={() => setEditing(r)} />)}
          </Card>
        </div>
      )}
      {editing && <ReminderModal r={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

const addOne = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  const x = new Date(y, m - 1, d + 1);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

function Row({ r, next, onEdit }: { r: Reminder; next: string | null; onEdit: () => void }) {
  const { data, update } = useStore();
  const task = data.tasks.find((t) => t.id === r.taskId);
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <button
        onClick={() => update((d) => ({ ...d, reminders: d.reminders.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)) }))}
        className={clsx('shrink-0', r.enabled ? 'text-warn' : 'text-ink-faint')}
        aria-label={r.enabled ? 'Pausar' : 'Ativar'}
        title={r.enabled ? 'Pausar' : 'Ativar'}
      >
        {r.enabled ? <Bell size={16} /> : <BellOff size={16} />}
      </button>
      <button className="flex-1 min-w-0 text-left" onClick={onEdit}>
        <p className={clsx('text-sm truncate', !r.enabled && 'text-ink-faint')}>{r.title}</p>
        <p className="text-[11px] text-ink-muted">
          {next ? `${fmtDate(next, false)} às ${r.time}` : `${fmtDate(r.date, false)} às ${r.time}`}
          {r.recurrence !== 'none' && ` · ${RECURRENCES.find((x) => x.id === r.recurrence)?.label.toLowerCase()}${r.until ? ` até ${fmtDate(r.until, false)}` : ''}`}
          {task && ` · ${task.title}`}
        </p>
      </button>
      <IconButton label="Editar" onClick={onEdit}><Pencil size={14} /></IconButton>
      <IconButton label="Excluir" className="hover:text-crit" onClick={() => confirm(`Excluir o lembrete “${r.title}”?`) && update((d) => ({ ...d, reminders: d.reminders.filter((x) => x.id !== r.id) }))}><Trash2 size={14} /></IconButton>
    </div>
  );
}
