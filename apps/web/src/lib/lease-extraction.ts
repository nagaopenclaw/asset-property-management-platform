import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { getLeaseExtractionModel, getLeaseVisionModel } from '@/lib/model-routing';
import { callGatewayJson, callGatewayVisionJson } from '@/lib/sml-gateway';

type LeaseExtractedFields = {
  tenantName?: string;
  leaseStartDate?: string;
  leaseEndDate?: string;
  rentAmount?: number;
  dueDay?: number;
  deposit?: number;
  importantNotes?: string;
};

export type LeaseExtractionResult = {
  rawText: string;
  extracted: LeaseExtractedFields;
  warnings: string[];
  diagnostics: {
    rawTextMethod: 'pdf_text' | 'pdf_vision_ocr' | 'text_file' | 'image_ocr' | 'binary_fallback';
    aiMode: 'text_ai' | 'vision_image' | 'text_ai_plus_vision_image' | 'regex_fallback' | 'unavailable' | 'failed';
    rawTextLength: number;
    evidence: Partial<Record<keyof LeaseExtractedFields, string>>;
  };
};

const THAI_DIGITS = ['๐', '๑', '๒', '๓', '๔', '๕', '๖', '๗', '๘', '๙'];
const THAI_MONTHS = new Map<string, number>([
  ['มกราคม', 1],
  ['ม.ค', 1],
  ['มกรา', 1],
  ['กุมภาพันธ์', 2],
  ['ก.พ', 2],
  ['กุมภา', 2],
  ['มีนาคม', 3],
  ['มี.ค', 3],
  ['เมษายน', 4],
  ['เม.ย', 4],
  ['พฤษภาคม', 5],
  ['พ.ค', 5],
  ['มิถุนายน', 6],
  ['มิ.ย', 6],
  ['กรกฎาคม', 7],
  ['ก.ค', 7],
  ['สิงหาคม', 8],
  ['ส.ค', 8],
  ['กันยายน', 9],
  ['ก.ย', 9],
  ['ตุลาคม', 10],
  ['ต.ค', 10],
  ['พฤศจิกายน', 11],
  ['พ.ย', 11],
  ['ธันวาคม', 12],
  ['ธ.ค', 12],
  ['january', 1],
  ['jan', 1],
  ['february', 2],
  ['feb', 2],
  ['march', 3],
  ['mar', 3],
  ['april', 4],
  ['apr', 4],
  ['may', 5],
  ['june', 6],
  ['jun', 6],
  ['july', 7],
  ['jul', 7],
  ['august', 8],
  ['aug', 8],
  ['september', 9],
  ['sep', 9],
  ['october', 10],
  ['oct', 10],
  ['november', 11],
  ['nov', 11],
  ['december', 12],
  ['dec', 12],
]);

function normalizeThaiDigits(input: string) {
  return input.replace(/[๐-๙]/g, (char) => String(THAI_DIGITS.indexOf(char)));
}

function normalizeDocumentText(input: string) {
  return normalizeThaiDigits(input)
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[\t ]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanTextCandidate(value?: string | null) {
  if (!value) return undefined;
  const cleaned = value.replace(/^[:\-–—\s]+/, '').replace(/\s+/g, ' ').trim();
  return cleaned || undefined;
}

function normalizeYear(year: number) {
  if (year >= 2400) return year - 543;
  if (year < 100) return 2000 + year;
  return year;
}

function parseNumberCandidate(value?: string | null) {
  if (!value) return undefined;
  const normalized = normalizeThaiDigits(value).replace(/,/g, '');
  const match = normalized.match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : undefined;
}

function parseDayCandidate(value?: string | null) {
  const numeric = parseNumberCandidate(value);
  if (!numeric) return undefined;
  const day = Math.trunc(numeric);
  return day >= 1 && day <= 31 ? day : undefined;
}

function parseDateCandidate(value?: string | null) {
  if (!value) return undefined;

  const cleaned = normalizeThaiDigits(value)
    .replace(/พ\.ศ\./gi, '')
    .replace(/ค\.ศ\./gi, '')
    .replace(/วันที่/gi, '')
    .replace(/เดือน/gi, ' ')
    .replace(/\./g, '/')
    .replace(/\s+/g, ' ')
    .trim();

  const ddmmyyyy = cleaned.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (ddmmyyyy) {
    const [, dd, mm, yyyy] = ddmmyyyy;
    const fullYear = normalizeYear(Number(yyyy));
    return `${String(fullYear).padStart(4, '0')}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }

  const iso = cleaned.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }

  const textMonth = cleaned.match(/(\d{1,2})\s+([A-Za-zก-๙\.]+)\s+(\d{2,4})/i);
  if (textMonth) {
    const day = textMonth[1].padStart(2, '0');
    const monthToken = textMonth[2].toLowerCase();
    const month = THAI_MONTHS.get(monthToken);
    const year = normalizeYear(Number(textMonth[3]));

    if (month) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${day}`;
    }
  }

  const parsed = new Date(cleaned);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }

  return undefined;
}

