import { ExternalLink, AlertTriangle } from 'lucide-react';
import clsx from 'clsx';
import type { UsVisa } from '../types';
import { useStore } from '../store/Store';
import { PROJECT_IDS } from '../lib/constants';
import { setTaskStatus } from '../lib/tasks';
import { blockers, taskMap } from '../lib/engine';
import { fmtDate, pct, todayISO } from '../lib/utils';
import { Badge, Button, Card, Field, Input, PageHeader, Progress, SectionTitle, Select, Textarea } from '../components/ui';
import { DueLabel } from '../components/TaskBits';
import Documents from './Documents';
import VisaPage from './Visa';

const TABS = [
  { id: 'documents', label: 'Documentos' },
  { id: 'usvisa', label: 'Visto americano B1/B2' },
  { id: 'visa462', label: 'Visto 462 (Austrália)' },
] as const;

const LINKS = [
  { name: 'Formulário DS-160 (CEAC)', url: 'https://ceac.state.gov/GenNIV/' },
  { name: 'Vistos americanos — informações oficiais', url: 'https://travel.state.gov/content/travel/en/us-visas.html' },
  { name: 'Renovação e dispensa de entrevista', url: 'https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/waivers.html' },
  { name: 'Agendamento e pagamento (AIS)', url: 'https://ais.usvisa-info.com/pt-br/niv' },
];

