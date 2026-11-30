/**
 * Natural-language commands in Portuguese (rule-based, runs entirely in the browser).
 * Every interpretation becomes a *proposal* the user confirms before anything changes.
 * When essential information is missing, a short question is returned instead.
 */
import type { AppData, Reminder, Task, Transaction } from '../types';
import { addDaysISO, fmtDate, nowSP, parseDate, toISODate, todayISO } from './utils';

export type Plan =
  | { kind: 'create_task'; task: Partial<Task> & { title: string }; summary: string }
  | { kind: 'complete_task'; taskId: string; summary: string }
  | { kind: 'create_reminder'; reminder: Omit<Reminder, 'id' | 'lastFired'>; summary: string }
  | { kind: 'add_dependency'; taskId: string; depId: string; summary: string }
  | { kind: 'settle_tx'; txId: string; status: 'paid' | 'received'; summary: string };

export interface Pending {
  intent: 'create_task' | 'reminder' | 'complete' | 'dependency' | 'settle';
  missing: 'title' | 'date' | 'who' | 'task' | 'dep' | 'tx';
  data: Record<string, unknown>;
  question: string;
}

export type Option = { label: string; value: string };

export type Result =
  | { kind: 'plan'; plan: Plan }
  | { kind: 'question'; question: string; options?: Option[]; pending: Pending }
  | { kind: 'error'; message: string };

export interface Ctx {
  lastTaskId: string | null;
  pending: Pending | null;
}

// ------------------------------------------------------------------ text helpers
export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[“”"']/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const STOP = new Set('a o as os de da do das dos e em no na nos nas um uma para pra por com que meu minha minhas meus ja ao aos the essa esse esta este isso'.split(' '));
const tokens = (s: string) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w));

function stem(w: string) {
  return w.replace(/(oes|aes|ais|eis|ns|s)$/, '').slice(0, 7);
}

function similarity(query: string, target: string): number {
  const q = tokens(query).map(stem);
  const t = new Set(tokens(target).map(stem));
  if (!q.length) return 0;
  let hit = 0;
  q.forEach((w) => {
    if (t.has(w)) hit += 1;
    else if ([...t].some((x) => x.startsWith(w) || w.startsWith(x))) hit += 0.6;
  });
  let s = hit / q.length;
  if (norm(target).includes(norm(query))) s += 0.5;
  return s;
}

export function matchTasks(query: string, tasks: Task[], openOnly = true): { task: Task; score: number }[] {
  return tasks
    .filter((t) => !openOnly || t.status !== 'done')
    .map((task) => ({ task, score: similarity(query, task.title) }))
    .filter((x) => x.score >= 0.5)
    .sort((a, b) => b.score - a.score);
}

function matchTx(query: string, txs: Transaction[], type: 'income' | 'expense'): { tx: Transaction; score: number }[] {
  return txs
    .filter((t) => t.type === type && (t.status === 'pending' || t.status === 'planned'))
    .map((tx) => ({ tx, score: similarity(query, `${tx.description} ${tx.counterparty}`) }))
    .filter((x) => x.score >= 0.5)
    .sort((a, b) => b.score - a.score);
}

