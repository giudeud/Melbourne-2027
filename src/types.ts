export type CategoryId =
  | 'documentacao'
  | 'traducoes'
  | 'ingles'
  | 'financeiro'
  | 'imigracao'
  | 'aupair'
  | 'viagem'
  | 'geral';

export type Priority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'backlog' | 'todo' | 'in_progress' | 'done';

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface Attachment {
  id: string;
  name: string;
  url: string;
  kind: 'link' | 'file';
  size?: number;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  category: CategoryId;
  priority: Priority;
  status: TaskStatus;
  sprintId: string | null;
  createdAt: string; // ISO date
  dueDate: string | null; // YYYY-MM-DD
  notes: string;
  checklist: ChecklistItem[];
  attachments: Attachment[];
  order: number;
  completedAt: string | null;
  // --- Command Center (v2) ---
  projectId: string | null;
  scheduledDate: string | null; // day planned to work on it (YYYY-MM-DD)
  dueTime: string | null; // HH:mm (America/Sao_Paulo)
  hardDeadline: boolean; // deadline absoluto: never moved automatically
  estimateMin: number | null;
  dependsOn: string[]; // task ids that must be done first
  financialImpact: boolean;
  stage: string | null;
}

export type SprintStatus = 'planned' | 'active' | 'completed';

export interface Sprint {
  id: string;
  name: string;
  goal: string;
  objectives: string[];
  startDate: string | null;
  endDate: string | null;
  periodLabel: string;
  owner: string;
  status: SprintStatus;
  retrospective: string;
}

export type DocStatus =
  | 'not_requested'
  | 'requested'
  | 'received'
  | 'awaiting_translation'
  | 'translated'
  | 'approved';

export type YesNoTbc = 'yes' | 'no' | 'tbc';

export interface TranslationSteps {
  quote: boolean;
  sent: boolean;
  received: boolean;
  reviewed: boolean;
  stored: boolean;
}

export interface DocumentItem {
  id: string;
  name: string;
  category: CategoryId;
  type: string;
  status: DocStatus;
  requestedAt: string | null;
  receivedAt: string | null;
  needsTranslation: YesNoTbc;
  originalLanguage: string;
  translationLanguage: string;
  fileUrl: string;
  notes: string;
  translationSteps: TranslationSteps;
  projectId?: string | null;
}

export interface Deposit {
  id: string;
  date: string;
  amount: number;
  currency: 'AUD' | 'BRL';
  rateBrlPerAud: number; // rate used at the moment of the deposit
  amountAud: number;
  note: string;
}

export interface Finance {
  goalAud: number;
  monthlyGoalAud: number;
  exitTicketBrl: number;
  arrivalBudgetAud: number;
  rate: { brlPerAud: number | null; updatedAt: string | null; source: 'api' | 'manual' | null; refDate?: string | null };
  deposits: Deposit[];
}

export interface VisaHistoryEntry {
  id: string;
  date: string;
  status: string;
  note: string;
}

export interface Visa {
  country: string;
  visa: string;
  subclass: string;
  annualQuota: string;
  quotaStatus: string;
  destination: string;
  travelForecast: string;
  openDate: string | null;
  closeDate: string | null;
  placesAvailable: string;
  sourceUrl: string;
  lastChecked: string | null;
  notes: string;
  history: VisaHistoryEntry[];
}

export type FamilyStatus = 'researching' | 'contacted' | 'interview' | 'offer' | 'confirmed' | 'declined';

export interface HostFamily {
  id: string;
  name: string;
  location: string;
  kids: string;
  status: FamilyStatus;
  interviewDate: string | null;
  contact: string;
  notes: string;
}

export interface AuPairInfo {
  program: string;
  stage: string;
  contactName: string;
  contactEmail: string;
  website: string;
  fees: string;
  requirements: string;
  selectionProcess: string;
  childcareReferences: string;
  notes: string;
  families: HostFamily[];
}

