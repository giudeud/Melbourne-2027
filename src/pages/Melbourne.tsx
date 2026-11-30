import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { DocumentItem, Transaction } from '../types';
import { useStore } from '../store/Store';
import { PROJECT_IDS, TX_STATUS_LABEL } from '../lib/constants';
import { fmtDate, fmtMoney } from '../lib/utils';
import { Badge, Button, Card, Empty, PageHeader } from '../components/ui';
import Overview from './Overview';
import Kanban from './Kanban';
import Sprints from './Sprints';
import Documents from './Documents';
import ReserveTracker from './Finance';
import AuPair from './AuPair';
import VisaPage from './Visa';
import { TxModal, blankTx } from './FinanceHub';

const TABS = [
  { id: 'overview', label: 'Visão geral' },
  { id: 'kanban', label: 'Tarefas' },
  { id: 'sprints', label: 'Sprints' },
  { id: 'documents', label: 'Documentos' },
  { id: 'visa462', label: 'Visto 462' },
  { id: 'reserve', label: 'Reserva' },
  { id: 'costs', label: 'Custos' },
  { id: 'aupair', label: 'Au Pair / AIFS' },
] as const;

const melbourneDocs = (d: DocumentItem) => !d.projectId || d.projectId === PROJECT_IDS.melbourne;

function Costs() {
  const { data } = useStore();
  const [editing, setEditing] = useState<Transaction | null>(null);
  const list = data.transactions.filter((x) => x.projectId === PROJECT_IDS.melbourne);
  const byCur = (c: Transaction['currency']) => list.filter((x) => x.currency === c && x.amount !== null && x.status !== 'cancelled').reduce((a, x) => a + (x.amount ?? 0), 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-ink-muted flex-1">
          Custos de Melbourne (visto, exame de inglês, traduções, passagem, seguro, AIFS…). Eles são lançamentos do <a href="#/finance" className="underline underline-offset-2">Finance</a> — entram nas previsões e no calendário, sem planilha paralela.
        </p>
        <Button variant="primary" onClick={() => setEditing({ ...blankTx(), projectId: PROJECT_IDS.melbourne, status: 'planned', dueDate: null })}><Plus size={14} /> Custo</Button>
      </div>
      {list.length === 0 ? (
        <Empty>Nenhum custo de Melbourne registrado. Adicione os valores conforme forem confirmados — nada é estimado automaticamente.</Empty>
      ) : (
        <>
          <Card className="divide-y divide-line">
            {list.map((x) => (
              <button key={x.id} onClick={() => setEditing(x)} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-left hover:bg-stone-50">
                <span className="w-16 text-xs text-ink-muted">{fmtDate(x.dueDate ?? x.date, false)}</span>
                <span className="flex-1 truncate">{x.description}</span>
                <Badge>{TX_STATUS_LABEL[x.type][x.status]}</Badge>
                <span className="w-28 text-right tabular-nums">{x.amount === null ? <span className="text-ink-faint text-xs">a definir</span> : fmtMoney(x.amount, x.currency)}</span>
              </button>
            ))}
          </Card>
          <p className="text-xs text-ink-muted">Total: {(['BRL', 'AUD', 'USD'] as const).filter((c) => byCur(c)).map((c) => fmtMoney(byCur(c), c)).join(' + ') || '—'}</p>
        </>
      )}
      {editing && <TxModal tx={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

export default function Melbourne({ tab = 'overview' }: { tab?: string }) {
  const current = TABS.find((t) => t.id === tab)?.id ?? 'overview';
  return (
    <div>
      {current !== 'overview' && <PageHeader title="Melbourne ’27" subtitle="Work & Holiday (subclass 462) / Au Pair — planejamento integrado ao sistema." />}
      <nav className="flex gap-1 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 mb-6 border-b border-line">
        {TABS.map((t) => (
          <a key={t.id} href={`#/melbourne/${t.id}`} className={`whitespace-nowrap px-3 py-2 text-sm border-b-2 -mb-px ${current === t.id ? 'border-ink text-ink font-medium' : 'border-transparent text-ink-muted hover:text-ink'}`}>
            {t.label}
          </a>
        ))}
      </nav>
      {current === 'overview' && <Overview />}
      {current === 'kanban' && <Kanban projectId={PROJECT_IDS.melbourne} embedded />}
      {current === 'sprints' && <Sprints />}
      {current === 'documents' && <Documents filter={melbourneDocs} title="Documentos de Melbourne" />}
      {current === 'visa462' && <VisaPage />}
      {current === 'reserve' && <ReserveTracker />}
      {current === 'costs' && <Costs />}
      {current === 'aupair' && <AuPair />}
    </div>
  );
}
