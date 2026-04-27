import { addDays, format, isBefore, startOfDay } from 'date-fns';
import { PaymentScheduleStatus } from '@prisma/client';

export function formatDate(value?: Date | null) {
  if (!value) return '—';
  return format(value, 'dd MMM yyyy');
}

export function formatDateTime(value?: Date | null) {
  if (!value) return '—';
  return format(value, 'dd MMM yyyy HH:mm');
}

export function toDateInputValue(value?: Date | null) {
  if (!value) return '';
  return format(value, 'yyyy-MM-dd');
}

export function formatCurrency(value?: number | null, currency = 'THB') {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';

  return new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

export function humanizeEnum(value?: string | null) {
  if (!value) return '—';
  return value
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function isScheduleSettled(status: PaymentScheduleStatus) {
  return status === 'PAID' || status === 'SKIPPED' || status === 'CANCELLED';
}

export function isScheduleOverdue(dueDate: Date, status: PaymentScheduleStatus) {
  return !isScheduleSettled(status) && isBefore(startOfDay(dueDate), startOfDay(new Date()));
}

export function getScheduleDisplayStatus(dueDate: Date, status: PaymentScheduleStatus) {
  if (isScheduleOverdue(dueDate, status)) return 'OVERDUE';
  return status;
}

export function dueSoon(dueDate: Date, days = 7) {
  const today = startOfDay(new Date());
  const limit = addDays(today, days);
  return dueDate >= today && dueDate <= limit;
}
