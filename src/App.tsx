import { useEffect, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import {
  BookOpen,
  CalendarDays,
  Check,
  CloudOff,
  FileText,
  FolderKanban,
  History as HistoryIcon,
  Home,
  ListChecks,
  Loader2,
  LogOut,
  Menu,
  Plane,
  Settings as SettingsIcon,
  User,
  Bell,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useStore } from './store/Store';
import Dashboard from './pages/Dashboard';
import MyTasks from './pages/MyTasks';
import Projects from './pages/Projects';
import FinanceHub from './pages/FinanceHub';
import Melbourne from './pages/Melbourne';
import Personal from './pages/Personal';
import Immigration from './pages/Immigration';
import CalendarPage from './pages/Calendar';
import Reminders from './pages/Reminders';
import Notes from './pages/Notes';
import History from './pages/History';
import SettingsPage from './pages/Settings';
import { CommandBar } from './components/CommandBar';
import { ReminderRunner } from './components/ReminderRunner';
import { fmtDateTime, todayISO } from './lib/utils';

type Route = { id: string; sub?: string };
type NavItem = { id: string; label: string; icon: LucideIcon; render: (sub?: string) => ReactNode };

const NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Home, render: () => <Dashboard /> },
  { id: 'tasks', label: 'My Tasks', icon: ListChecks, render: () => <MyTasks /> },
  { id: 'projects', label: 'Projects', icon: FolderKanban, render: (sub) => <Projects id={sub} /> },
  { id: 'finance', label: 'Finance', icon: Wallet, render: () => <FinanceHub /> },
  { id: 'melbourne', label: 'Melbourne', icon: Plane, render: (sub) => <Melbourne tab={sub} /> },
  { id: 'personal', label: 'Personal', icon: User, render: () => <Personal /> },
  { id: 'immigration', label: 'Immigration & Documents', icon: FileText, render: (sub) => <Immigration tab={sub} /> },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays, render: () => <CalendarPage /> },
  { id: 'reminders', label: 'Reminders', icon: Bell, render: () => <Reminders /> },
  { id: 'notes', label: 'Notes & Logs', icon: BookOpen, render: () => <Notes /> },
  { id: 'history', label: 'History', icon: HistoryIcon, render: () => <History /> },
  { id: 'settings', label: 'Settings', icon: SettingsIcon, render: () => <SettingsPage /> },
];

/** Links from the MELBOURNE ’27 version keep working. */
const LEGACY: Record<string, string> = {
  overview: 'melbourne/overview',
  kanban: 'melbourne/kanban',
  sprints: 'melbourne/sprints',
  documents: 'immigration/documents',
  visa: 'immigration/visa462',
  aupair: 'melbourne/aupair',
};

const readRoute = (): Route => {
  let h = window.location.hash.replace(/^#\/?/, '');
  if (LEGACY[h]) h = LEGACY[h];
  const [id, sub] = h.split('/');
  return NAV.some((n) => n.id === id) ? { id, sub } : { id: 'dashboard' };
};

function SaveIndicator() {
  const { saveState, saveError, lastSaved } = useStore();
  if (saveState === 'saving')
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
        <Loader2 size={12} className="animate-spin" /> Salvando…
      </span>
    );
  if (saveState === 'error')
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] text-crit" title={saveError ?? ''}>
        <CloudOff size={12} /> Erro ao salvar
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-faint" title={lastSaved ? `Último salvamento: ${fmtDateTime(lastSaved)}` : ''}>
      <Check size={12} className="text-ok" /> Salvo automaticamente
    </span>
  );
}

export default function App({ onSignOut }: { onSignOut: () => void }) {
  const { user, data } = useStore();
  const [route, setRoute] = useState<Route>(readRoute);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const on = () => {
      setRoute(readRoute());
      setOpen(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const item = NAV.find((n) => n.id === route.id)!;
  const overdue = data.tasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < todayISO()).length;

  const sidebar = (
    <nav className="flex flex-col h-full">
      <div className="px-5 pt-6 pb-5">
        <a href="#/dashboard" className="block">
          <p className="font-bold tracking-tight text-[16px]">Command Center</p>
          <p className="text-[11px] text-ink-muted mt-0.5">Personal &amp; professional</p>
        </a>
      </div>
      <ul className="px-3 space-y-0.5 flex-1 overflow-y-auto">
        {NAV.map((n) => (
          <li key={n.id}>
            <a
              href={`#/${n.id}`}
              className={clsx(
                'flex items-center gap-2.5 h-8 px-2.5 rounded-md text-[13.5px] transition-colors',
                route.id === n.id ? 'bg-stone-200/70 text-ink font-medium' : 'text-ink-soft hover:bg-stone-100',
              )}
            >
              <n.icon size={15} className={route.id === n.id ? 'text-ink' : 'text-ink-muted'} />
              <span className="flex-1 truncate">{n.label}</span>
              {n.id === 'tasks' && overdue > 0 && <span className="text-[10px] font-semibold text-crit">{overdue}</span>}
            </a>
          </li>
        ))}
      </ul>
      <div className="px-4 py-4 border-t border-line space-y-2">
        <SaveIndicator />
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[13px] font-medium truncate">{data.settings.userName || user.name || 'Minha conta'}</p>
            <p className="text-[11px] text-ink-faint truncate">{user.email}</p>
          </div>
          <button onClick={onSignOut} className="p-1.5 rounded-md text-ink-muted hover:bg-stone-100" title="Sair" aria-label="Sair">
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-paper text-ink">
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-60 border-r border-line bg-[#F6F5F2]">{sidebar}</aside>

      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-14 border-b border-line bg-paper/90 backdrop-blur">
        <button onClick={() => setOpen(true)} className="p-2 -ml-2" aria-label="Abrir menu">
          <Menu size={20} />
        </button>
        <span className="font-bold tracking-tight">Command Center</span>
        <span className="w-8" />
      </header>
      {open && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85%] bg-[#F6F5F2] shadow-lift">
            <button onClick={() => setOpen(false)} className="absolute right-3 top-5 p-1.5" aria-label="Fechar menu">
              <X size={18} />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      <main className="lg:pl-60">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-5 lg:py-8">
          <div className="mb-6">
            <CommandBar />
          </div>
          <div key={`${route.id}/${route.sub ?? ''}`}>{item.render(route.sub)}</div>
        </div>
      </main>
      <ReminderRunner />
    </div>
  );
}