export type EventType = 'exam' | 'interview' | 'immigration' | 'document' | 'travel' | 'other';

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  type: EventType;
  notes: string;
}

export type NoteCategory =
  | 'aifs'
  | 'info'
  | 'orcamento'
  | 'contato'
  | 'entrevista'
  | 'decisao'
  | 'pendencia'
  | 'link';

export interface Note {
  id: string;
  date: string;
  category: NoteCategory;
  title: string;
  body: string;
  links: string;
  pinned: boolean;
}

export interface Settings {
  userName: string;
  moveDate: string; // YYYY-MM-DD target (Melbourne)
  moveLabel: string;
  bannerUrl: string;
  dailyCapacityMin: number;
  notifyEnabled: boolean;
  lastDailySummary: string | null;
  lastWeeklySummary: string | null;
}

export type Area = 'pessoal' | 'profissional' | 'financeiro' | 'saude' | 'criativo' | 'imigracao' | 'comunidade';
export type ProjectStatus = 'planned' | 'active' | 'paused' | 'done';

export interface Project {
  id: string;
  name: string;
  area: Area;
  description: string;
  status: ProjectStatus;
  deadline: string | null;
  hardDeadline: boolean;
  owner: string;
  stages: string[];
  color: string;
  createdAt: string;
}

export type TxType = 'income' | 'expense';
/** income: planned → pending (a receber) → received. expense: planned → pending (a pagar) → paid. */
export type TxStatus = 'planned' | 'pending' | 'paid' | 'received' | 'cancelled';

export interface Transaction {
  id: string;
  description: string;
  type: TxType;
  status: TxStatus;
  amount: number | null; // null = valor ainda não definido
  currency: 'BRL' | 'AUD' | 'USD';
  dueDate: string | null; // vencimento / previsão
  date: string | null; // data efetiva (pago/recebido)
  scope: 'PF' | 'PJ' | null;
  category: string;
  counterparty: string;
  projectId: string | null;
  taskId: string | null;
  notes: string;
  source: { importId: string; row: number; hash: string } | null;
}

export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly';

export interface Reminder {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD (first occurrence)
  time: string; // HH:mm America/Sao_Paulo
  recurrence: Recurrence;
  until: string | null;
  taskId: string | null;
  projectId: string | null;
  enabled: boolean;
  lastFired: string | null; // 'YYYY-MM-DDTHH:mm' of the last occurrence notified
  notes: string;
}

export interface Contact {
  id: string;
  name: string;
  relation: string;
  notes: string;
}

export interface HistoryEntry {
  id: string;
  at: string; // ISO
  entity: string;
  entityId: string;
  action: 'create' | 'update' | 'delete';
  summary: string;
  snapshot: unknown | null; // previous state, so deleted items can be restored
}

export interface ImportRecord {
  id: string;
  at: string;
  fileName: string;
  fileUrl: string; // original file preserved untouched
  sheet: string;
  rows: number;
  imported: number;
  duplicates: number;
  formulas: number;
  notes: string;
}

export interface UsVisa {
  visaType: string;
  previousExpiry: string;
  status: string;
  ds160Id: string;
  ds160Status: string;
  feeStatus: 'not_paid' | 'awaiting_confirmation' | 'paid_confirmed';
  feeReceiptUrl: string;
  confirmationUrl: string;
  interview: 'unknown' | 'waived' | 'required';
  interviewDate: string | null;
  lastChecked: string | null;
  notes: string;
}

export interface AppData {
  version: number;
  tasks: Task[];
  sprints: Sprint[];
  documents: DocumentItem[];
  finance: Finance;
  visa: Visa;
  aupair: AuPairInfo;
  events: CalendarEvent[];
  notes: Note[];
  settings: Settings;
  updatedAt: string;
  // --- Command Center (v2) ---
  projects: Project[];
  transactions: Transaction[];
  reminders: Reminder[];
  contacts: Contact[];
  history: HistoryEntry[];
  imports: ImportRecord[];
  usVisa: UsVisa;
}
