/**
 * Spreadsheet import (.xlsx / .csv). The original file is stored untouched; values are read
 * (formula results included) and mapped into Finance. Re-importing never duplicates rows.
 */
import type { Transaction } from '../types';
import { toISODate, uid } from './utils';

export type Cell = string | number | null;
export interface Sheet {
  name: string;
  rows: Cell[][];
  formulas: number;
}

export async function readSpreadsheet(file: File): Promise<Sheet[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.tsv') || name.endsWith('.txt')) {
    return [{ name: file.name, rows: parseCSV(await file.text()), formulas: 0 }];
  }
  if (name.endsWith('.xlsx') || name.endsWith('.xlsm')) {
    const mod = await import('exceljs/dist/exceljs.min.js');
    const ExcelJS = (mod as unknown as { default: typeof import('exceljs') }).default ?? (mod as unknown as typeof import('exceljs'));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const out: Sheet[] = [];
    wb.eachSheet((ws) => {
      let formulas = 0;
      const rows: Cell[][] = [];
      ws.eachRow({ includeEmpty: false }, (row) => {
        const r: Cell[] = [];
        for (let c = 1; c <= ws.columnCount; c++) {
          const v = row.getCell(c).value as unknown;
          r.push(cellValue(v, () => formulas++));
        }
        rows.push(r);
      });
      out.push({ name: ws.name, rows, formulas });
    });
    return out;
  }
  throw new Error('Formato não suportado. Use .xlsx ou .csv (no Google Sheets: Arquivo → Fazer download → .xlsx).');
}

function cellValue(v: unknown, onFormula: () => void): Cell {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return toISODate(new Date(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if ('formula' in o || 'sharedFormula' in o) {
      onFormula();
      return cellValue(o.result, () => {});
    }
    if ('richText' in o && Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((x) => x.text).join('');
    if ('text' in o) return String(o.text);
    if ('error' in o) return null;
  }
  return String(v);
}

export function parseCSV(text: string): Cell[][] {
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const delim = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : first.includes('\t') ? '\t' : ',';
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.some((c) => String(c).trim() !== '')) rows.push(row);
      row = [];
    } else cur += ch;
  }
  row.push(cur);
  if (row.some((c) => String(c).trim() !== '')) rows.push(row);
  return rows.map((r) => r.map((c) => (c === '' ? null : c)));
}

export function parseAmount(v: Cell): number | null {
  if (v === null) return null;
  if (typeof v === 'number') return v;
  let s = String(v).replace(/[R$\sAUSD€]/g, '').replace(/[()]/g, (m) => (m === '(' ? '-' : ''));
  if (!s) return null;
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseDateCell(v: Cell): string | null {
  if (v === null) return null;
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) {
      const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
      return toISODate(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    }
    return null;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return toISODate(new Date(y, +m[2] - 1, +m[1]));
  }
  return null;
}

export interface Mapping {
  headerRow: number; // index of header row (-1 = none)
  date: number;
  description: number;
  amount: number;
  type: number; // -1 = by sign
  status: number; // -1 = fixed
  category: number;
  fixedStatus: 'paid' | 'pending' | 'planned';
  scope: 'PF' | 'PJ' | null;
  currency: 'BRL' | 'AUD' | 'USD';
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

export function txHash(date: string | null, description: string, amount: number | null) {
  return `${date ?? ''}|${norm(description)}|${amount === null ? '' : Math.abs(amount).toFixed(2)}`;
}

export function guessMapping(rows: Cell[][]): Mapping {
  const headerRow = rows.findIndex((r) => r.filter((c) => typeof c === 'string' && c.trim()).length >= 2);
  const header = (rows[headerRow] ?? []).map((c) => norm(String(c ?? '')));
  const find = (re: RegExp) => header.findIndex((h) => re.test(h));
  return {
    headerRow,
    date: find(/data|date|dia|vencimento/),
    description: find(/descri|historico|item|nome|lancamento|despesa|receita/),
    amount: find(/valor|amount|total|montante|preco/),
    type: find(/tipo|entrada.?saida|natureza/),
    status: find(/status|situacao|pago/),
    category: find(/categoria|category|grupo/),
    fixedStatus: 'paid',
    scope: null,
    currency: 'BRL',
  };
}

export function mapRows(rows: Cell[][], m: Mapping, importId: string, existing: Transaction[]): { tx: Transaction[]; duplicates: number; skipped: number } {
  const seen = new Set(existing.map((x) => x.source?.hash ?? txHash(x.date ?? x.dueDate, x.description, x.amount)));
  const out: Transaction[] = [];
  let duplicates = 0;
  let skipped = 0;
  rows.forEach((r, i) => {
    if (i <= m.headerRow) return;
    const desc = m.description >= 0 ? String(r[m.description] ?? '').trim() : '';
    const raw = m.amount >= 0 ? parseAmount(r[m.amount]) : null;
    if (!desc && raw === null) return;
    if (!desc || raw === null) { skipped++; return; }
    if (/^(sub)?total|^saldo|^soma\b/i.test(norm(desc))) { skipped++; return; } // summary rows are formulas, not entries
    const date = m.date >= 0 ? parseDateCell(r[m.date]) : null;
    let type: Transaction['type'] = raw < 0 ? 'expense' : 'income';
    if (m.type >= 0) {
      const t = norm(String(r[m.type] ?? ''));
      if (/despesa|saida|debito|gasto|pagar/.test(t)) type = 'expense';
      else if (/receita|entrada|credito|receber/.test(t)) type = 'income';
    }
    let status: Transaction['status'] = m.fixedStatus === 'paid' ? (type === 'income' ? 'received' : 'paid') : m.fixedStatus;
    if (m.status >= 0) {
      const s = norm(String(r[m.status] ?? ''));
      if (/pago|recebid|ok|sim|quitad|true/.test(s)) status = type === 'income' ? 'received' : 'paid';
      else if (s) status = 'pending';
    }
    const amount = Math.abs(raw);
    const hash = txHash(date, desc, amount);
    if (seen.has(hash)) { duplicates++; return; }
    seen.add(hash);
    out.push({
      id: uid(),
      description: desc,
      type,
      status,
      amount,
      currency: m.currency,
      dueDate: date,
      date: status === 'paid' || status === 'received' ? date : null,
      scope: m.scope,
      category: m.category >= 0 ? String(r[m.category] ?? '').trim() : '',
      counterparty: '',
      projectId: null,
      taskId: null,
      notes: '',
      source: { importId, row: i + 1, hash },
    });
  });
  return { tx: out, duplicates, skipped };
}
