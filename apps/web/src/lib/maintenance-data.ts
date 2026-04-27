import { prisma } from '@/lib/prisma';

function parseImageUrls(value: string | null | undefined) {
  if (!value) return [] as string[];

  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

export async function listMaintenanceRequests() {
  const rows = await prisma.maintenanceRequest.findMany({
    include: {
      property: {
        select: {
          id: true,
          propertyName: true,
          propertyCode: true,
        },
      },
      unit: {
        select: {
          id: true,
          unitName: true,
          unitCode: true,
        },
      },
    },
    orderBy: [{ createdAt: 'desc' }],
  });

  return rows.map((row) => ({
    ...row,
    imageUrls: parseImageUrls(row.imageUrls),
  }));
}
