import {
  addMonths,
  addQuarters,
  addYears,
  endOfMonth,
  endOfQuarter,
  endOfYear,
  min,
  setDate,
  startOfDay,
  startOfMonth,
  startOfQuarter,
  startOfYear,
} from 'date-fns';
import { BillingCycle, LeaseStatus, ListingStatus, OccupancyStatus, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ACTIVE_LEASE_STATUSES } from '@/lib/options';

export function buildLeaseCode() {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  return `LEASE-${stamp}`;
}

export function asDate(value: FormDataEntryValue | null) {
  if (!value) return null;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function asNumber(value: FormDataEntryValue | null) {
  if (value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function asInteger(value: FormDataEntryValue | null, fallback = 1) {
  const parsed = asNumber(value);
  return parsed === null ? fallback : Math.max(1, Math.round(parsed));
}

function buildDueDate(periodStart: Date, dueDay: number) {
  const base = startOfMonth(periodStart);
  const monthEnd = endOfMonth(periodStart);
  return setDate(base, Math.min(dueDay, monthEnd.getDate()));
}

function getNextCycleStart(cursor: Date, billingCycle: BillingCycle) {
  switch (billingCycle) {
    case 'QUARTERLY':
      return addQuarters(cursor, 1);
    case 'YEARLY':
      return addYears(cursor, 1);
    case 'CUSTOM':
      return addYears(cursor, 10);
    case 'MONTHLY':
    default:
      return addMonths(cursor, 1);
  }
}

function getPeriodEnd(cursor: Date, billingCycle: BillingCycle, leaseEnd: Date) {
  switch (billingCycle) {
    case 'QUARTERLY':
      return min([endOfQuarter(cursor), leaseEnd]);
    case 'YEARLY':
      return min([endOfYear(cursor), leaseEnd]);
    case 'CUSTOM':
      return leaseEnd;
    case 'MONTHLY':
    default:
      return min([endOfMonth(cursor), leaseEnd]);
  }
}

export function buildPaymentSchedules({
  leaseId,
  unitId,
  startDate,
  endDate,
  rentAmount,
  serviceFeeAmount,
  billingCycle,
  paymentDueDay,
}: {
  leaseId: string;
  unitId: string;
  startDate: Date;
  endDate: Date;
  rentAmount: number;
  serviceFeeAmount: number;
  billingCycle: BillingCycle;
  paymentDueDay: number;
}): Prisma.PaymentScheduleCreateManyInput[] {
  const periodAmount = rentAmount + serviceFeeAmount;
  const schedules: Prisma.PaymentScheduleCreateManyInput[] = [];

  let cursor = startOfDay(startDate);
  let installmentNo = 1;

  while (cursor <= endDate) {
    const periodStart =
      billingCycle === 'QUARTERLY'
        ? startOfQuarter(cursor)
        : billingCycle === 'YEARLY'
          ? startOfYear(cursor)
          : billingCycle === 'CUSTOM'
            ? startOfDay(startDate)
            : startOfMonth(cursor);

    const normalizedPeriodStart = installmentNo === 1 ? startOfDay(startDate) : periodStart;
    const periodEnd = getPeriodEnd(cursor, billingCycle, endDate);

    schedules.push({
      leaseId,
      unitId,
      installmentNo,
      periodStart: normalizedPeriodStart,
      periodEnd,
      dueDate: billingCycle === 'CUSTOM' ? startOfDay(startDate) : buildDueDate(normalizedPeriodStart, paymentDueDay),
      expectedAmount: periodAmount,
      scheduleType: serviceFeeAmount > 0 ? 'MIXED' : 'RENT',
      status: 'PENDING',
    });

    if (billingCycle === 'CUSTOM') break;

    cursor = getNextCycleStart(cursor, billingCycle);
    installmentNo += 1;
  }

  return schedules;
}

export function datesOverlap(startA: Date, endA: Date, startB: Date, endB: Date) {
  return startA <= endB && endA >= startB;
}

export async function ensureNoLeaseOverlap(unitId: string, startDate: Date, endDate: Date, ignoreLeaseId?: string) {
  const existing = await prisma.lease.findMany({
    where: {
      unitId,
      status: { in: ACTIVE_LEASE_STATUSES },
      ...(ignoreLeaseId ? { id: { not: ignoreLeaseId } } : {}),
    },
    select: {
      id: true,
      startDate: true,
      endDate: true,
      leaseCode: true,
    },
  });

  const conflict = existing.find((lease) => datesOverlap(startDate, endDate, lease.startDate, lease.endDate));

  if (conflict) {
    throw new Error(`Lease overlap detected with ${conflict.leaseCode}`);
  }
}

export async function syncUnitOccupancy(unitId: string, reason = 'Lease sync') {
  const today = startOfDay(new Date());
  const activeLease = await prisma.lease.findFirst({
    where: {
      unitId,
      status: { in: ACTIVE_LEASE_STATUSES },
      endDate: { gte: today },
    },
    orderBy: { startDate: 'desc' },
  });

  const unit = await prisma.unit.findUnique({ where: { id: unitId } });
  if (!unit) return;

  const nextOccupancy: OccupancyStatus = activeLease ? 'OCCUPIED' : 'VACANT';
  const nextListing: ListingStatus = activeLease
    ? 'LEASED'
    : unit.listingStatus === 'LEASED'
      ? 'READY_TO_LIST'
      : unit.listingStatus;

  if (unit.occupancyStatus === nextOccupancy && unit.listingStatus === nextListing) {
    return;
  }

  await prisma.$transaction([
    prisma.unit.update({
      where: { id: unitId },
      data: {
        occupancyStatus: nextOccupancy,
        listingStatus: nextListing,
        availableFrom: activeLease ? null : today,
      },
    }),
    prisma.unitStatusHistory.create({
      data: {
        unitId,
        previousOccupancy: unit.occupancyStatus,
        newOccupancy: nextOccupancy,
        previousListing: unit.listingStatus,
        newListing: nextListing,
        changeReason: reason,
      },
    }),
  ]);
}

export function statusCountsAsOccupied(status: LeaseStatus) {
  return ACTIVE_LEASE_STATUSES.includes(status);
}
