import type { AppData, Reminder } from '../types';
import { addDaysISO, nowSP, parseDate, toISODate } from './utils';

/** Next occurrence of a reminder at or after `fromDate` (YYYY-MM-DD), or null if the series ended. */
export function nextOccurrence(r: Reminder, fromDate: string): string | null {
  if (r.recurrence === 'none') return r.date >= fromDate ? r.date : null;
  let d = r.date;
  for (let i = 0; i < 800 && d < fromDate; i++) d = step(r, d);
  if (r.until && d > r.until) return null;
  return d;
}

function step(r: Reminder, iso: string): string {
  if (r.recurrence === 'daily') return addDaysISO(iso, 1);
  if (r.recurrence === 'weekly') return addDaysISO(iso, 7);
  const x = parseDate(iso)!;
  const base = parseDate(r.date)!;
  const y = new Date(x.getFullYear(), x.getMonth() + 1, 1);
  const last = new Date(y.getFullYear(), y.getMonth() + 1, 0).getDate();
  return toISODate(new Date(y.getFullYear(), y.getMonth(), Math.min(base.getDate(), last)));
}

/** All occurrences between two dates (inclusive). */
export function occurrencesBetween(r: Reminder, from: string, to: string): string[] {
  const out: string[] = [];
  let d = nextOccurrence(r, from);
  while (d && d <= to && out.length < 400) {
    out.push(d);
    if (r.recurrence === 'none') break;
    d = step(r, d);
    if (r.until && d > r.until) break;
  }
  return out;
}

/** Occurrences that are due now and were not notified yet. Only the latest missed one per reminder is returned. */
export function dueReminders(d: AppData): { reminder: Reminder; stamp: string }[] {
  const now = nowSP();
  const out: { reminder: Reminder; stamp: string }[] = [];
  for (const r of d.reminders) {
    if (!r.enabled) continue;
    const from = r.lastFired ? r.lastFired.slice(0, 10) : r.date;
    const occ = occurrencesBetween(r, from, now.date)
      .map((day) => `${day}T${r.time}`)
      .filter((st) => st <= now.stamp && (!r.lastFired || st > r.lastFired));
    if (occ.length) out.push({ reminder: r, stamp: occ[occ.length - 1] });
  }
  return out;
}

// ---------------------------------------------------------------- browser notifications
export function notificationsSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestNotifications(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.requestPermission();
}

export async function notify(title: string, body: string, tag?: string) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return false;
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) await reg.showNotification(title, { body, tag, icon: 'icon.svg' });
    else new Notification(title, { body, tag });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- iCalendar export (real alarms on phone/computer)
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const compact = (iso: string) => iso.replace(/-/g, '');
const hm = (t: string) => t.replace(':', '') + '00';

const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  'TZID:America/Sao_Paulo',
  'BEGIN:STANDARD',
  'DTSTART:19700101T000000',
  'TZOFFSETFROM:-0300',
  'TZOFFSETTO:-0300',
  'TZNAME:-03',
  'END:STANDARD',
  'END:VTIMEZONE',
];

/**
 * Builds an .ics file with reminders (timed, with alarm at the exact time) and task deadlines
 * (all-day events with an alarm the day before at 09:00). Importing/subscribing it in Apple/Google Calendar
 * gives native notifications even with the site closed.
 */
export function buildICS(d: AppData, opts: { reminders?: boolean; deadlines?: boolean } = { reminders: true, deadlines: true }): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Personal Command Center//PT-BR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Command Center', ...VTIMEZONE];
  if (opts.reminders)
    for (const r of d.reminders.filter((x) => x.enabled)) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:${r.id}@command-center`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=America/Sao_Paulo:${compact(r.date)}T${hm(r.time)}`,
        'DURATION:PT15M',
        `SUMMARY:${esc('🔔 ' + r.title)}`,
      );
      if (r.notes) lines.push(`DESCRIPTION:${esc(r.notes)}`);
      if (r.recurrence !== 'none') {
        const freq = { daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY' }[r.recurrence];
        lines.push(`RRULE:FREQ=${freq}${r.until ? `;UNTIL=${compact(r.until)}T235959Z` : ''}`);
      }
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(r.title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
    }
  if (opts.deadlines)
    for (const t of d.tasks.filter((x) => x.status !== 'done' && x.dueDate)) {
      const next = addDaysISO(t.dueDate!, 1);
      lines.push(
        'BEGIN:VEVENT',
        `UID:task-${t.id}@command-center`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${compact(t.dueDate!)}`,
        `DTEND;VALUE=DATE:${compact(next)}`,
        `SUMMARY:${esc((t.hardDeadline ? '⛔ DEADLINE: ' : 'Prazo: ') + t.title + (t.dueTime ? ` (até ${t.dueTime})` : ''))}`,
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${esc('Prazo: ' + t.title)}`,
        'TRIGGER:-PT15H',
        'END:VALARM',
        'END:VEVENT',
      );
    }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