// ------------------------------------------------------------------ dates & times
const WEEKDAYS: [RegExp, number][] = [
  [/\bdomingo\b/, 0],
  [/\bsegunda(-feira)?\b/, 1],
  [/\bterca(-feira)?\b/, 2],
  [/\bquarta(-feira)?\b/, 3],
  [/\bquinta(-feira)?\b/, 4],
  [/\bsexta(-feira)?\b/, 5],
  [/\bsabado\b/, 6],
];
const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Extracts a date from normalized text. Returns the ISO date and the text with the date phrase removed. */
export function extractDate(text: string, today = todayISO()): { date: string | null; rest: string } {
  let t = ` ${text} `;
  const take = (re: RegExp, date: string) => {
    t = t.replace(re, ' ');
    return { date, rest: t.replace(/\s+/g, ' ').trim() };
  };
  let m: RegExpMatchArray | null;
  if ((m = t.match(/\b(para |pra |ate |no |na )?depois de amanha\b/))) return take(new RegExp(m[0]), addDaysISO(today, 2));
  if ((m = t.match(/\b(para |pra |ate )?amanha\b/))) return take(new RegExp(m[0]), addDaysISO(today, 1));
  if ((m = t.match(/\b(para |pra |ate )?hoje\b/))) return take(new RegExp(m[0]), today);
  if ((m = t.match(/\b(na |para a |pra |a )?(semana que vem|proxima semana)\b/))) {
    const d = parseDate(today)!;
    const toMon = ((8 - d.getDay()) % 7) || 7;
    return take(new RegExp(m[0]), addDaysISO(today, toMon));
  }
  if ((m = t.match(/\b(ate o |no |para o |pra )?fim do mes\b/))) {
    const d = parseDate(today)!;
    return take(new RegExp(m[0]), toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0)));
  }
  if ((m = t.match(/\b(dia |no dia |ate |para |pra |em )?(\d{1,2})\/(\d{1,2})(\/(\d{2,4}))?\b/))) {
    const d = parseDate(today)!;
    const day = +m[2];
    const mon = +m[3] - 1;
    let year = m[5] ? (+m[5] < 100 ? 2000 + +m[5] : +m[5]) : d.getFullYear();
    let iso = toISODate(new Date(year, mon, day));
    if (!m[5] && iso < today) iso = toISODate(new Date(++year, mon, day));
    return take(new RegExp(m[0].replace(/[/]/g, '\\/')), iso);
  }
  if ((m = t.match(new RegExp(`\\b(no |o |ate o |para o |pra o |em )?dia (\\d{1,2})( de (${MONTHS.join('|')}))?\\b`)))) {
    const d = parseDate(today)!;
    const day = +m[2];
    let mon = m[4] ? MONTHS.indexOf(m[4]) : d.getMonth();
    let year = d.getFullYear();
    let iso = toISODate(new Date(year, mon, day));
    if (iso < today) {
      if (m[4]) year += 1;
      else mon += 1;
      iso = toISODate(new Date(year, mon, day));
    }
    return take(new RegExp(m[0]), iso);
  }
  for (const [re, wd] of WEEKDAYS) {
    const full = new RegExp(`\\b(na |no |nesta |neste |essa |esta |proxima |proximo |ate |para |pra )*${re.source.replace(/\\b/g, '')}\\b`);
    if ((m = t.match(full))) {
      const d = parseDate(today)!;
      let diff = (wd - d.getDay() + 7) % 7;
      if (diff === 0) diff = 7;
      return take(full, addDaysISO(today, diff));
    }
  }
  return { date: null, rest: text.trim() };
}

export function extractTime(text: string): { time: string | null; rest: string } {
  let m = text.match(/\b(as |a partir das |ate as |antes das )?(\d{1,2})(h|:)(\d{2})?\b/);
  if (m && +m[2] < 24) {
    const time = `${String(+m[2]).padStart(2, '0')}:${m[4] ?? '00'}`;
    return { time, rest: text.replace(m[0], ' ').replace(/\s+/g, ' ').trim() };
  }
  m = text.match(/\b(de manha|pela manha|a tarde|de tarde|a noite|de noite)\b/);
  if (m) {
    const time = m[1].includes('manha') ? '09:00' : m[1].includes('tarde') ? '14:00' : '20:00';
    return { time, rest: text.replace(m[0], ' ').replace(/\s+/g, ' ').trim() };
  }
  return { time: null, rest: text };
}

// ------------------------------------------------------------------ project & priority guess
/** Picks the project whose name, stages and existing tasks best match the text (no hardcoded keywords). */
export function guessProject(text: string, d: AppData): string | null {
  let best: { id: string; score: number } | null = null;
  for (const p of d.projects.filter((x) => x.status !== 'done')) {
    const corpus = [p.name, ...p.stages, ...d.tasks.filter((t) => t.projectId === p.id).map((t) => t.title)].join(' ');
    const words = tokens(text).map(stem);
    const bag = new Set(tokens(corpus).map(stem));
    const hits = words.filter((w) => bag.has(w)).length;
    const score = words.length ? hits / words.length : 0;
    if (hits >= 1 && score >= 0.34 && (!best || score > best.score)) best = { id: p.id, score };
  }
  return best?.id ?? null;
}

