import type { AdvisorModelId } from '../types/dashboard';

export interface ScreenshotPoolUpdate {
  poolId:
    | 'antigravity'
    | 'antigravity-partner'
    | 'gemini-app'
    | 'google-flow'
    | 'notebooklm'
    | 'jules'
    | 'gemini-cli'
    | 'google-one-storage';
  primaryRemainingPct?: number;
  weeklyRemainingPct?: number;
  primaryResetMinutes?: number;
  weeklyResetHours?: number;
  used?: number;
  limit?: number;
  note?: string;
}

export interface ScreenshotSyncResult {
  detectedScreen: string;
  summary: string;
  updates: ScreenshotPoolUpdate[];
  syncedAt: string;
}

const VALID_POOL_IDS = new Set<ScreenshotPoolUpdate['poolId']>([
  'antigravity',
  'antigravity-partner',
  'gemini-app',
  'google-flow',
  'notebooklm',
  'jules',
  'gemini-cli',
  'google-one-storage',
]);

export const SCREENSHOT_SYNC_JSON_SCHEMA = {
  type: 'object',
  properties: {
    detectedScreen: {
      type: 'string',
      description:
        'Short name of the Google app or settings screen shown (e.g. "Antigravity Mobile Usage Settings", "Gemini App Usage Limits", "Google Flow Studio").',
    },
    summary: {
      type: 'string',
      description: 'One-sentence summary of the exact numbers extracted from the screenshot.',
    },
    updates: {
      type: 'array',
      description: 'Only include pools clearly visible in the screenshot.',
      items: {
        type: 'object',
        properties: {
          poolId: {
            type: 'string',
            enum: [
              'antigravity',
              'antigravity-partner',
              'gemini-app',
              'google-flow',
              'notebooklm',
              'jules',
              'gemini-cli',
              'google-one-storage',
            ],
          },
          primaryRemainingPct: {
            type: 'number',
            description:
              '0..100 percent REMAINING for 5-hour window (or primary gauge). Note: if screenshot says "78% remaining", return 78.',
          },
          weeklyRemainingPct: {
            type: 'number',
            description: '0..100 percent REMAINING for weekly limit.',
          },
          primaryResetMinutes: {
            type: 'number',
            description:
              'Minutes until 5-hour window refreshes, if explicitly stated (e.g. "1 minute" -> 1, "2 hours 30 minutes" -> 150).',
          },
          weeklyResetHours: {
            type: 'number',
            description:
              'Hours until weekly limit refreshes, if explicitly stated (e.g. "5 days" -> 120).',
          },
          used: {
            type: 'number',
            description: 'Used count/GB/credits for numeric pools when visible.',
          },
          limit: {
            type: 'number',
            description: 'Total cap/limit for numeric pools when visible.',
          },
          note: { type: 'string' },
        },
        required: ['poolId'],
      },
    },
  },
  required: ['detectedScreen', 'summary', 'updates'],
};

function clampPct(v: unknown): number | undefined {
  if (typeof v !== 'number' || Number.isNaN(v)) return undefined;
  return Math.min(100, Math.max(0, Math.round(v)));
}

function positiveNum(v: unknown): number | undefined {
  if (typeof v !== 'number' || Number.isNaN(v) || v < 0) return undefined;
  return Math.round(v * 100) / 100;
}

