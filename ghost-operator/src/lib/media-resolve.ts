import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { JobLogger } from './logger.js';

/**
 * Download images from URLs to local temp directory.
 * Returns array of local file paths ordered by image.order.
 * Throws if any download fails.
 */
export async function resolveImages(
  images: Array<{ url: string; alt: string; order: number }>,
  jobId: string,
  logger: JobLogger,
): Promise<string[]> {
  if (images.length === 0) {
    logger.log('info', 'No images provided — proceeding without images');
    return [];
  }

  const tmpDir = join('/tmp', 'ghost-operator', jobId, 'images');
  mkdirSync(tmpDir, { recursive: true });

  const sorted = [...images].sort((a, b) => a.order - b.order);
  const paths: string[] = [];

  for (const img of sorted) {
    try {
      const response = await fetch(img.url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${img.url}`);
      }

      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.startsWith('image/')) {
        throw new Error(`Not an image: ${contentType} from ${img.url}`);
      }

      const ext = contentType.includes('png') ? 'png'
        : contentType.includes('webp') ? 'webp'
        : contentType.includes('gif') ? 'gif'
        : 'jpg';

      const buffer = Buffer.from(await response.arrayBuffer());
      const filePath = join(tmpDir, `${img.order}-${Date.now()}.${ext}`);
      writeFileSync(filePath, buffer);
      paths.push(filePath);

      logger.log('info', `Downloaded image ${img.order}: ${filePath} (${buffer.length} bytes)`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.log('warn', `Failed to download image ${img.order} (${img.url}): ${msg}`);
      throw new Error(`Image download failed for order=${img.order}: ${msg}`);
    }
  }

  logger.log('info', `Resolved ${paths.length} images to ${tmpDir}`);
  return paths;
}
