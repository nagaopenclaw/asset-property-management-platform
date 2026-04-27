import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getToken } from 'next-auth/jwt';
import { prisma } from '@/lib/prisma';
import path from 'node:path';
import { unlink } from 'node:fs/promises';

export async function DELETE(request: NextRequest) {
  const token = await getToken({ req: request });
  if (!token) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });

  try {
    const { uploadId } = await request.json();
    if (!uploadId) {
      return NextResponse.json({ success: false, error: 'Missing uploadId' }, { status: 400 });
    }

    const upload = await prisma.leaseUpload.findUnique({ where: { id: uploadId } });
    if (!upload) {
      return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
    }

    if (upload.storedFileName) {
      const filePath = path.join(process.cwd(), 'private', 'uploads', upload.storedFileName);
      try {
        await unlink(filePath);
      } catch (error) {
        const err = error as NodeJS.ErrnoException;
        console.error('[DELETE /api/lease-uploads] unlink failed', {
          filePath,
          code: err.code,
          message: err.message,
        });

        if (err.code !== 'ENOENT') {
          return NextResponse.json({ success: false, error: 'File delete failed', code: err.code }, { status: 500 });
        }
      }
    }

    await prisma.leaseUpload.delete({ where: { id: uploadId } });
    revalidatePath('/lease-uploads');
    revalidatePath('/');

    return NextResponse.json({ success: true });
  } catch (error) {
    const err = error as Error;
    console.error('[DELETE /api/lease-uploads]', err);
    return NextResponse.json({ success: false, error: err.message || 'Delete failed' }, { status: 500 });
  }
}
