import { useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { Check, FileSpreadsheet, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ImportRecord, Transaction } from '../types';
import { useStore } from '../store/Store';
import { PROJECT_IDS, TX_STATUS_LABEL } from '../lib/constants';
import { db } from '../lib/backend';
import { guessMapping, mapRows, readSpreadsheet, type Mapping, type Sheet } from '../lib/importer';
import { MONTHS_LONG, addDaysISO, fmtDate, fmtDateTime, fmtMoney, todayISO, uid } from '../lib/utils';
import { Badge, Button, Card, Empty, Field, IconButton, Input, Modal, PageHeader, SectionTitle, Segmented, Select, Textarea } from '../components/ui';

type Tab = 'overview' | 'entries' | 'forecast' | 'import';
const isOpenTx = (x: Transaction) => x.status === 'pending' || x.status === 'planned';
const isSettled = (x: Transaction) => x.status === 'paid' || x.status === 'received';

export const blankTx = (): Transaction => ({
  id: uid(), description: '', type: 'expense', status: 'pending', amount: null, currency: 'BRL', dueDate: todayISO(), date: null, scope: 'PF',
  category: '', counterparty: '', projectId: null, taskId: null, notes: '', source: null,
});

export function TxModal({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const { data, update } = useStore();
  const [x, setX] = useState(tx);
  const [amount, setAmount] = useState(tx.amount === null ? '' : String(tx.amount).replace('.', ','));
  const isNew = !data.transactions.some((y) => y.id === x.id);
  const set = <K extends keyof Transaction>(k: K, v: Transaction[K]) => setX({ ...x, [k]: v });
  const save = () => {
    if (!x.description.trim()) return;
    const n = amount.trim() ? Number(amount.replace(/\./g, '').replace(',', '.')) : null;
    if (n !== null && !Number.isFinite(n)) return alert('Valor inválido.');
    const old = data.transactions.find((y) => y.id === x.id);
    if (isSettled(x) && (!old || !isSettled(old)) && !confirm(`Confirma que “${x.description}” foi efetivamente ${x.type === 'income' ? 'recebido' : 'pago'}?`)) return;
    const next = { ...x, amount: n === null ? null : Math.abs(n), date: isSettled(x) ? x.date ?? todayISO() : x.date };
    update((d) => ({ ...d, transactions: isNew ? [...d.transactions, next] : d.transactions.map((y) => (y.id === x.id ? next : y)) }));
    onClose();
  };
  const statuses: Transaction['status'][] = x.type === 'income' ? ['planned', 'pending', 'received', 'cancelled'] : ['planned', 'pending', 'paid', 'cancelled'];
  return (
    <Modal open wide onClose={onClose} title={isNew ? 'Novo lançamento' : 'Editar lançamento'} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!x.description.trim()} onClick={save}>Salvar</Button></>}>
      <div className="grid sm:grid-cols-3 gap-3">
        <Field label="Descrição" className="sm:col-span-3"><Input autoFocus value={x.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <Field label="Tipo">
          <Select value={x.type} onChange={(e) => { const type = e.target.value as Transaction['type']; setX({ ...x, type, status: isSettled(x) ? (type === 'income' ? 'received' : 'paid') : x.status }); }}>
            <option value="expense">Despesa</option>
            <option value="income">Receita</option>
          </Select>
        </Field>
        <Field label="Status">
          <Select value={x.status} onChange={(e) => set('status', e.target.value as Transaction['status'])}>
            {statuses.map((s) => <option key={s} value={s}>{TX_STATUS_LABEL[x.type][s]}</option>)}
          </Select>
        </Field>
        <Field label="Conta">
          <Select value={x.scope ?? ''} onChange={(e) => set('scope', (e.target.value || null) as Transaction['scope'])}>
            <option value="">A definir</option>
            <option value="PF">Pessoal (PF)</option>
            <option value="PJ">Empresa (PJ)</option>
          </Select>
        </Field>
        <Field label="Valor" hint="Deixe vazio se ainda não souber."><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="a definir" /></Field>
        <Field label="Moeda">
          <Select value={x.currency} onChange={(e) => set('currency', e.target.value as Transaction['currency'])}>
            <option>BRL</option><option>AUD</option><option>USD</option>
          </Select>
        </Field>
        <Field label="Vencimento / previsão"><Input type="date" value={x.dueDate ?? ''} onChange={(e) => set('dueDate', e.target.value || null)} /></Field>
        <Field label={x.type === 'income' ? 'Recebido em' : 'Pago em'}><Input type="date" value={x.date ?? ''} onChange={(e) => set('date', e.target.value || null)} /></Field>
        <Field label="Categoria"><Input value={x.category} onChange={(e) => set('category', e.target.value)} /></Field>
        <Field label="Quem paga / recebe"><Input value={x.counterparty} onChange={(e) => set('counterparty', e.target.value)} /></Field>
        <Field label="Projeto">
          <Select value={x.projectId ?? ''} onChange={(e) => set('projectId', e.target.value || null)}>
            <option value="">Sem projeto</option>
            {data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Tarefa vinculada" className="sm:col-span-2">
          <Select value={x.taskId ?? ''} onChange={(e) => set('taskId', e.target.value || null)}>
            <option value="">Nenhuma</option>
            {data.tasks.filter((t) => t.status !== 'done' || t.id === x.taskId).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </Select>
        </Field>
        <Field label="Observações" className="sm:col-span-3"><Textarea value={x.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        {x.source && <p className="text-[11px] text-ink-faint sm:col-span-3">Importado da planilha (linha {x.source.row}).</p>}
      </div>
    </Modal>
  );
}

function sumBy(list: Transaction[], cur: Transaction['currency'] = 'BRL') {
  return list.filter((x) => x.currency === cur && x.amount !== null).reduce((a, x) => a + (x.amount ?? 0), 0);
}

function Overview() {
  const { data } = useStore();
  const today = todayISO();
  const month = today.slice(0, 7);
  const tx = data.transactions.filter((x) => x.status !== 'cancelled');
  const inc = tx.filter((x) => x.type === 'income');
  const exp = tx.filter((x) => x.type === 'expense');
  const receivedMonth = inc.filter((x) => isSettled(x) && (x.date ?? '').startsWith(month));
  const paidMonth = exp.filter((x) => isSettled(x) && (x.date ?? '').startsWith(month));
  const toReceive = inc.filter(isOpenTx);
  const toPay = exp.filter(isOpenTx);
  const overdue = tx.filter((x) => isOpenTx(x) && x.dueDate && x.dueDate < today);
  const soon = tx.filter((x) => isOpenTx(x) && x.dueDate && x.dueDate >= today && x.dueDate <= addDaysISO(today, 10));
  const undef = tx.filter((x) => isOpenTx(x) && x.amount === null);
  const other = tx.filter((x) => x.currency !== 'BRL' && isOpenTx(x));
  const byProject = data.projects
    .filter((p) => p.status === 'active' && p.id !== PROJECT_IDS.melbourne)
    .map((p) => ({ p, list: exp.filter((x) => x.projectId === p.id) }))
    .filter((x) => x.list.length > 0);
  const reserve = data.finance.deposits.reduce((a, x) => a + x.amountAud, 0);

  const Stat = ({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) => (
    <Card className="p-4">
      <p className="text-xs text-ink-muted">{label}</p>
      <p className={clsx('text-xl font-semibold tabular-nums mt-1', tone)}>{value}</p>
      {sub && <p className="text-[11px] text-ink-faint mt-0.5">{sub}</p>}
    </Card>
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label={`Recebido em ${MONTHS_LONG[+month.slice(5) - 1].toLowerCase()}`} value={fmtMoney(sumBy(receivedMonth), 'BRL')} sub={`${receivedMonth.length} lançamentos`} />
        <Stat label={`Pago em ${MONTHS_LONG[+month.slice(5) - 1].toLowerCase()}`} value={fmtMoney(sumBy(paidMonth), 'BRL')} sub={`${paidMonth.length} lançamentos`} />
        <Stat label="A receber" value={fmtMoney(sumBy(toReceive), 'BRL')} sub={`${toReceive.length} pendentes`} tone="text-ok" />
        <Stat label="A pagar" value={fmtMoney(sumBy(toPay), 'BRL')} sub={`${toPay.length} pendentes`} tone="text-crit" />
      </div>
      {(undef.length > 0 || other.length > 0) && (
        <p className="text-xs text-warn">
          {undef.length > 0 && `${undef.length} lançamento(s) com valor a definir não entram nos totais. `}
          {other.length > 0 && `${other.length} lançamento(s) em outra moeda (AUD/USD) são mostrados à parte.`}
        </p>
      )}
      <div className="grid lg:grid-cols-2 gap-6">
        <div>
          <SectionTitle>Alertas financeiros</SectionTitle>
          <Card className="divide-y divide-line">
            {[...overdue, ...soon].length === 0 && <p className="p-4 text-sm text-ink-faint">Nada vencendo nos próximos 10 dias.</p>}
            {[...overdue, ...soon].map((x) => (
              <div key={x.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className={clsx('w-16 shrink-0 text-xs', x.dueDate! < today ? 'text-crit font-medium' : 'text-ink-muted')}>{fmtDate(x.dueDate, false)}</span>
                <span className="flex-1 truncate">{x.type === 'income' ? '↓ Receber: ' : '↑ Pagar: '}{x.description}</span>
                <span className="tabular-nums">{x.amount === null ? <span className="text-ink-faint text-xs">a definir</span> : fmtMoney(x.amount, x.currency)}</span>
              </div>
            ))}
          </Card>
        </div>
        <div className="space-y-6">
          <div>
            <SectionTitle>Custos por projeto</SectionTitle>
            <Card className="divide-y divide-line">
              {byProject.length === 0 && <p className="p-4 text-sm text-ink-faint">Nenhuma despesa vinculada a projetos.</p>}
              {byProject.map(({ p, list }) => (
                <a key={p.id} href={`#/projects/${p.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-stone-50">
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ background: p.color }} />
                  <span className="flex-1 truncate">{p.name}{p.hardDeadline && p.deadline ? ` · até ${fmtDate(p.deadline, false)}` : ''}</span>
                  <span className="text-[11px] text-ink-faint">{list.filter((x) => x.amount === null).length ? `${list.filter((x) => x.amount === null).length} sem valor` : ''}</span>
                  <span className="tabular-nums">{fmtMoney(sumBy(list), 'BRL')}</span>
                </a>
              ))}
            </Card>
          </div>
          <div>
            <SectionTitle action={<a href="#/melbourne/reserve" className="text-xs text-ink-muted hover:text-ink">Melbourne</a>}>Reserva Melbourne</SectionTitle>
            <Card className="p-4">
              <p className="text-xl font-semibold tabular-nums">{fmtMoney(reserve, 'AUD')}</p>
              <p className="text-[11px] text-ink-faint">meta {fmtMoney(data.finance.goalAud, 'AUD')} · os depósitos ficam no módulo Melbourne (fonte única)</p>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

function Entries() {
  const { data, update } = useStore();
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [type, setType] = useState('all');
  const [status, setStatus] = useState('open');
  const [scope, setScope] = useState('all');
  const [project, setProject] = useState('all');
  const [q, setQ] = useState('');
  const list = data.transactions
    .filter((x) => (type === 'all' || x.type === type) && (scope === 'all' || (scope === 'none' ? !x.scope : x.scope === scope)) && (project === 'all' || x.projectId === project))
    .filter((x) => (status === 'all' ? true : status === 'open' ? isOpenTx(x) : status === 'settled' ? isSettled(x) : x.status === status))
    .filter((x) => !q || (x.description + ' ' + x.category + ' ' + x.counterparty).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => ((a.date ?? a.dueDate ?? '9999') < (b.date ?? b.dueDate ?? '9999') ? (status === 'settled' ? 1 : -1) : status === 'settled' ? -1 : 1));
  const settle = (x: Transaction) => {
    const verb = x.type === 'income' ? 'recebido' : 'pago';
    if (!confirm(`Confirma que “${x.description}” foi ${verb}${x.amount !== null ? ` (${fmtMoney(x.amount, x.currency)})` : ''}? Só confirme depois de verificar no banco.`)) return;
    update((d) => ({ ...d, transactions: d.transactions.map((y) => (y.id === x.id ? { ...y, status: x.type === 'income' ? 'received' : 'paid', date: y.date ?? todayISO() } : y)) }));
  };
  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-4 items-center">
        <Input className="w-full sm:w-52" placeholder="Pesquisar…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="w-auto" value={type} onChange={(e) => setType(e.target.value)} aria-label="Tipo"><option value="all">Receitas e despesas</option><option value="income">Receitas</option><option value="expense">Despesas</option></Select>
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="open">Pendentes e previstos</option><option value="pending">A pagar / a receber</option><option value="planned">Previstos</option><option value="settled">Pagos / recebidos</option><option value="all">Todos</option></Select>
        <Select className="w-auto" value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Conta"><option value="all">PF e PJ</option><option value="PF">PF</option><option value="PJ">PJ</option><option value="none">Conta a definir</option></Select>
        <Select className="w-auto" value={project} onChange={(e) => setProject(e.target.value)} aria-label="Projeto"><option value="all">Todos os projetos</option>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        <Button variant="primary" className="ml-auto" onClick={() => setEditing(blankTx())}><Plus size={14} /> Lançamento</Button>
      </div>
      {list.length === 0 ? (
        <Empty>Nenhum lançamento com esses filtros.</Empty>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm min-w-[760px]">
            <thead>
              <tr className="text-left text-xs text-ink-muted border-b border-line">
                {['Data', 'Descrição', 'Conta', 'Projeto', 'Status', 'Valor', ''].map((h) => <th key={h} className="font-medium px-3 py-2.5">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.map((x) => (
                <tr key={x.id} className="hover:bg-stone-50/60">
                  <td className="px-3 py-2.5 whitespace-nowrap text-ink-muted">{fmtDate(x.date ?? x.dueDate, false)}</td>
                  <td className="px-3 py-2.5">
                    <button className="text-left hover:underline" onClick={() => setEditing(x)}>{x.type === 'income' ? '↓ ' : '↑ '}{x.description}</button>
                    {(x.category || x.notes) && <p className="text-[11px] text-ink-faint truncate max-w-[260px]">{[x.category, x.notes].filter(Boolean).join(' · ')}</p>}
                  </td>
                  <td className="px-3 py-2.5 text-xs">{x.scope ?? <span className="text-ink-faint">a definir</span>}</td>
                  <td className="px-3 py-2.5 text-xs text-ink-muted">{data.projects.find((p) => p.id === x.projectId)?.name ?? '—'}</td>
                  <td className="px-3 py-2.5"><Badge tone={isSettled(x) ? 'ok' : x.dueDate && x.dueDate < todayISO() && isOpenTx(x) ? 'crit' : x.status === 'pending' ? 'warn' : 'neutral'}>{TX_STATUS_LABEL[x.type][x.status]}</Badge></td>
                  <td className={clsx('px-3 py-2.5 tabular-nums whitespace-nowrap text-right', x.type === 'income' ? 'text-ok' : '')}>{x.amount === null ? <span className="text-ink-faint text-xs">a definir</span> : fmtMoney(x.amount, x.currency)}</td>
                  <td className="px-2 py-2.5 whitespace-nowrap text-right">
                    {isOpenTx(x) && <IconButton label={x.type === 'income' ? 'Marcar como recebido' : 'Marcar como pago'} onClick={() => settle(x)}><Check size={14} /></IconButton>}
                    <IconButton label="Editar" onClick={() => setEditing(x)}><Pencil size={14} /></IconButton>
                    <IconButton label="Excluir" className="hover:text-crit" onClick={() => confirm(`Excluir “${x.description}”? (fica no histórico)`) && update((d) => ({ ...d, transactions: d.transactions.filter((y) => y.id !== x.id) }))}><Trash2 size={14} /></IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {editing && <TxModal tx={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Forecast() {
  const { data } = useStore();
  const today = todayISO();
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(+today.slice(0, 4), +today.slice(5, 7) - 1 + i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const rows = months.map((m) => {
    const inMonth = data.transactions.filter((x) => x.currency === 'BRL' && x.status !== 'cancelled' && (x.date ?? x.dueDate ?? '').startsWith(m));
    const income = inMonth.filter((x) => x.type === 'income').reduce((a, x) => a + (x.amount ?? 0), 0);
    const expense = inMonth.filter((x) => x.type === 'expense').reduce((a, x) => a + (x.amount ?? 0), 0);
    return { m, label: `${MONTHS_LONG[+m.slice(5) - 1].slice(0, 3)}/${m.slice(2, 4)}`, Receitas: income, Despesas: expense, saldo: income - expense, undef: inMonth.filter((x) => x.amount === null).length };
  });
  const noDate = data.transactions.filter((x) => isOpenTx(x) && !x.dueDate && !x.date);
  return (
    <div className="space-y-6">
      <Card className="p-4">
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#EEEDEA" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#71717A' }} tickLine={false} axisLine={{ stroke: '#E7E5E4' }} />
              <YAxis tick={{ fontSize: 11, fill: '#71717A' }} tickLine={false} axisLine={false} width={64} tickFormatter={(v) => `R$${Math.round(Number(v))}`} />
              <Tooltip formatter={(v) => fmtMoney(Number(v), 'BRL')} contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #E7E5E4' }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Receitas" fill="#3F7D58" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Despesas" fill="#B42318" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm min-w-[520px]">
          <thead><tr className="text-left text-xs text-ink-muted border-b border-line">{['Mês', 'Receitas', 'Despesas', 'Saldo do mês', 'Sem valor'].map((h) => <th key={h} className="font-medium px-4 py-2.5">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.m}>
                <td className="px-4 py-2.5">{r.label}</td>
                <td className="px-4 py-2.5 tabular-nums text-ok">{fmtMoney(r.Receitas, 'BRL')}</td>
                <td className="px-4 py-2.5 tabular-nums text-crit">{fmtMoney(r.Despesas, 'BRL')}</td>
                <td className={clsx('px-4 py-2.5 tabular-nums font-medium', r.saldo < 0 && 'text-crit')}>{fmtMoney(r.saldo, 'BRL')}</td>
                <td className="px-4 py-2.5 text-xs text-ink-muted">{r.undef || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="text-xs text-ink-muted">
        Previsão baseada em todos os lançamentos (previstos, pendentes e efetivados) em BRL. {noDate.length > 0 && `${noDate.length} lançamento(s) pendente(s) sem data não aparecem aqui. `}
        Lançamentos sem valor ainda não entram nos totais.
      </p>
    </div>
  );
}

function ImportTab() {
  const { data, update, user } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [map, setMap] = useState<Mapping | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sheet = sheets[sheetIdx];

  const onFile = async (f?: File) => {
    if (!f) return;
    setErr(null); setMsg(null); setBusy(true);
    try {
      const s = await readSpreadsheet(f);
      setFile(f); setSheets(s); setSheetIdx(0); setMap(guessMapping(s[0]?.rows ?? []));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const header = sheet && map ? (sheet.rows[map.headerRow] ?? []) : [];
  const ncols = sheet ? Math.max(0, ...sheet.rows.map((r) => r.length)) : 0;
  const colName = (i: number) => (header[i] ? String(header[i]) : `Coluna ${String.fromCharCode(65 + (i % 26))}`);
  const preview = useMemo(() => (sheet && map ? mapRows(sheet.rows, map, 'preview', data.transactions) : null), [sheet, map, data.transactions]);

  const doImport = async () => {
    if (!file || !sheet || !map || !preview) return;
    setBusy(true); setErr(null);
    try {
      let fileUrl = '';
      try {
        fileUrl = await db.uploadFile(user.id, file);
      } catch (e) {
        if (!confirm(`Não foi possível guardar uma cópia do arquivo original (${e instanceof Error ? e.message : e}). Importar os dados mesmo assim? O arquivo original continua no seu computador.`)) { setBusy(false); return; }
      }
      const importId = uid();
      const { tx, duplicates, skipped } = mapRows(sheet.rows, map, importId, data.transactions);
      const rec: ImportRecord = {
        id: importId, at: new Date().toISOString(), fileName: file.name, fileUrl, sheet: sheet.name, rows: sheet.rows.length - map.headerRow - 1,
        imported: tx.length, duplicates, formulas: sheets.reduce((a, s) => a + s.formulas, 0), notes: skipped ? `${skipped} linha(s) sem descrição ou valor foram ignoradas.` : '',
      };
      update((d) => ({ ...d, transactions: [...d.transactions, ...tx], imports: [rec, ...d.imports] }));
      setMsg(`${tx.length} lançamentos importados · ${duplicates} duplicados ignorados${skipped ? ` · ${skipped} linhas incompletas ignoradas` : ''}.`);
      setFile(null); setSheets([]); setMap(null);
    } finally {
      setBusy(false);
    }
  };

  const ColSel = ({ k, label, optional }: { k: keyof Mapping; label: string; optional?: boolean }) => (
    <Field label={label}>
      <Select value={String(map![k])} onChange={(e) => setMap({ ...map!, [k]: Number(e.target.value) })}>
        <option value="-1">{optional ? '— não usar —' : '— escolha —'}</option>
        {Array.from({ length: ncols }, (_, i) => <option key={i} value={i}>{colName(i)}</option>)}
      </Select>
    </Field>
  );

  return (
    <div className="space-y-6">
      <Card className="p-5 space-y-3">
        <p className="text-sm">Importe sua planilha financeira (.xlsx ou .csv). O <strong>arquivo original é guardado sem alterações</strong>; o sistema lê os valores (inclusive os resultados das fórmulas) e cria lançamentos no Finance. Reimportar a mesma planilha não duplica lançamentos.</p>
        <p className="text-xs text-ink-muted">Google Sheets: Arquivo → Fazer download → Microsoft Excel (.xlsx).</p>
        <input ref={fileRef} type="file" accept=".xlsx,.xlsm,.csv,.tsv,.txt" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        <Button variant="primary" onClick={() => fileRef.current?.click()} disabled={busy}><Upload size={14} /> {busy ? 'Lendo…' : 'Escolher planilha'}</Button>
        {err && <p className="text-sm text-crit">{err}</p>}
        {msg && <p className="text-sm text-ok">{msg}</p>}
      </Card>

      {sheet && map && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <FileSpreadsheet size={16} className="text-ink-muted" />
            <p className="text-sm font-medium">{file?.name}</p>
            {sheets.length > 1 && (
              <Select className="w-auto" value={sheetIdx} onChange={(e) => { const i = Number(e.target.value); setSheetIdx(i); setMap(guessMapping(sheets[i].rows)); }} aria-label="Aba">
                {sheets.map((s, i) => <option key={s.name} value={i}>{s.name} ({s.rows.length} linhas)</option>)}
              </Select>
            )}
            <span className="text-xs text-ink-faint">{sheets.reduce((a, s) => a + s.formulas, 0)} fórmulas encontradas (preservadas no original)</span>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Linha do cabeçalho">
              <Select value={map.headerRow} onChange={(e) => setMap({ ...map, headerRow: Number(e.target.value) })}>
                <option value={-1}>Sem cabeçalho</option>
                {sheet.rows.slice(0, 15).map((r, i) => <option key={i} value={i}>Linha {i + 1}: {r.filter((c) => c !== null).slice(0, 3).join(' · ').slice(0, 40)}</option>)}
              </Select>
            </Field>
            <ColSel k="date" label="Data" optional />
            <ColSel k="description" label="Descrição" />
            <ColSel k="amount" label="Valor" />
            <ColSel k="type" label="Tipo (receita/despesa)" optional />
            <ColSel k="status" label="Status (pago?)" optional />
            <ColSel k="category" label="Categoria" optional />
            <Field label="Status quando não houver coluna">
              <Select value={map.fixedStatus} onChange={(e) => setMap({ ...map, fixedStatus: e.target.value as Mapping['fixedStatus'] })}>
                <option value="paid">Pago / recebido</option><option value="pending">Pendente</option><option value="planned">Previsto</option>
              </Select>
            </Field>
            <Field label="Conta">
              <Select value={map.scope ?? ''} onChange={(e) => setMap({ ...map, scope: (e.target.value || null) as Mapping['scope'] })}>
                <option value="">A definir</option><option value="PF">PF</option><option value="PJ">PJ</option>
              </Select>
            </Field>
          </div>
          {map.type < 0 && <p className="text-xs text-ink-muted">Sem coluna de tipo: valores negativos viram despesas e positivos viram receitas.</p>}
          {preview && (
            <>
              <p className="text-sm">Prévia: <strong>{preview.tx.length}</strong> lançamentos novos · {preview.duplicates} já existentes · {preview.skipped} linhas incompletas.</p>
              <div className="overflow-x-auto border border-line rounded-lg">
                <table className="w-full text-xs min-w-[560px]">
                  <tbody className="divide-y divide-line">
                    {preview.tx.slice(0, 8).map((x) => (
                      <tr key={x.id}><td className="px-3 py-1.5">{fmtDate(x.dueDate)}</td><td className="px-3 py-1.5">{x.description}</td><td className="px-3 py-1.5">{x.type === 'income' ? 'Receita' : 'Despesa'}</td><td className="px-3 py-1.5">{TX_STATUS_LABEL[x.type][x.status]}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmtMoney(x.amount ?? 0, x.currency)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex gap-2">
                <Button variant="primary" onClick={doImport} disabled={busy || !preview.tx.length || map.description < 0 || map.amount < 0}>Importar {preview.tx.length} lançamentos</Button>
                <Button onClick={() => { setFile(null); setSheets([]); setMap(null); }}>Cancelar</Button>
              </div>
            </>
          )}
        </Card>
      )}

      <div>
        <SectionTitle>Importações anteriores</SectionTitle>
        {data.imports.length === 0 ? (
          <Empty>Nenhuma planilha importada ainda.</Empty>
        ) : (
          <Card className="divide-y divide-line">
            {data.imports.map((r) => (
              <div key={r.id} className="px-4 py-3 text-sm flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-medium">{r.fileName}</span>
                <span className="text-xs text-ink-muted">aba {r.sheet} · {fmtDateTime(r.at)}</span>
                <span className="text-xs text-ink-muted">{r.imported} importados · {r.duplicates} duplicados · {r.formulas} fórmulas</span>
                {r.fileUrl && <a href={r.fileUrl} download={r.fileName} className="text-xs underline underline-offset-2 ml-auto">Baixar original</a>}
              </div>
            ))}
          </Card>
        )}
      </div>
    </div>
  );
}

export default function FinanceHub() {
  const [tab, setTab] = useState<Tab>('overview');
  return (
    <div>
      <PageHeader title="Finance" subtitle="Receitas, despesas, a receber, a pagar e previsões — PF e PJ — em uma única fonte." />
      <div className="mb-5 overflow-x-auto">
        <Segmented value={tab} onChange={setTab} options={[{ id: 'overview', label: 'Visão geral' }, { id: 'entries', label: 'Lançamentos' }, { id: 'forecast', label: 'Previsão' }, { id: 'import', label: 'Importar planilha' }]} />
      </div>
      {tab === 'overview' && <Overview />}
      {tab === 'entries' && <Entries />}
      {tab === 'forecast' && <Forecast />}
      {tab === 'import' && <ImportTab />}
    </div>
  );
}

