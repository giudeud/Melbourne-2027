import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { useStore } from '../store/Store';
import { proposeReplan } from '../lib/engine';
import { fmtDate } from '../lib/utils';
import { Button, Empty, Modal } from './ui';

/** Shows the suggested new planned days and applies only what the user keeps checked. Deadlines are never touched. */
export function ReplanModal({ onClose }: { onClose: () => void }) {
  const { data, update } = useStore();
  const changes = useMemo(() => proposeReplan(data), [data]);
  const [keep, setKeep] = useState<Set<string>>(() => new Set(changes.map((c) => c.task.id)));

  const apply = () => {
    const map = new Map(changes.filter((c) => keep.has(c.task.id)).map((c) => [c.task.id, c.to]));
    update((d) => ({ ...d, tasks: d.tasks.map((t) => (map.has(t.id) ? { ...t, scheduledDate: map.get(t.id)! } : t)) }));
    onClose();
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="Replanejar"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={apply} disabled={!keep.size}>Aplicar {keep.size} mudança(s)</Button>
        </>
      }
    >
      <p className="text-sm text-ink-muted mb-4">
        Sugestão de novos <strong>dias planejados</strong> para tarefas que ficaram para trás ou ainda não têm dia, respeitando dependências, prioridade e sua
        capacidade diária. <strong>Prazos e deadlines não são alterados.</strong>
      </p>
      {changes.length === 0 ? (
        <Empty>Seu plano já está coerente. Nada a mudar.</Empty>
      ) : (
        <ul className="divide-y divide-line border border-line rounded-lg">
          {changes.map((c) => (
            <li key={c.task.id} className="flex items-start gap-3 px-3 py-2.5">
              <input
                type="checkbox"
                className="accent-[#3F7D58] h-4 w-4 mt-0.5"
                checked={keep.has(c.task.id)}
                onChange={(e) => {
                  const n = new Set(keep);
                  e.target.checked ? n.add(c.task.id) : n.delete(c.task.id);
                  setKeep(n);
                }}
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm">{c.task.title}</p>
                <p className="text-xs text-ink-muted flex flex-wrap items-center gap-1.5">
                  {c.from ? fmtDate(c.from, false) : 'sem dia'} <ArrowRight size={11} /> <strong className="text-ink">{fmtDate(c.to, false)}</strong>
                  {c.task.dueDate && <span className="text-ink-faint">· prazo {fmtDate(c.task.dueDate, false)}</span>}
                </p>
                {c.note && (
                  <p className="text-xs text-warn mt-0.5 flex items-start gap-1">
                    <AlertTriangle size={11} /> {c.note}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
