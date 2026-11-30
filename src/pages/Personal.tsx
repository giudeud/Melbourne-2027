import { useState } from 'react';
import clsx from 'clsx';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { Contact, Task } from '../types';
import { useStore } from '../store/Store';
import { rankOpen } from '../lib/engine';
import { setTaskStatus } from '../lib/tasks';
import { pct, uid } from '../lib/utils';
import { Button, Card, Empty, Field, IconButton, Input, Modal, PageHeader, Progress, SectionTitle, Textarea } from '../components/ui';
import { BlockedBadge, DueLabel, ProjectTag } from '../components/TaskBits';
import { TaskModal } from '../components/TaskModal';

const PERSONAL_AREAS = new Set(['pessoal', 'saude', 'comunidade']);

function ContactModal({ c, onClose }: { c: Contact; onClose: () => void }) {
  const { data, update } = useStore();
  const [x, setX] = useState(c);
  const isNew = !data.contacts.some((y) => y.id === x.id);
  const save = () => {
    if (!x.name.trim()) return;
    update((d) => ({ ...d, contacts: isNew ? [...d.contacts, x] : d.contacts.map((y) => (y.id === x.id ? x : y)) }));
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={isNew ? 'Nova pessoa' : 'Editar pessoa'} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!x.name.trim()} onClick={save}>Salvar</Button></>}>
      <div className="space-y-3">
        <Field label="Nome" hint="Use nomes distintos para pessoas com o mesmo primeiro nome."><Input autoFocus value={x.name} onChange={(e) => setX({ ...x, name: e.target.value })} /></Field>
        <Field label="Relação"><Input value={x.relation} onChange={(e) => setX({ ...x, relation: e.target.value })} /></Field>
        <Field label="Notas"><Textarea value={x.notes} onChange={(e) => setX({ ...x, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export default function Personal() {
  const { data, update } = useStore();
  const [task, setTask] = useState<Task | null>(null);
  const [contact, setContact] = useState<Contact | null>(null);
  const projects = data.projects.filter((p) => PERSONAL_AREAS.has(p.area));
  const ids = new Set(projects.map((p) => p.id));
  const next = rankOpen(data, (t) => !!t.projectId && ids.has(t.projectId)).slice(0, 12);
  return (
    <div className="space-y-8">
      <PageHeader title="Personal" subtitle="Consultas, compromissos, casa, mudança e vida pessoal." />
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {projects.map((p) => {
          const ts = data.tasks.filter((t) => t.projectId === p.id);
          const done = ts.filter((t) => t.status === 'done').length;
          return (
            <a key={p.id} href={`#/projects/${p.id}`}>
              <Card className="p-4 hover:border-ink-faint h-full">
                <p className="text-sm font-medium inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: p.color }} />{p.name}</p>
                <div className="flex items-center gap-3 mt-3"><Progress value={pct(done, ts.length)} /><span className="text-xs text-ink-muted tabular-nums">{done}/{ts.length}</span></div>
              </Card>
            </a>
          );
        })}
      </div>
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <SectionTitle>Próximas tarefas pessoais (por prioridade)</SectionTitle>
          <Card className="divide-y divide-line">
            {next.length === 0 && <p className="p-4 text-sm text-ink-faint">Nada pendente.</p>}
            {next.map(({ task: t, blocked }) => (
              <div key={t.id} className={clsx('flex items-center gap-3 px-4 py-2.5', blocked.length && 'opacity-70')}>
                <input type="checkbox" aria-label={`Concluir ${t.title}`} className="accent-[#3F7D58] h-4 w-4" checked={false} disabled={blocked.length > 0} onChange={() => update((d) => setTaskStatus(d, t.id, 'done'))} />
                <button className="flex-1 min-w-0 text-left" onClick={() => setTask(t)}>
                  <p className="text-sm truncate">{t.title}</p>
                  <div className="flex flex-wrap gap-x-3 items-center"><ProjectTag id={t.projectId} /><DueLabel t={t} /><BlockedBadge t={t} /></div>
                </button>
              </div>
            ))}
          </Card>
        </div>
        <div>
          <SectionTitle action={<Button size="sm" onClick={() => setContact({ id: uid(), name: '', relation: '', notes: '' })}><Plus size={13} /> Pessoa</Button>}>Pessoas</SectionTitle>
          {data.contacts.length === 0 ? (
            <Empty>Nenhuma pessoa cadastrada.</Empty>
          ) : (
            <Card className="divide-y divide-line">
              {data.contacts.map((c) => (
                <div key={c.id} className="px-4 py-2.5 flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{c.name}</p>
                    <p className="text-xs text-ink-muted">{c.relation}</p>
                    {c.notes && <p className="text-xs text-ink-faint mt-0.5">{c.notes}</p>}
                  </div>
                  <IconButton label="Editar" onClick={() => setContact(c)}><Pencil size={13} /></IconButton>
                  <IconButton label="Excluir" className="hover:text-crit" onClick={() => confirm(`Excluir “${c.name}”?`) && update((d) => ({ ...d, contacts: d.contacts.filter((x) => x.id !== c.id) }))}><Trash2 size={13} /></IconButton>
                </div>
              ))}
            </Card>
          )}
        </div>
      </div>
      {task && <TaskModal task={task} onClose={() => setTask(null)} />}
      {contact && <ContactModal c={contact} onClose={() => setContact(null)} />}
    </div>
  );
}