function getLines(rawText: string) {
  return rawText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function findFirstMatchingLine(lines: string[], patterns: RegExp[]) {
  return lines.find((line) => patterns.some((pattern) => pattern.test(line)));
}

function findNumberNearKeywords(lines: string[], patterns: RegExp[]) {
  const line = findFirstMatchingLine(lines, patterns);
  return {
    value: parseNumberCandidate(line),
    evidence: line,
  };
}

function findDueDayLine(lines: string[]) {
  const line = findFirstMatchingLine(lines, [
    /กำหนดชำระ/i,
    /ครบกำหนด/i,
    /ชำระ.{0,20}ทุกเดือน/i,
    /due/i,
  ]);

  return {
    value: parseDayCandidate(line),
    evidence: line,
  };
}

function regexFallback(rawText: string) {
  const text = rawText.replace(/\r/g, '\n');
  const lines = getLines(text);

  const tenantLine =
    findFirstMatchingLine(lines, [/tenant/i, /lessee/i, /ผู้เช่า/i, /ผู้เช่าฝ่าย/i]) ??
    lines.find((line) => /นาย|นาง|นางสาว|บริษัท|หจก\.|mr\.|mrs\.|ms\./i.test(line));

  const startLine = findFirstMatchingLine(lines, [/เริ่มสัญญา/i, /เริ่มวันที่/i, /ตั้งแต่วันที่/i, /commencement/i, /lease start/i]);
  const endLine = findFirstMatchingLine(lines, [/สิ้นสุดสัญญา/i, /สิ้นสุดวันที่/i, /ถึงวันที่/i, /lease end/i, /expiry/i, /หมดสัญญา/i]);
  const rentMatch = findNumberNearKeywords(lines, [/ค่าเช่า/i, /rent/i, /rental/i]);
  const depositMatch = findNumberNearKeywords(lines, [/เงินประกัน/i, /deposit/i, /security deposit/i]);
  const dueMatch = findDueDayLine(lines);

  const dateMatches = [...text.matchAll(/(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-zก-๙\.]+\s+\d{2,4})/g)].map((match) => match[1]);
  const fallbackAmounts = [...text.matchAll(/(?:THB|บาท|Baht)?\s*([0-9][0-9,]{2,}(?:\.\d{1,2})?)/gi)]
    .map((match) => parseNumberCandidate(match[1]))
    .filter((value): value is number => value !== undefined);

  const importantNoteLines = lines.filter((line) => /notice|penalty|ค่าปรับ|ห้าม|สัตว์เลี้ยง|ต่อสัญญา|renew|ซ่อม|maintenance|ประกัน/i.test(line));

  return {
    extracted: {
      tenantName: cleanTextCandidate(tenantLine?.replace(/.*?:\s*/, '')),
      leaseStartDate: parseDateCandidate(startLine) ?? parseDateCandidate(dateMatches[0]),
      leaseEndDate: parseDateCandidate(endLine) ?? parseDateCandidate(dateMatches[1]),
      rentAmount: rentMatch.value ?? fallbackAmounts[0],
      dueDay: dueMatch.value,
      deposit: depositMatch.value ?? fallbackAmounts[1],
      importantNotes: cleanTextCandidate((importantNoteLines.length > 0 ? importantNoteLines : lines.slice(0, 10)).join(' | ').slice(0, 1000)),
    },
    evidence: {
      tenantName: tenantLine,
      leaseStartDate: startLine ?? dateMatches[0],
      leaseEndDate: endLine ?? dateMatches[1],
      rentAmount: rentMatch.evidence,
      dueDay: dueMatch.evidence,
      deposit: depositMatch.evidence,
      importantNotes: importantNoteLines[0] ?? lines[0],
    } as Partial<Record<keyof LeaseExtractedFields, string>>,
  };
}

async function extractPdfText(fileBuffer: Buffer) {
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: fileBuffer });

  try {
    const parsed = await parser.getText();
    return normalizeDocumentText(parsed.text ?? '');
  } finally {
    await parser.destroy();
  }
}

async function extractImageText(filePath: string) {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng+tha');
  try {
    const result = await worker.recognize(filePath);
    return normalizeDocumentText(result.data.text ?? '');
  } finally {
    await worker.terminate();
  }
}