function guessPriority(t: string): Task['priority'] {
  if (/\burgente\b|sem falta|prioridade maxima/.test(t)) return 'urgent';
  if (/\bimportante\b|prioridade alta/.test(t)) return 'high';
  return 'medium';
}

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function cleanTitle(original: string, normalizedRest: string): string {
  // Map the normalized remainder back to the user's original casing/accents when possible.
  const words = normalizedRest.split(' ').filter(Boolean);
  const origWords = original.split(/\s+/);
  const out: string[] = [];
  let i = 0;
  for (const w of words) {
    while (i < origWords.length && norm(origWords[i]).replace(/[.,!?;:]+$/, '') !== w) i++;
    out.push(i < origWords.length ? origWords[i].replace(/[.,!?;:]+$/, '') : w);
    i++;
  }
  return cap(out.join(' ').replace(/^(de|que|a|o|para|pra)\s+/i, '').trim());
}

const VAGUE = /\b(alguem|algo|alguma coisa|uma pessoa|fulano)\b/;

// ------------------------------------------------------------------ main parser
export function parseCommand(input: string, d: AppData, ctx: Ctx): Result {
  const original = input.trim();
  if (!original) return { kind: 'error', message: 'Escreva o que você precisa.' };
  if (ctx.pending) return answerPending(original, d, ctx);
  const t = norm(original);
  const today = todayISO();

  // ---- complete / pay / receive
  let m = t.match(/^(eu )?(ja )?(terminei|conclui|finalizei|acabei|fiz|feito|resolvi|entreguei|enviei|mandei|liguei para|liguei pra|liguei|gravei|editei|publiquei)\s*:?\s*(.*)$/);
  if (m) {
    const verb = m[3];
    const what = (['enviei', 'mandei', 'liguei', 'liguei para', 'liguei pra', 'gravei', 'editei', 'publiquei'].includes(verb) ? `${verb.replace(/ (para|pra)$/, '')} ${m[4]}` : m[4]).trim();
    if (!m[4].trim() || /^(isso|essa|esta|ela|a tarefa)$/.test(m[4].trim())) {
      if (ctx.lastTaskId) return completePlan(ctx.lastTaskId, d);
      return ask('complete', 'task', {}, 'Qual tarefa você terminou?');
    }
    return resolveComplete(what, d);
  }
  m = t.match(/^(ja )?(paguei|recebi|caiu|entrou)( o| a)?( pagamento)?( da| do| de)?\s*(.*)$/);
  if (m) {
    const type = m[2] === 'paguei' ? 'expense' : 'income';
    return resolveSettle(m[6], type, d);
  }

  // ---- reminder
  m = t.match(/^(me )?(lembra|lembre|lembrar|lembrete|avisa|avise)( me)?( de| que| pra| para)?\s*(.*)$/);
  if (m) {
    const { date, rest } = extractDate(m[5], today);
    const { time, rest: rest2 } = extractTime(rest);
    const title = cleanTitle(original, rest2.replace(/^(de|que|pra|para)\s+/, ''));
    if (!title) return ask('reminder', 'title', { date, time }, 'Do que devo te lembrar?');
    if (!date) return ask('reminder', 'date', { title, time }, `Quando devo te lembrar de “${title}”?`, dateOptions());
    return { kind: 'plan', plan: reminderPlan(title, date, time, d, original) };
  }

  // ---- dependency
  m = t.match(/^(.*?)\s+(depende|so pode ser feita depois|so depois|precisa esperar|aguarda)\s+(de |da |do |das |dos |que |a |o )?(.*)$/);
  if (m) return resolveDependency(m[1], m[4], d, ctx);

  // ---- new task
  m = t.match(/^(adiciona|adicionar|adicione|cria|criar|crie|anota|anotar|anote|coloca|colocar|coloque|inclui|incluir|nova|novo)\s+(uma |um )?(tarefa|task|item|lembrete)?\s*(.*)$/);
  let body: string | null = m ? m[4] : null;
  if (!m) {
    const m2 = t.match(/^(eu )?(preciso|tenho que|tenho de|devo|vou|quero)\s+(de )?(.*)$/);
    if (m2) body = m2[4];
  }
  if (body === null) body = t; // fallback: treat as a task, but confirm first
  return resolveCreate(original, body, d);
}