function UsVisaTracker() {
  const { data, update } = useStore();
  const v = data.usVisa;
  const set = (p: Partial<UsVisa>) => update((d) => ({ ...d, usVisa: { ...d.usVisa, ...p } }));
  const tasks = data.tasks.filter((t) => t.projectId === PROJECT_IDS.vistoEua);
  const done = tasks.filter((t) => t.status === 'done').length;
  const map = taskMap(data);
  const fee = data.transactions.find((x) => x.projectId === PROJECT_IDS.vistoEua && x.type === 'expense' && /taxa/i.test(x.description));

  const setFee = (feeStatus: UsVisa['feeStatus']) => {
    if (feeStatus === 'paid_confirmed' && !confirm('Confirma que o pagamento da taxa consular foi CONFIRMADO (comprovante/recibo em mãos)?')) return;
    update((d) => ({
      ...d,
      usVisa: { ...d.usVisa, feeStatus },
      transactions: d.transactions.map((x) =>
        x.id === fee?.id ? { ...x, status: feeStatus === 'paid_confirmed' ? 'paid' : feeStatus === 'awaiting_confirmation' ? 'pending' : x.status === 'paid' ? 'pending' : x.status, date: feeStatus === 'paid_confirmed' ? x.date ?? todayISO() : x.date } : x,
      ),
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex gap-3 rounded-xl border border-warn/30 bg-warn-soft p-4 text-sm">
        <AlertTriangle size={18} className="text-warn shrink-0 mt-0.5" />
        <p className="text-ink-soft">A dispensa de entrevista não é garantia: a decisão final é do consulado. Datas de entrevista e pagamento são registradas somente quando confirmadas pelo portal oficial.</p>
      </div>
      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="p-5 lg:col-span-2 space-y-4">
          <SectionTitle>Situação</SectionTitle>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Visto"><Input value={v.visaType} onChange={(e) => set({ visaType: e.target.value })} /></Field>
            <Field label="Vencimento do visto anterior"><Input value={v.previousExpiry} onChange={(e) => set({ previousExpiry: e.target.value })} /></Field>
            <Field label="Status do processo" className="sm:col-span-2"><Input value={v.status} onChange={(e) => set({ status: e.target.value })} /></Field>
            <Field label="Nº da aplicação DS-160 (AA…)"><Input value={v.ds160Id} onChange={(e) => set({ ds160Id: e.target.value })} /></Field>
            <Field label="Situação do DS-160"><Input value={v.ds160Status} onChange={(e) => set({ ds160Status: e.target.value })} /></Field>
            <Field label="Taxa consular">
              <Select value={v.feeStatus} onChange={(e) => setFee(e.target.value as UsVisa['feeStatus'])}>
                <option value="not_paid">Não paga</option>
                <option value="awaiting_confirmation">Paga — aguardando confirmação</option>
                <option value="paid_confirmed">Pagamento confirmado</option>
              </Select>
            </Field>
            <Field label="Entrevista">
              <Select value={v.interview} onChange={(e) => set({ interview: e.target.value as UsVisa['interview'] })}>
                <option value="unknown">Ainda não informado</option>
                <option value="waived">Dispensada pelo consulado</option>
                <option value="required">Solicitada pelo consulado</option>
              </Select>
            </Field>
            {v.interview === 'required' && <Field label="Data da entrevista (confirmada)"><Input type="date" value={v.interviewDate ?? ''} onChange={(e) => set({ interviewDate: e.target.value || null })} /></Field>}
            <Field label="Link do comprovante da taxa"><Input value={v.feeReceiptUrl} onChange={(e) => set({ feeReceiptUrl: e.target.value })} placeholder="https://…" /></Field>
            <Field label="Link da confirmação do DS-160"><Input value={v.confirmationUrl} onChange={(e) => set({ confirmationUrl: e.target.value })} placeholder="https://…" /></Field>
            <Field label="Última verificação"><Input type="date" value={v.lastChecked ?? ''} onChange={(e) => set({ lastChecked: e.target.value || null })} /></Field>
            <Field label="Observações" className="sm:col-span-2"><Textarea value={v.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
          </div>
          <Button onClick={() => set({ lastChecked: todayISO() })}>Registrar verificação hoje</Button>
        </Card>
        <div className="space-y-6">
          <Card className="p-5">
            <SectionTitle>Links oficiais</SectionTitle>
            <ul className="space-y-2">
              {LINKS.map((l) => (
                <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer" className="text-sm underline underline-offset-2 inline-flex items-center gap-1">{l.name} <ExternalLink size={11} /></a></li>
              ))}
            </ul>
            <p className="text-[11px] text-ink-faint mt-3">Se o portal for redirecionado ou substituído, use o canal indicado pela Embaixada dos EUA no Brasil.</p>
          </Card>
          <Card className="p-5">
            <SectionTitle>Taxa no Finance</SectionTitle>
            <p className="text-sm">{fee ? fee.description : '—'}</p>
            <p className="text-xs text-ink-muted mt-1">
              {fee?.amount ? `${fee.currency} ${fee.amount}` : 'Valor a confirmar no portal'} · {fee ? (fee.status === 'paid' ? 'Pago' : fee.status === 'pending' ? 'Aguardando confirmação' : 'Previsto') : ''}
            </p>
          </Card>
        </div>
      </div>
      <div>
        <SectionTitle action={<a href={`#/projects/${PROJECT_IDS.vistoEua}`} className="text-xs text-ink-muted hover:text-ink">Projeto</a>}>Etapas · dezembro de 2026</SectionTitle>
        <Card className="p-4">
          <div className="flex items-center gap-3 mb-3"><Progress value={pct(done, tasks.length)} /><span className="text-xs text-ink-muted tabular-nums">{done}/{tasks.length}</span></div>
          <ul className="divide-y divide-line">
            {tasks.map((t) => {
              const b = blockers(t, map);
              return (
                <li key={t.id} className="flex items-center gap-3 py-2">
                  <input type="checkbox" aria-label={`Concluir ${t.title}`} className="accent-[#3F7D58] h-4 w-4" checked={t.status === 'done'} disabled={b.length > 0 && t.status !== 'done'} onChange={() => update((d) => setTaskStatus(d, t.id, t.status === 'done' ? 'todo' : 'done'))} />
                  <span className={clsx('flex-1 text-sm', t.status === 'done' && 'line-through text-ink-faint', b.length && 'text-ink-muted')}>{t.title}</span>
                  {t.scheduledDate && <span className="text-[11px] text-ink-muted">{fmtDate(t.scheduledDate, false)}</span>}
                  <DueLabel t={t} />
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
      <Badge>Não compete com a mudança: as etapas começam em 07/12.</Badge>
    </div>
  );
}

export default function Immigration({ tab = 'documents' }: { tab?: string }) {
  const current = TABS.find((t) => t.id === tab)?.id ?? 'documents';
  return (
    <div>
      <PageHeader title="Immigration & Documents" subtitle="Documentos, vistos, formulários, taxas e processos — Austrália e Estados Unidos." />
      <nav className="flex gap-1 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 mb-6 border-b border-line">
        {TABS.map((t) => (
          <a key={t.id} href={`#/immigration/${t.id}`} className={`whitespace-nowrap px-3 py-2 text-sm border-b-2 -mb-px ${current === t.id ? 'border-ink text-ink font-medium' : 'border-transparent text-ink-muted hover:text-ink'}`}>
            {t.label}
          </a>
        ))}
      </nav>
      {current === 'documents' && <Documents title="Todos os documentos" />}
      {current === 'usvisa' && <UsVisaTracker />}
      {current === 'visa462' && <VisaPage />}
    </div>
  );
}
