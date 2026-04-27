'use server';

import { MaintenanceRequestStatus } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { listMaintenanceRequests } from '@/lib/maintenance-data';

const maintenanceStatuses = Object.values(MaintenanceRequestStatus);

function asString(value: FormDataEntryValue | null) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function isMaintenanceRequestStatus(value: string): value is MaintenanceRequestStatus {
  return maintenanceStatuses.includes(value as MaintenanceRequestStatus);
}

async function requireMaintenanceAuth() {
  const session = await getServerSession(authOptions);
  if (!session) {
    throw new Error('Unauthorized');
  }
}

async function performMaintenanceRequestStatusUpdate(requestId: string, status: MaintenanceRequestStatus) {
  await requireMaintenanceAuth();

  if (!requestId || !isMaintenanceRequestStatus(status)) {
    throw new Error('Invalid maintenance request update payload');
  }

  const updated = await prisma.maintenanceRequest.update({
    where: { id: requestId },
    data: { status },
    select: {
      propertyId: true,
      unitId: true,
    },
  });

  revalidatePath('/');
  revalidatePath('/maintenance');
  revalidatePath(`/properties/${updated.propertyId}`);
  revalidatePath(`/units/${updated.unitId}`);
}

export async function getMaintenanceRequests() {
  await requireMaintenanceAuth();
  return listMaintenanceRequests();
}

export async function updateMaintenanceRequestStatus(requestId: string, status: MaintenanceRequestStatus) {
  await performMaintenanceRequestStatusUpdate(requestId, status);
}

export async function updateMaintenanceRequestStatusAction(formData: FormData): Promise<void> {
  const requestId = asString(formData.get('requestId'));
  const status = asString(formData.get('status'));

  if (!requestId || !isMaintenanceRequestStatus(status)) {
    throw new Error('Invalid maintenance request update payload');
  }

  await performMaintenanceRequestStatusUpdate(requestId, status);
}