function ask(intent: Pending['intent'], missing: Pending['missing'], data: Record<string, unknown>, question: string, options?: Option[]): Result {
  return { kind: 'question', question, options, pending: { intent, missing, data, question } };
}

function dateOptions(): Option[] {
  const today = todayISO();
  return [
    { label: 'Hoje', value: 'hoje' },
    { label: 'Amanhã', value: 'amanha' },
    { label: fmtDate(addDaysISO(today, 7), false), value: addDaysISO(today, 7).split('-').reverse().slice(0, 2).join('/') },
  ];
}

function resolveCreate(original: string, body: string, d: AppData): Result {
  const today = todayISO();
  const { date, rest } = extractDate(body, today);
  const { time, rest: rest2 } = extractTime(rest);
  const pr = guessPriority(rest2);
  const stripped = rest2.replace(/\b(urgente|importante|sem falta)\b/g, '').replace(/^(para|pra|de)\s+/, '').trim();
  const title = cleanTitle(original, stripped);
  if (!title || /^(para|pra)$/.test(title.toLowerCase())) {
    return ask('create_task', 'title', { date, time, priority: pr }, date ? `Qual é a tarefa para ${fmtDate(date, false)}?` : 'Qual é a tarefa?');
  }
  if (VAGUE.test(norm(title))) {
    return ask('create_task', 'who', { date, time, priority: pr, title }, /contato|falar|ligar|mensagem/.test(norm(title)) ? 'Com quem você precisa entrar em contato?' : 'Pode especificar? (quem ou o quê)');
  }
  return { kind: 'plan', plan: createPlan(title, date, time, pr, d) };
}

function createPlan(title: string, date: string | null, time: string | null, priority: Task['priority'], d: AppData): Plan {
  const projectId = guessProject(title, d);
  const proj = d.projects.find((p) => p.id === projectId);
  const dup = matchTasks(title, d.tasks).find((m) => m.score >= 1.2);
  return {
    kind: 'create_task',
    task: { title, scheduledDate: date, dueDate: date, dueTime: time, priority, projectId, status: 'todo' },
    summary: `Criar a tarefa “${title}”${date ? ` para ${fmtDate(date, false)}` : ' sem data'}${time ? ` às ${time}` : ''}${proj ? ` no projeto ${proj.name}` : ''}.${
      dup ? ` ⚠️ Já existe “${dup.task.title}” — confirme só se for uma tarefa diferente.` : ''
    }`,
  };
}

function reminderPlan(title: string, date: string, time: string | null, d: AppData, original: string): Plan {
  const projectId = guessProject(title, d);
  const task = matchTasks(title, d.tasks)[0];
  const tm = time ?? '09:00';
  return {
    kind: 'create_reminder',
    reminder: {
      title: cap(title),
      date,
      time: tm,
      recurrence: /\btodo dia\b|diariamente|todos os dias/.test(norm(original)) ? 'daily' : /toda semana|semanalmente/.test(norm(original)) ? 'weekly' : 'none',
      until: null,
      taskId: task && task.score >= 1 ? task.task.id : null,
      projectId,
      enabled: true,
      notes: '',
    },
    summary: `Lembrar “${cap(title)}” em ${fmtDate(date, false)} às ${tm}${time ? '' : ' (horário padrão — edite se quiser)'}.`,
  };
}

function completePlan(id: string, d: AppData): Result {
  const task = d.tasks.find((x) => x.id === id);
  if (!task) return { kind: 'error', message: 'Não encontrei essa tarefa.' };
  if (task.status === 'done') return { kind: 'error', message: `“${task.title}” já está concluída.` };
  return { kind: 'plan', plan: { kind: 'complete_task', taskId: id, summary: `Marcar “${task.title}” como concluída.` } };
}

