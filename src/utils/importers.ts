import type { DashboardState } from '../types/dashboard';
import { roundUsd } from './creditLedger';

export interface ParsedBillingRow {
  date: string;
  service: string;
  sku: string;
  grossCostUsd: number;
  creditsUsd: number; // Negative or zero (discounts + promo credits)
  netCostUsd: number;
  isAiService: boolean;
}

export interface GcpBillingImportResult {
  format: 'gcp_cost_table' | 'bigquery_export' | 'generic_csv';
  rows: ParsedBillingRow[];
  totalGrossUsd: number;
  totalCreditsUsd: number;
  totalNetUsd: number;
  aiGrossUsd: number;
  aiCreditsUsedUsd: number; // Positive magnitude of promo/credit applied on AI SKUs
  aiNetUsd: number;
  byService: Array<{ service: string; grossUsd: number; creditsUsd: number; netUsd: number }>;
  warnings: string[];
}

const AI_SERVICE_KEYWORDS = [
  'generative language',
  'gemini',
  'vertex ai',
  'ai platform',
  'veo',
  'imagen',
  'cloud ai',
  'palm',
];

function isAiSkuOrService(service: string, sku: string): boolean {
  const hay = `${service} ${sku}`.toLowerCase();
  return AI_SERVICE_KEYWORDS.some((kw) => hay.includes(kw));
}

/**
 * RFC-4180 compliant CSV parser (handles quoted fields, embedded commas, escaped quotes, CRLF/LF, UTF-8 BOM).
 */
export function parseCsvTable(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}

export function parseCurrencyNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '--') return 0;
  const isParenNeg = trimmed.startsWith('(') && trimmed.endsWith(')');
  const cleaned = trimmed.replace(/[$,€£()\s]/g, '');
  const val = Number.parseFloat(cleaned);
  if (Number.isNaN(val)) return 0;
  return isParenNeg ? -Math.abs(val) : val;
}

export function parseGcpBillingCsv(csvText: string): GcpBillingImportResult {
  const table = parseCsvTable(csvText);
  if (table.length < 2) {
    throw new Error('CSV must contain a header row and at least one data row.');
  }

  const headers = table[0].map((h) => h.toLowerCase().trim());
  const findCol = (patterns: string[]): number =>
    headers.findIndex((h) => patterns.some((p) => h === p || h.includes(p)));

  const serviceIdx = findCol(['service description', 'service.description', 'service']);
  const skuIdx = findCol(['sku description', 'sku.description', 'sku']);
  const dateIdx = findCol(['usage start', 'usage_start', 'date', 'invoice month']);
  const costIdx = findCol(['cost ($)', 'cost', 'gross']);
  const discountIdx = findCol(['discounts ($)', 'discounts', 'discount']);
  const promoIdx = findCol(['promotions', 'total_credits', 'credits', 'credit']);
  const subtotalIdx = findCol(['subtotal ($)', 'subtotal', 'net_cost', 'net cost']);

  if (costIdx === -1 && subtotalIdx === -1) {
    throw new Error(
      'Could not find a Cost or Subtotal column. Expected GCP Cost Table CSV, BigQuery Billing CSV, or columns: date,service,cost,credits.'
    );
  }

  let format: GcpBillingImportResult['format'] = 'generic_csv';
  if (headers.some((h) => h.includes('promotions') || h.includes('cost ($)'))) {
    format = 'gcp_cost_table';
  } else if (headers.some((h) => h.includes('service.description') || h.includes('total_credits'))) {
    format = 'bigquery_export';
  }

  const warnings: string[] = [];
  const rows: ParsedBillingRow[] = [];

  for (let r = 1; r < table.length; r += 1) {
    const cells = table[r];
    const service = serviceIdx >= 0 ? cells[serviceIdx] || 'Unknown Service' : 'Google Cloud';
    const sku = skuIdx >= 0 ? cells[skuIdx] || '' : '';

    // Skip summary "Total" rows that GCP Console sometimes appends
    if (service.toLowerCase() === 'total' || service.toLowerCase().startsWith('subtotal')) {
      continue;
    }

    const date = dateIdx >= 0 ? cells[dateIdx] || '' : '';
    const grossCostUsd = roundUsd(costIdx >= 0 ? parseCurrencyNumber(cells[costIdx]) : 0);
    const discounts = discountIdx >= 0 ? parseCurrencyNumber(cells[discountIdx]) : 0;
    const promos = promoIdx >= 0 ? parseCurrencyNumber(cells[promoIdx]) : 0;

    // Normalize credits as negative offsets
    const normalizedDiscounts = discounts > 0 ? -discounts : discounts;
    const normalizedPromos = promos > 0 ? -promos : promos;
    const creditsUsd = roundUsd(normalizedDiscounts + normalizedPromos);

    const netCostUsd =
      subtotalIdx >= 0 && cells[subtotalIdx] !== ''
        ? roundUsd(parseCurrencyNumber(cells[subtotalIdx]))
        : roundUsd(grossCostUsd + creditsUsd);

    rows.push({
      date,
      service,
      sku,
      grossCostUsd,
      creditsUsd,
      netCostUsd,
      isAiService: isAiSkuOrService(service, sku),
    });
  }

  if (rows.length === 0) {
    throw new Error('No billable line items were found after parsing CSV rows.');
  }

  const byServiceMap = new Map<string, { grossUsd: number; creditsUsd: number; netUsd: number }>();
  let totalGrossUsd = 0;
  let totalCreditsUsd = 0;
  let totalNetUsd = 0;
  let aiGrossUsd = 0;
  let aiCreditsUsedUsd = 0;
  let aiNetUsd = 0;

  for (const row of rows) {
    totalGrossUsd = roundUsd(totalGrossUsd + row.grossCostUsd);
    totalCreditsUsd = roundUsd(totalCreditsUsd + row.creditsUsd);
    totalNetUsd = roundUsd(totalNetUsd + row.netCostUsd);

    if (row.isAiService) {
      aiGrossUsd = roundUsd(aiGrossUsd + row.grossCostUsd);
      aiCreditsUsedUsd = roundUsd(aiCreditsUsedUsd + Math.abs(row.creditsUsd));
      aiNetUsd = roundUsd(aiNetUsd + row.netCostUsd);
    }

    const prev = byServiceMap.get(row.service) ?? { grossUsd: 0, creditsUsd: 0, netUsd: 0 };
    byServiceMap.set(row.service, {
      grossUsd: roundUsd(prev.grossUsd + row.grossCostUsd),
      creditsUsd: roundUsd(prev.creditsUsd + row.creditsUsd),
      netUsd: roundUsd(prev.netUsd + row.netCostUsd),
    });
  }

  if (aiGrossUsd === 0) {
    warnings.push(
      'No Generative Language / Vertex AI SKUs were auto-detected — you can still apply Total Gross Spend if desired.'
    );
  }

  const byService = [...byServiceMap.entries()]
    .map(([service, vals]) => ({ service, ...vals }))
    .sort((a, b) => b.grossUsd - a.grossUsd);

  return {
    format,
    rows,
    totalGrossUsd,
    totalCreditsUsd,
    totalNetUsd,
    aiGrossUsd,
    aiCreditsUsedUsd,
    aiNetUsd,
    byService,
    warnings,
  };
}