async function convertPdfToImageDataUrls(buffer: Buffer): Promise<string[]> {
  const { execFile } = await import('node:child_process');
  const { mkdtemp, readFile, readdir, rm, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');

  const workDir = await mkdtemp(join(tmpdir(), 'typhoon-ocr-'));
  const pdfPath = join(workDir, 'input.pdf');
  const outputPrefix = join(workDir, 'page');
  await writeFile(pdfPath, buffer);

  try {
    await new Promise<void>((resolve, reject) => {
      execFile('pdftoppm', ['-png', '-r', '200', pdfPath, outputPrefix], (err, _stdout, stderr) => {
        if (err) {
          const message = stderr || err.message;
          if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
            reject(new Error(`pdftoppm not found. Install dependency with: apt-get update && apt-get install -y poppler-utils`));
            return;
          }
          reject(new Error(`pdftoppm failed: ${message}`));
          return;
        }
        resolve();
      });
    });

    const files = (await readdir(workDir)).filter((file) => file.endsWith('.png')).sort();
    const dataUrls: string[] = [];

    for (const file of files) {
      const imgBuffer = await readFile(join(workDir, file));
      dataUrls.push(`data:image/png;base64,${imgBuffer.toString('base64')}`);
    }

    return dataUrls;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function extractTextFromImageDataUrl(dataUrl: string, apiKey: string): Promise<string> {
  const response = await fetch('https://api.opentyphoon.ai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'typhoon-ocr',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'อ่านและสกัดข้อความทั้งหมดจากหน้าเอกสารนี้ คืนผลเป็นข้อความธรรมดา เก็บภาษาไทยตัวเลขและรูปแบบไว้ทั้งหมด' },
            { type: 'image_url', image_url: { url: dataUrl } },
          ],
        },
      ],
      max_tokens: 4096,
      temperature: 0.1,
    }),
    cache: 'no-store',
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw new Error(`Typhoon API error ${response.status}: ${errBody.slice(0, 200)}`);
  }

  const json = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  return json.choices?.[0]?.message?.content?.trim() ?? '';
}