function resolveComplete(what: string, d: AppData): Result {
  const found = matchTasks(what, d.tasks);
  if (!found.length) return ask('complete', 'task', { query: what }, `Não encontrei uma tarefa aberta parecida com “${what}”. Qual foi?`);
  const close = found.filter((f) => f.score >= found[0].score - 0.15);
  if (close.length > 1) {
    // prefer the only one that is not waiting on other tasks (e.g. "atualizar a planilha" before "enviar a planilha")
    const open = new Set(d.tasks.filter((t) => t.status !== 'done').map((t) => t.id));
    const ready = close.filter((f) => !f.task.dependsOn.some((id) => open.has(id)));
    if (ready.length === 1) return completePlan(ready[0].task.id, d);
  }
  if (close.length > 1)
    return ask('complete', 'task', { query: what }, 'Qual destas você terminou?', found.slice(0, 5).map((f) => ({ label: f.task.title, value: `id:${f.task.id}` })));
  return completePlan(found[0].task.id, d);
}

function resolveSettle(what: string, type: 'income' | 'expense', d: AppData): Result {
  const found = matchTx(what || '', d.transactions, type);
  const verb = type === 'income' ? 'recebido' : 'pago';
  if (!what.trim() || !found.length) {
    const open = d.transactions.filter((x) => x.type === type && (x.status === 'pending' || x.status === 'planned'));
    if (!open.length) return { kind: 'error', message: `Não há lançamentos ${type === 'income' ? 'a receber' : 'a pagar'} pendentes.` };
    return ask('settle', 'tx', { type }, `Qual lançamento foi ${verb}?`, open.slice(0, 6).map((x) => ({ label: x.description, value: `id:${x.id}` })));
  }
  if (found.length > 1 && found[1].score >= found[0].score - 0.15)
    return ask('settle', 'tx', { type }, `Qual lançamento foi ${verb}?`, found.slice(0, 5).map((f) => ({ label: f.tx.description, value: `id:${f.tx.id}` })));
  const tx = found[0].tx;
  return { kind: 'plan', plan: { kind: 'settle_tx', txId: tx.id, status: type === 'income' ? 'received' : 'paid', summary: `Registrar “${tx.description}” como ${verb} hoje (${fmtDate(todayISO(), false)}).` } };
}

function resolveRef(text: string, d: AppData, ctx: Ctx): { id: string | null; options?: Option[] } {
  const n = norm(text).replace(/^d(?=(aquel|ess|est))/, ''); // daquela → aquela, dessa → essa
  if (/^(essa|esta|esse|este|ela)( tarefa)?$/.test(n)) return { id: ctx.lastTaskId };
  if (/^(aquela|aquele)( outra| outro| tarefa)?$/.test(n) || /^(a )?outra( tarefa)?$/.test(n)) return { id: null };
  const found = matchTasks(text, d.tasks, false);
  if (found.length === 1 || (found.length > 1 && found[1].score < found[0].score - 0.15)) return { id: found[0].task.id };
  return { id: null, options: found.slice(0, 5).map((f) => ({ label: f.task.title, value: `id:${f.task.id}` })) };
}

function resolveDependency(left: string, right: string, d: AppData, ctx: Ctx): Result {
  const a = resolveRef(left, d, ctx);
  const b = resolveRef(right, d, ctx);
  if (!a.id) return ask('dependency', 'task', { right, depId: b.id }, 'Qual tarefa depende da outra?', a.options?.length ? a.options : recentOptions(d));
  if (!b.id) return ask('dependency', 'dep', { taskId: a.id }, `“${d.tasks.find((t) => t.id === a.id)?.title}” depende de qual tarefa?`, b.options?.length ? b.options : recentOptions(d, a.id));
  return depPlan(a.id, b.id, d);
}

function depPlan(taskId: string, depId: string, d: AppData): Result {
  if (taskId === depId) return { kind: 'error', message: 'Uma tarefa não pode depender dela mesma.' };
  const t = d.tasks.find((x) => x.id === taskId)!;
  const dep = d.tasks.find((x) => x.id === depId)!;
  if (t.dependsOn.includes(depId)) return { kind: 'error', message: 'Essa dependência já existe.' };
  return { kind: 'plan', plan: { kind: 'add_dependency', taskId, depId, summary: `“${t.title}” só poderá ser feita depois de “${dep.title}”.` } };
}