export interface ParsedDriveQuota {
  limitGb: number;
  usedGb: number;
  driveGb: number;
  trashGb: number;
  otherGb: number; // Gmail + Photos estimate (usage - usageInDrive)
  email: string | null;
}

const BYTES_PER_GB = 1024 * 1024 * 1024;

export function parseDriveQuotaJson(rawText: string): ParsedDriveQuota {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON. Paste the JSON response from Google Drive API v3 /about?fields=storageQuota,user.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Expected a JSON object containing storageQuota.');
  }

  const obj = parsed as Record<string, unknown>;
  const quotaObj =
    obj.storageQuota && typeof obj.storageQuota === 'object'
      ? (obj.storageQuota as Record<string, unknown>)
      : obj;

  const limitBytes = Number(quotaObj.limit);
  const usageBytes = Number(quotaObj.usage);
  const driveBytes = Number(quotaObj.usageInDrive ?? 0);
  const trashBytes = Number(quotaObj.usageInDriveTrash ?? 0);

  if (Number.isNaN(usageBytes) || usageBytes < 0) {
    throw new Error('Missing numeric storageQuota.usage field (in bytes).');
  }

  const toGb = (b: number) => Math.round((b / BYTES_PER_GB) * 100) / 100;
  const usedGb = toGb(usageBytes);
  const limitGb = !Number.isNaN(limitBytes) && limitBytes > 0 ? toGb(limitBytes) : 0;
  const driveGb = !Number.isNaN(driveBytes) && driveBytes >= 0 ? toGb(driveBytes) : 0;
  const trashGb = !Number.isNaN(trashBytes) && trashBytes >= 0 ? toGb(trashBytes) : 0;
  const otherGb = Math.max(0, Math.round((usedGb - driveGb) * 100) / 100);

  let email: string | null = null;
  if (obj.user && typeof obj.user === 'object') {
    const u = obj.user as Record<string, unknown>;
    if (typeof u.emailAddress === 'string') email = u.emailAddress;
  }

  return {
    limitGb,
    usedGb,
    driveGb,
    trashGb,
    otherGb,
    email,
  };
}

export function validateDashboardBackup(rawText: string): DashboardState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file must be a JSON object.');
  }

  const candidate = parsed as Partial<DashboardState>;
  if (
    typeof candidate.schemaVersion !== 'number' ||
    !candidate.selectedTier ||
    !candidate.pools ||
    typeof candidate.pools !== 'object'
  ) {
    throw new Error('JSON file does not match the PoolDeck backup schema.');
  }

  return candidate as DashboardState;
}
