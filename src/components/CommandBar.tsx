import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Check, CornerDownLeft, HelpCircle, Sparkles, X } from 'lucide-react';
import { useStore } from '../store/Store';
import { EXAMPLES, parseCommand, type Ctx, type Result } from '../lib/nlp';
import { applyPlan } from '../lib/actions';
import { uid } from '../lib/utils';

/**
 * Natural-language input. Nothing changes until the user confirms the interpreted action.
 */
export function CommandBar() {
  const { data, update } = useStore();
  const [text, setText] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [ctx, setCtx] = useState<Ctx>({ lastTaskId: null, pending: null });
  const [done, setDone] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const run = (value: string) => {
    if (!value.trim()) return;
    setDone(null);
    const r = parseCommand(value, data, ctx);
    setResult(r);
    setCtx((c) => ({ ...c, pending: r.kind === 'question' ? r.pending : null }));
    setText('');
  };

  const confirm = () => {
    if (result?.kind !== 'plan') return;
    const plan = result.plan;
    if (plan.kind === 'create_task' && !plan.task.id) plan.task.id = uid();
    const touched =
      plan.kind === 'create_task' ? plan.task.id! : plan.kind === 'complete_task' || plan.kind === 'add_dependency' ? plan.taskId : plan.kind === 'create_reminder' ? plan.reminder.taskId : null;
    update((d) => applyPlan(d, plan).data);
    setCtx({ lastTaskId: touched ?? ctx.lastTaskId, pending: null });
    setDone(result.plan.summary.replace(/\.$/, '') + ' — feito.');
    setResult(null);
  };

  const cancel = () => {
    setResult(null);
    setCtx((c) => ({ ...c, pending: null }));
  };

  const asking = result?.kind === 'question';

  return (
    <div className="relative">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(text);
        }}
        className={clsx('flex items-center gap-2 rounded-xl border bg-white px-3 h-11 shadow-card transition-colors', asking ? 'border-warn' : 'border-line focus-within:border-ink-faint')}
      >
        <Sparkles size={16} className="text-ink-faint shrink-0" />
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={asking ? 'Responda aqui…' : 'Diga o que precisa… ex.: “Terminei a planilha” ou “Me lembra dia 9”'}
          className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none placeholder:text-ink-faint"
          aria-label="Comando em linguagem natural"
        />
        <span className="hidden md:inline text-[11px] text-ink-faint border border-line rounded px-1.5">⌘K</span>
        <button type="button" onClick={() => setHelp(!help)} className="text-ink-faint hover:text-ink" aria-label="Exemplos">
          <HelpCircle size={16} />
        </button>
        <button type="submit" className="text-ink-muted hover:text-ink" aria-label="Enviar">
          <CornerDownLeft size={16} />
        </button>
      </form>

      {help && !result && (
        <div className="mt-2 rounded-xl border border-line bg-white p-3 shadow-card">
          <p className="text-xs text-ink-muted mb-2">Exemplos (toque para testar — nada muda sem confirmação):</p>
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLES.map((e) => (
              <button key={e} onClick={() => { setHelp(false); run(e); }} className="text-xs rounded-full border border-line px-2.5 py-1 hover:bg-stone-50">
                {e}
              </button>
            ))}
          </div>
        </div>
      )}

      {result && (
        <div className="mt-2 rounded-xl border border-line bg-white p-3 shadow-card">
          {result.kind === 'plan' && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <p className="text-sm flex-1">{result.plan.summary}</p>
              <div className="flex gap-2">
                <button onClick={cancel} className="h-8 px-3 rounded-lg border border-line text-sm hover:bg-stone-50">Cancelar</button>
                <button onClick={confirm} className="h-8 px-3 rounded-lg bg-ink text-white text-sm inline-flex items-center gap-1.5 hover:bg-ink-soft">
                  <Check size={14} /> Confirmar
                </button>
              </div>
            </div>
          )}
          {result.kind === 'question' && (
            <div>
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium">{result.question}</p>
                <button onClick={cancel} className="text-ink-faint hover:text-ink" aria-label="Cancelar"><X size={15} /></button>
              </div>
              {result.options && result.options.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {result.options.map((o) => (
                    <button key={o.value} onClick={() => run(o.value)} className="text-xs rounded-lg border border-line px-2.5 py-1.5 hover:bg-stone-50 text-left max-w-full truncate">
                      {o.label}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-ink-faint mt-2">Ou responda no campo acima.</p>
            </div>
          )}
          {result.kind === 'error' && (
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm text-ink-muted">{result.message}</p>
              <button onClick={cancel} className="text-ink-faint hover:text-ink" aria-label="Fechar"><X size={15} /></button>
            </div>
          )}
        </div>
      )}
      {done && !result && (
        <p className="mt-2 text-xs text-ok inline-flex items-center gap-1.5">
          <Check size={13} /> {done}
          <button onClick={() => setDone(null)} className="text-ink-faint ml-1" aria-label="Fechar"><X size={12} /></button>
        </p>
      )}
    </div>
  );
}