async function extractPdfVisionText(buffer: Buffer): Promise<string> {
  const apiKey = process.env.TYPHOON_OCR_API || process.env.TYPHOON_API_KEY;
  if (!apiKey) {
    console.warn('[OCR] TYPHOON_OCR_API / TYPHOON_API_KEY not set — skipping Typhoon OCR');
    return '';
  }

  let pageImages: string[] = [];
  try {
    pageImages = await convertPdfToImageDataUrls(buffer);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[OCR] PDF to image conversion failed:', message);
    return '';
  }

  const ocrParts: string[] = [];
  for (const [index, imageDataUrl] of pageImages.entries()) {
    try {
      const text = await extractTextFromImageDataUrl(imageDataUrl, apiKey);
      if (text) ocrParts.push(text);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[OCR] Page ${index + 1} failed: ${message}`);
    }
  }

  return ocrParts.join('\n\n');
}

async function extractRawText(filePath: string, mimeType: string) {
  const buffer = await readFile(filePath);
  const extension = path.extname(filePath).toLowerCase();

  if (mimeType.includes('pdf') || extension === '.pdf') {
    let text = await extractPdfText(buffer);
    let method: 'pdf_text' | 'pdf_vision_ocr' = 'pdf_text';
    // Scanned PDF fallback: if pdf-parse returns very little text, use vision OCR
    if (text.trim().length < 50) {
      const visionText = await extractPdfVisionText(buffer);
      if (visionText.trim().length > 0) {
        text = visionText;
        method = 'pdf_vision_ocr';
      }
    }
    return { rawText: normalizeDocumentText(text), method, buffer };
  }

  if (mimeType.startsWith('text/') || ['.txt', '.md', '.json'].includes(extension)) {
    return { rawText: normalizeDocumentText(buffer.toString('utf8')), method: 'text_file' as const, buffer };
  }

  if (mimeType.startsWith('image/')) {
    return { rawText: await extractImageText(filePath), method: 'image_ocr' as const, buffer };
  }

  return { rawText: normalizeDocumentText(buffer.toString('utf8')), method: 'binary_fallback' as const, buffer };
}

async function extractStructuredFromText(rawText: string) {
  if (!rawText.trim()) return null;

  return callGatewayJson<LeaseExtractedFields>({
    model: getLeaseExtractionModel(),
    system:
      'You extract lease fields from Thai or English OCR text. Return valid JSON only with keys tenantName, leaseStartDate, leaseEndDate, rentAmount, dueDay, deposit, importantNotes. Use ISO dates when possible. Convert Buddhist years to Gregorian ISO dates. Do not invent facts. Prefer exact tenant names and concise important notes.',
    user: rawText.slice(0, 14000),
    temperature: 0.1,
  });
}

async function extractStructuredFromImage(buffer: Buffer, mimeType: string) {
  if (!mimeType.startsWith('image/')) {
    return null;
  }

  if (buffer.length > 5_500_000) {
    throw new Error('Image too large for vision extraction payload.');
  }

  const imageDataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
  return callGatewayVisionJson<LeaseExtractedFields>({
    model: getLeaseVisionModel(),
    system:
      'You are reading a lease document image. Return valid JSON only with keys tenantName, leaseStartDate, leaseEndDate, rentAmount, dueDay, deposit, importantNotes. Use ISO dates when possible. Convert Buddhist years to Gregorian ISO dates. Do not invent facts. Keep importantNotes concise and factual.',
    user: 'Extract the key lease fields from this document image. Focus on tenant identity, lease dates, rent, payment due day, deposit, and key notes.',
    imageDataUrl,
    temperature: 0.1,
  });
}

function sanitizeExtractedFields(fields: LeaseExtractedFields | null | undefined): LeaseExtractedFields {
  if (!fields) return {};

  return {
    tenantName: cleanTextCandidate(fields.tenantName),
    leaseStartDate: parseDateCandidate(fields.leaseStartDate),
    leaseEndDate: parseDateCandidate(fields.leaseEndDate),
    rentAmount: fields.rentAmount ?? parseNumberCandidate(String(fields.rentAmount ?? '')),
    dueDay: fields.dueDay ?? parseDayCandidate(String(fields.dueDay ?? '')),
    deposit: fields.deposit ?? parseNumberCandidate(String(fields.deposit ?? '')),
    importantNotes: cleanTextCandidate(fields.importantNotes),
  };
}

function pickFirstDefined<T>(...values: Array<T | undefined>) {
  return values.find((value) => value !== undefined);
}

function buildMissingFieldWarnings(extracted: LeaseExtractedFields) {
  const warnings: string[] = [];

  if (!extracted.tenantName) warnings.push('Tenant name is still missing.');
  if (!extracted.leaseStartDate) warnings.push('Lease start date could not be confirmed.');
  if (!extracted.leaseEndDate) warnings.push('Lease end date could not be confirmed.');
  if (!extracted.rentAmount) warnings.push('Rent amount could not be confirmed.');
  if (!extracted.deposit) warnings.push('Security deposit could not be confirmed.');

  return warnings;
}

export async function extractLeaseDataFromFile(filePath: string, mimeType: string): Promise<LeaseExtractionResult> {
  const { rawText, method, buffer } = await extractRawText(filePath, mimeType);
  const warnings: string[] = [];

  if (!rawText) {
    return {
      rawText: '',
      extracted: {},
      warnings: ['No readable text could be extracted from this file.'],
      diagnostics: {
        rawTextMethod: method,
        aiMode: 'unavailable',
        rawTextLength: 0,
        evidence: {},
      },
    };
  }

  if (method === 'pdf_text' && rawText.length < 120) {
    warnings.push('PDF text extraction returned very little text. This may be a scanned PDF and should be double-checked manually.');
  }

  const fallback = regexFallback(rawText);
  let textAi: LeaseExtractedFields | null = null;
  let visionAi: LeaseExtractedFields | null = null;

  try {
    textAi = sanitizeExtractedFields(await extractStructuredFromText(rawText));
  } catch (error) {
    warnings.push(`Text AI extraction fallback used: ${String(error)}`);
  }

  if (mimeType.startsWith('image/')) {
    try {
      visionAi = sanitizeExtractedFields(await extractStructuredFromImage(buffer, mimeType));
    } catch (error) {
      warnings.push(`Vision extraction fallback used: ${String(error)}`);
    }
  }

  const extracted: LeaseExtractedFields = {
    tenantName: pickFirstDefined(visionAi?.tenantName, textAi?.tenantName, fallback.extracted.tenantName),
    leaseStartDate: pickFirstDefined(visionAi?.leaseStartDate, textAi?.leaseStartDate, fallback.extracted.leaseStartDate),
    leaseEndDate: pickFirstDefined(visionAi?.leaseEndDate, textAi?.leaseEndDate, fallback.extracted.leaseEndDate),
    rentAmount: pickFirstDefined(visionAi?.rentAmount, textAi?.rentAmount, fallback.extracted.rentAmount),
    dueDay: pickFirstDefined(visionAi?.dueDay, textAi?.dueDay, fallback.extracted.dueDay),
    deposit: pickFirstDefined(visionAi?.deposit, textAi?.deposit, fallback.extracted.deposit),
    importantNotes: pickFirstDefined(visionAi?.importantNotes, textAi?.importantNotes, fallback.extracted.importantNotes),
  };

  warnings.push(...buildMissingFieldWarnings(extracted));

  const aiMode = visionAi
    ? textAi
      ? 'text_ai_plus_vision_image'
      : 'vision_image'
    : textAi
      ? 'text_ai'
      : 'regex_fallback';

  return {
    rawText,
    extracted,
    warnings: [...new Set(warnings.filter(Boolean))],
    diagnostics: {
      rawTextMethod: method,
      aiMode,
      rawTextLength: rawText.length,
      evidence: fallback.evidence,
    },
  };
}