export function parseScreenshotExtractionJson(
  rawText: string,
  now: Date = new Date()
): ScreenshotSyncResult {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Could not parse screenshot OCR JSON from Gemini.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Screenshot extraction returned an unexpected format.');
  }

  const obj = parsed as Record<string, unknown>;
  const rawUpdates = Array.isArray(obj.updates) ? obj.updates : [];
  const updates: ScreenshotPoolUpdate[] = [];

  for (const item of rawUpdates) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const pid = String(rec.poolId ?? '') as ScreenshotPoolUpdate['poolId'];
    if (!VALID_POOL_IDS.has(pid)) continue;

    const entry: ScreenshotPoolUpdate = {
      poolId: pid,
      primaryRemainingPct: clampPct(rec.primaryRemainingPct),
      weeklyRemainingPct: clampPct(rec.weeklyRemainingPct),
      primaryResetMinutes: positiveNum(rec.primaryResetMinutes),
      weeklyResetHours: positiveNum(rec.weeklyResetHours),
      used: positiveNum(rec.used),
      limit: positiveNum(rec.limit),
      note: typeof rec.note === 'string' ? rec.note.trim() : undefined,
    };

    if (
      entry.primaryRemainingPct !== undefined ||
      entry.weeklyRemainingPct !== undefined ||
      entry.used !== undefined
    ) {
      updates.push(entry);
    }
  }

  if (updates.length === 0) {
    throw new Error(
      'No Google AI usage percentages or credit balances were detected in that screenshot.'
    );
  }

  return {
    detectedScreen:
      typeof obj.detectedScreen === 'string' && obj.detectedScreen.trim()
        ? obj.detectedScreen.trim()
        : 'Google AI Usage Screenshot',
    summary:
      typeof obj.summary === 'string' && obj.summary.trim()
        ? obj.summary.trim()
        : `Extracted ${updates.length} usage pool(s) from screenshot.`,
    updates,
    syncedAt: now.toISOString(),
  };
}

export function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Failed to read image file.'));
        return;
      }
      const commaIdx = reader.result.indexOf(',');
      const base64 = commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result;
      resolve({
        base64,
        mimeType: file.type || 'image/png',
      });
    };
    reader.onerror = () => reject(new Error('Failed to read screenshot file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Uses the official `@google/genai` GA `v1` Interactions API with multimodal image input
 * and JSON Schema structured output to read exact % remaining & countdown timers from a
 * phone or desktop usage screenshot (Antigravity, Gemini App, Google Flow, etc.).
 */
export async function extractUsageFromScreenshot(options: {
  apiKey: string;
  file: File;
  model?: AdvisorModelId;
}): Promise<ScreenshotSyncResult> {
  const cleanKey = options.apiKey.trim();
  if (!cleanKey) {
    throw new Error(
      'Enter your Google AI Studio Gemini API key (in AI Optimizer or below) to auto-read screenshots with Gemini Vision.'
    );
  }

  const { base64, mimeType } = await fileToBase64(options.file);
  const { GoogleGenAI } = await import('@google/genai');
  const client = new GoogleGenAI({ apiKey: cleanKey });

  const prompt = `Extract exact Google AI subscription usage numbers from this screenshot.
Mapping rules:
- Antigravity "Gemini Models" section -> poolId "antigravity" (put Five Hour Limit Remaining into primaryRemainingPct, Weekly Limit Remaining into weeklyRemainingPct).
- Antigravity "Claude and GPT models" section -> poolId "antigravity-partner" (Five Hour Limit Remaining -> primaryRemainingPct, Weekly Limit Remaining -> weeklyRemainingPct).
- Gemini Web/Mobile "Usage limits" -> poolId "gemini-app".
- Google Flow credits balance -> poolId "google-flow" (if screenshot shows remaining credits and total cap, compute used = limit - remaining).
- Google One storage -> poolId "google-one-storage" (convert TB to GB by multiplying by 1024).
- Convert refresh durations to primaryResetMinutes (for 5-hour countdowns, e.g. "1 minute" -> 1, "3 hours 20 minutes" -> 200) and weeklyResetHours (for weekly countdowns, e.g. "5 days" -> 120).
Only include pools actually shown in the image. Return strictly valid JSON.`;

  const interaction = await client.interactions.create({
    model: options.model ?? 'gemini-4-hydrogen',
    input: [
      { type: 'text', text: prompt },
      { type: 'image', data: base64, mime_type: mimeType },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: SCREENSHOT_SYNC_JSON_SCHEMA,
    },
    store: false,
  });

  const outputText = interaction.output_text ?? '';
  if (!outputText) {
    throw new Error('Gemini returned an empty response while reading the screenshot.');
  }

  return parseScreenshotExtractionJson(outputText, new Date());
}