function recentOptions(d: AppData, exclude?: string): Option[] {
  return [...d.tasks]
    .filter((t) => t.status !== 'done' && t.id !== exclude)
    .sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1))
    .slice(0, 5)
    .map((t) => ({ label: t.title, value: `id:${t.id}` }));
}

function answerPending(answer: string, d: AppData, ctx: Ctx): Result {
  const p = ctx.pending!;
  const a = norm(answer);
  const pickedId = answer.startsWith('id:') ? answer.slice(3) : null;
  const today = todayISO();
  const data = p.data as Record<string, string | null>;
  switch (p.intent) {
    case 'create_task': {
      if (p.missing === 'title') return withDate(resolveCreate(answer, a, d), data.date, data.time);
      if (p.missing === 'who') {
        const title = String(data.title).replace(/(algu[eé]m|alguma coisa|uma pessoa|\balgo\b)/i, answer.trim());
        return { kind: 'plan', plan: createPlan(cap(title), data.date ?? null, data.time ?? null, (data.priority as Task['priority']) ?? 'medium', d) };
      }
      break;
    }
    case 'reminder': {
      if (p.missing === 'title') {
        if (!data.date) return ask('reminder', 'date', { title: cap(answer), time: data.time }, `Quando devo te lembrar de “${cap(answer)}”?`, dateOptions());
        return { kind: 'plan', plan: reminderPlan(answer, data.date, data.time ?? null, d, answer) };
      }
      const { date, rest } = extractDate(a, today);
      const { time } = extractTime(rest);
      if (!date) return ask('reminder', 'date', data, 'Não entendi a data. Ex.: “amanhã”, “dia 9”, “09/12”, “sexta às 10h”.', dateOptions());
      return { kind: 'plan', plan: reminderPlan(String(data.title), date, time ?? data.time ?? null, d, String(data.title)) };
    }
    case 'complete': {
      if (pickedId) return completePlan(pickedId, d);
      return resolveComplete(answer, d);
    }
    case 'settle': {
      if (pickedId) {
        const tx = d.transactions.find((x) => x.id === pickedId);
        if (!tx) break;
        const verb = tx.type === 'income' ? 'recebido' : 'pago';
        return { kind: 'plan', plan: { kind: 'settle_tx', txId: tx.id, status: tx.type === 'income' ? 'received' : 'paid', summary: `Registrar “${tx.description}” como ${verb} hoje.` } };
      }
      return resolveSettle(answer, (data.type as 'income' | 'expense') ?? 'expense', d);
    }
    case 'dependency': {
      const ref = pickedId ?? resolveRef(answer, d, { ...ctx, pending: null }).id;
      if (!ref) return ask('dependency', p.missing, p.data, 'Não encontrei. Escreva parte do nome da tarefa.');
      if (p.missing === 'task') {
        const depId = data.depId ?? resolveRef(String(data.right ?? ''), d, { ...ctx, pending: null }).id;
        if (!depId) return ask('dependency', 'dep', { taskId: ref }, 'Depende de qual tarefa?', recentOptions(d, ref));
        return depPlan(ref, depId, d);
      }
      return depPlan(String(data.taskId), ref, d);
    }
  }
  return { kind: 'error', message: 'Não consegui entender. Tente de outro jeito.' };
}

function withDate(r: Result, date: string | null | undefined, time: string | null | undefined): Result {
  if (r.kind === 'plan' && r.plan.kind === 'create_task' && !r.plan.task.scheduledDate && date) {
    r.plan.task.scheduledDate = date;
    r.plan.task.dueDate = date;
    if (time) r.plan.task.dueTime = time;
    r.plan.summary = `Criar a tarefa “${r.plan.task.title}” para ${fmtDate(date, false)}${time ? ` às ${time}` : ''}.`;
  }
  return r;
}

export const EXAMPLES = [
  'Adiciona uma tarefa para amanhã: comprar fita adesiva',
  'Terminei a planilha',
  'Me lembra de conferir o pagamento dia 9',
  'Preciso entrar em contato com alguém',
  'Essa tarefa depende daquela outra',
  'Recebi o pagamento do cliente',
];

export const nowLabel = () => nowSP().time;
