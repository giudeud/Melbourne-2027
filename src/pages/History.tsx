import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { AppData, HistoryEntry } from '../types';
import { useStore } from '../store/Store';
import { fmtDateTime } from '../lib/utils';
import { Badge, Button, Card, Empty, Input, PageHeader, Select } from '../components/ui';

const ENTITY: Record<string, string> = {
  tasks: 'Tarefas', projects: 'Projetos', transactions: 'Finance', reminders: 'Lembretes', documents: 'Documentos', events: 'Eventos', notes: 'Notas', sprints: 'Sprints', contacts: 'Pessoas', sistema: 'Sistema',
};

export default function History() {
  const { data, update } = useStore();
  const [entity, setEntity] = useState('all');
  const [q, setQ] = useState('');
  const list = useMemo(
    () => data.history.filter((h) => (entity === 'all' || h.entity === entity) && (!q || h.summary.toLowerCase().includes(q.toLowerCase()))).slice(0, 400),
    [data.history, entity, q],
  );

  const restore = (h: HistoryEntry) => {
    const key = h.entity as keyof AppData;
    const arr = data[key];
    if (!Array.isArray(arr) || !h.snapshot) return;
    if ((arr as { id: string }[]).some((x) => x.id === h.entityId)) return alert('Este item já existe.');
    if (!confirm('Restaurar este item?')) return;
    update((d) => ({ ...d, [key]: [...(d[key] as unknown as unknown[]), h.snapshot] }) as AppData);
  };

  return (
    <div>
      <PageHeader title="History" subtitle="Registro automático de todas as alterações. Itens excluídos podem ser restaurados." />
      <div className="flex flex-wrap gap-2 mb-4">
        <Input className="w-full sm:w-64" placeholder="Pesquisar no histórico…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="w-auto" value={entity} onChange={(e) => setEntity(e.target.value)} aria-label="Tipo">
          <option value="all">Tudo</option>
          {Object.entries(ENTITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </div>
      {list.length === 0 ? <Empty>Nenhuma alteração registrada ainda.</Empty> : (
        <Card className="divide-y divide-line">
          {list.map((h) => (
            <div key={h.id} className="flex items-start gap-3 px-4 py-2.5">
              <span className="text-[11px] text-ink-faint w-32 shrink-0 pt-0.5">{fmtDateTime(h.at)}</span>
              <Badge tone={h.action === 'delete' ? 'crit' : h.action === 'create' ? 'ok' : 'neutral'}>{h.action === 'create' ? 'criado' : h.action === 'delete' ? 'excluído' : 'alterado'}</Badge>
              <p className="flex-1 text-sm min-w-0 break-words">{h.summary}</p>
              {h.action === 'delete' && h.snapshot ? <Button size="sm" variant="ghost" onClick={() => restore(h)}><RotateCcw size={13} /> Restaurar</Button> : null}
            </div>
          ))}
        </Card>
      )}
      <p className="text-[11px] text-ink-faint mt-3">Guarda as últimas 1.500 alterações. O backup JSON (Settings) inclui o histórico completo.</p>
    </div>
  );
}
