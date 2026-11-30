import { useEffect, useRef, useState } from 'react';
import { Link2, Lock, Paperclip, Plus, Trash2, X } from 'lucide-react';
import type { Task } from '../types';
import { useStore } from '../store/Store';
import { MELBOURNE_CATEGORIES, PRIORITIES, PROJECT_IDS, STATUSES } from '../lib/constants';
import { dependents, taskMap, wouldCycle } from '../lib/engine';
import { deleteTask, upsertTask } from '../lib/tasks';
import { fmtDate, fmtDateTime, uid } from '../lib/utils';
import { db } from '../lib/backend';
import { Button, Field, IconButton, Input, Modal, Select, Textarea } from './ui';

export function TaskModal({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const { data, update, user } = useStore();
  const [t, setT] = useState<Task | null>(task);
  const [newItem, setNewItem] = useState('');
  const [linkName, setLinkName] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [depPick, setDepPick] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => setT(task), [task]);
  if (!t) return null;
  const isNew = !data.tasks.some((x) => x.id === t.id);
  const set = <K extends keyof Task>(k: K, v: Task[K]) => setT({ ...t, [k]: v });

  const original = data.tasks.find((x) => x.id === t.id) ?? null;
  const save = () => {
    if (!t.title.trim()) return;
    if (original && original.dueDate !== t.dueDate && (original.hardDeadline || t.hardDeadline)) {
      const ok = confirm(
        `“${t.title}” tem DEADLINE ABSOLUTO.\n\nPrazo atual: ${fmtDate(original.dueDate)}\nNovo prazo: ${fmtDate(t.dueDate)}\n\nConfirma a alteração do deadline?`,
      );
      if (!ok) return;
    }
    if (t.scheduledDate && t.dueDate && t.scheduledDate > t.dueDate && !confirm('O dia planejado está depois do prazo. Salvar mesmo assim?')) return;
    update((d) => upsertTask(d, { ...t, title: t.title.trim() }));
    onClose();
  };
  const map = taskMap(data);
  const depOptions = data.tasks.filter((x) => x.id !== t.id && !t.dependsOn.includes(x.id) && !wouldCycle(t.id, x.id, map));
  const unlocks = original ? dependents(original, data.tasks) : [];
  const proj = data.projects.find((p) => p.id === t.projectId);
  const remove = () => {
    if (!confirm(`Excluir a tarefa “${t.title}”?`)) return;
    update((d) => deleteTask(d, t.id));
    onClose();
  };
  const addItem = () => {
    if (!newItem.trim()) return;
    set('checklist', [...t.checklist, { id: uid(), text: newItem.trim(), done: false }]);
    setNewItem('');
  };
  const addLink = () => {
    if (!linkUrl.trim()) return;
    let url = linkUrl.trim();
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    set('attachments', [...t.attachments, { id: uid(), name: linkName.trim() || url, url, kind: 'link' }]);
    setLinkName('');
    setLinkUrl('');
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setUploadErr(null);
    setUploading(true);
    try {
      const url = await db.uploadFile(user.id, f);
      setT((cur) => (cur ? { ...cur, attachments: [...cur.attachments, { id: uid(), name: f.name, url, kind: 'file', size: f.size }] } : cur));
    } catch (e) {
      setUploadErr(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const doneCount = t.checklist.filter((c) => c.done).length;

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={isNew ? 'Nova tarefa' : 'Editar tarefa'}
      footer={
        <>
          {!isNew && (
            <Button variant="danger" onClick={remove} className="mr-auto">
              <Trash2 size={14} /> Excluir
            </Button>
          )}
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={save} disabled={!t.title.trim()}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Nome da tarefa">
          <Input autoFocus value={t.title} onChange={(e) => set('title', e.target.value)} placeholder="Ex.: Conferir validade do passaporte" onKeyDown={(e) => e.key === 'Enter' && save()} />
        </Field>
        <Field label="Descrição">
          <Textarea value={t.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <Field label="Projeto">
            <Select value={t.projectId ?? ''} onChange={(e) => setT({ ...t, projectId: e.target.value || null, stage: null })}>
              <option value="">Sem projeto</option>
              {data.projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
          </Field>
          {proj && proj.stages.length > 0 && (
            <Field label="Etapa">
              <Select value={t.stage ?? ''} onChange={(e) => set('stage', e.target.value || null)}>
                <option value="">—</option>
                {proj.stages.map((x) => (
                  <option key={x} value={x}>{x}</option>
                ))}
              </Select>
            </Field>
          )}
          {t.projectId === PROJECT_IDS.melbourne && (
            <>
              <Field label="Categoria Melbourne">
                <Select value={t.category} onChange={(e) => set('category', e.target.value as Task['category'])}>
                  <option value="geral">Geral</option>
                  {MELBOURNE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Sprint">
                <Select value={t.sprintId ?? ''} onChange={(e) => set('sprintId', e.target.value || null)}>
                  <option value="">Sem sprint</option>
                  {data.sprints.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
              </Field>
            </>
          )}
          <Field label="Prioridade">
            <Select value={t.priority} onChange={(e) => set('priority', e.target.value as Task['priority'])}>
              {PRIORITIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={t.status} onChange={(e) => set('status', e.target.value as Task['status'])}>
              {STATUSES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Dia planejado" hint="Quando você pretende fazer.">
            <Input type="date" value={t.scheduledDate ?? ''} onChange={(e) => set('scheduledDate', e.target.value || null)} />
          </Field>
          <Field label="Prazo (deadline)">
            <Input type="date" value={t.dueDate ?? ''} onChange={(e) => set('dueDate', e.target.value || null)} />
          </Field>
          <Field label="Horário limite">
            <Input type="time" value={t.dueTime ?? ''} onChange={(e) => set('dueTime', e.target.value || null)} />
          </Field>
          <Field label="Estimativa (min)">
            <Input type="number" min={0} step={5} value={t.estimateMin ?? ''} onChange={(e) => set('estimateMin', e.target.value ? Number(e.target.value) : null)} />
          </Field>
          <Field label="Criada em">
            <Input value={fmtDateTime(t.createdAt)} disabled />
          </Field>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-[#B42318] h-4 w-4" checked={t.hardDeadline} onChange={(e) => set('hardDeadline', e.target.checked)} />
            Deadline absoluto <span className="text-xs text-ink-faint">(nunca é movido automaticamente)</span>
          </label>
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-[#3F7D58] h-4 w-4" checked={t.financialImpact} onChange={(e) => set('financialImpact', e.target.checked)} />
            Impacto financeiro
          </label>
        </div>

        <div>
          <span className="text-xs font-medium text-ink-muted">Depende de</span>
          <ul className="space-y-1 mt-1">
            {t.dependsOn.map((id) => {
              const dep = data.tasks.find((x) => x.id === id);
              if (!dep) return null;
              return (
                <li key={id} className="flex items-center gap-2 text-sm">
                  <Lock size={13} className={dep.status === 'done' ? 'text-ok' : 'text-ink-faint'} />
                  <span className={`flex-1 truncate ${dep.status === 'done' ? 'line-through text-ink-faint' : ''}`}>{dep.title}</span>
                  <IconButton label="Remover dependência" onClick={() => set('dependsOn', t.dependsOn.filter((x) => x !== id))}>
                    <X size={14} />
                  </IconButton>
                </li>
              );
            })}
          </ul>
          <div className="flex gap-2 mt-2">
            <Select value={depPick} onChange={(e) => setDepPick(e.target.value)} aria-label="Adicionar dependência">
              <option value="">Adicionar tarefa da qual esta depende…</option>
              {depOptions.map((x) => (
                <option key={x.id} value={x.id}>{x.title}</option>
              ))}
            </Select>
            <Button disabled={!depPick} onClick={() => { set('dependsOn', [...t.dependsOn, depPick]); setDepPick(''); }}>
              <Plus size={14} /> Adicionar
            </Button>
          </div>
          {unlocks.length > 0 && (
            <p className="text-[11px] text-ink-faint mt-1.5">Desbloqueia: {unlocks.map((x) => x.title).join(' · ')}</p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-medium text-ink-muted">Checklist</span>
            {t.checklist.length > 0 && <span className="text-[11px] text-ink-faint">{doneCount}/{t.checklist.length}</span>}
          </div>
          <ul className="space-y-1">
            {t.checklist.map((c) => (
              <li key={c.id} className="flex items-center gap-2 group">
                <input
                  type="checkbox"
                  className="accent-[#3F7D58] h-4 w-4"
                  checked={c.done}
                  onChange={() => set('checklist', t.checklist.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)))}
                />
                <input
                  className={`flex-1 text-sm bg-transparent focus:outline-none ${c.done ? 'line-through text-ink-faint' : ''}`}
                  value={c.text}
                  onChange={(e) => set('checklist', t.checklist.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)))}
                />
                <IconButton label="Remover item" onClick={() => set('checklist', t.checklist.filter((x) => x.id !== c.id))}>
                  <X size={14} />
                </IconButton>
              </li>
            ))}
          </ul>
          <div className="flex gap-2 mt-2">
            <Input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Novo item…" onKeyDown={(e) => e.key === 'Enter' && addItem()} />
            <Button onClick={addItem}><Plus size={14} /> Item</Button>
          </div>
        </div>

        <div>
          <span className="text-xs font-medium text-ink-muted">Anexos e links</span>
          <ul className="space-y-1 mt-1">
            {t.attachments.map((a) => (
              <li key={a.id} className="flex items-center gap-2 text-sm">
                {a.kind === 'link' ? <Link2 size={14} className="text-ink-faint" /> : <Paperclip size={14} className="text-ink-faint" />}
                <a href={a.url} target="_blank" rel="noreferrer" download={a.kind === 'file' && a.url.startsWith('data:') ? a.name : undefined} className="flex-1 truncate underline decoration-line underline-offset-2 hover:decoration-ink">
                  {a.name}
                </a>
                <IconButton label="Remover anexo" onClick={() => set('attachments', t.attachments.filter((x) => x.id !== a.id))}>
                  <X size={14} />
                </IconButton>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_1.4fr_auto] gap-2 mt-2">
            <Input value={linkName} onChange={(e) => setLinkName(e.target.value)} placeholder="Nome (opcional)" />
            <Input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://drive.google.com/…" onKeyDown={(e) => e.key === 'Enter' && addLink()} />
            <Button onClick={addLink}><Link2 size={14} /> Link</Button>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input ref={fileRef} type="file" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()} disabled={uploading}>
              <Paperclip size={14} /> {uploading ? 'Enviando…' : 'Anexar arquivo'}
            </Button>
            {uploadErr && <span className="text-xs text-crit">{uploadErr}</span>}
          </div>
        </div>

        <Field label="Observações">
          <Textarea value={t.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
