import type { PlanApiValueSummary } from './apiValueEstimator';
import { formatUsdWhole } from './apiValueEstimator';
import type { SubscriptionVerdict } from './subscriptionVerdict';

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Pure client-side HTML5 <canvas> PNG renderer (1200x630 social card).
 * Zero external screenshot dependencies; never draws email addresses or API keys.
 */
export function renderVerdictCardDataUrl(
  verdict: SubscriptionVerdict,
  apiValueSummary?: PlanApiValueSummary
): string | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, 1200, 630);
  bg.addColorStop(0, '#090f1e');
  bg.addColorStop(1, '#111c33');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1200, 630);

  // Subtle ambient glow
  const accentColor =
    verdict.kind === 'overpaying'
      ? '#f59e0b'
      : verdict.kind === 'underprovisioned'
        ? '#f43f5e'
        : verdict.kind === 'unclaimed_value'
          ? '#3b82f6'
          : '#10b981';

  const glow = ctx.createRadialGradient(980, 110, 20, 980, 110, 420);
  glow.addColorStop(0, `${accentColor}30`);
  glow.addColorStop(1, 'rgba(9,15,30,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1200, 630);

  // Outer card frame
  drawRoundedRect(ctx, 36, 36, 1128, 558, 28);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.stroke();

  // Header badge & branding
  ctx.fillStyle = '#3b82f6';
  drawRoundedRect(ctx, 72, 72, 42, 42, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('PD', 79, 100);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('PoolDeck · 30-Day AI Subscription Verdict', 128, 95);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${verdict.currentTierName} ($${verdict.currentMonthlyCostUsd.toFixed(2)}/mo) · ${verdict.confidenceLabel}`,
    128,
    118
  );

  // Top-right KPI pill
  const pillText =
    apiValueSummary && apiValueSummary.totalCeilingMultiplier > 0
      ? `API Ceiling: ${formatUsdWhole(apiValueSummary.totalIncludedMonthlyCeilingUsd)}/mo (${apiValueSummary.totalCeilingMultiplier.toFixed(0)}x)`
      : verdict.annualSavingsUsd > 0
        ? `Potential Savings: $${verdict.annualSavingsUsd.toLocaleString()}/yr`
        : `Realized Value: $${verdict.realizedMonthlyValueUsd.toFixed(0)}/mo (${verdict.coveragePct}%)`;
  ctx.font = '700 17px ui-monospace, SFMono-Regular, Menlo, monospace';
  const pillW = Math.min(410, ctx.measureText(pillText).width + 44);
  drawRoundedRect(ctx, 1128 - pillW, 74, pillW, 44, 22);
  ctx.fillStyle = `${accentColor}28`;
  ctx.fill();
  ctx.strokeStyle = `${accentColor}88`;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(pillText, 1128 - pillW + 22, 102);

  // Headline & subheadline
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 34px system-ui, -apple-system, sans-serif';
  const headLines = wrapLines(ctx, verdict.headline, 1050, 2);
  headLines.forEach((line, idx) => {
    ctx.fillText(line, 72, 186 + idx * 44);
  });

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 18px system-ui, -apple-system, sans-serif';
  const subLines = wrapLines(ctx, verdict.subheadline, 1050, 2);
  const subStartY = 186 + headLines.length * 44 + 14;
  subLines.forEach((line, idx) => {
    ctx.fillText(line, 72, subStartY + idx * 28);
  });

  // 4 Proof Metric Tiles
  const cardTop = 342;
  const cardGap = 18;
  const cardW = (1056 - cardGap * 3) / 4;
  const cardH = 166;
  const toneColors: Record<string, string> = {
    emerald: '#10b981',
    blue: '#3b82f6',
    amber: '#f59e0b',
    rose: '#f43f5e',
  };

  verdict.proofMetrics.slice(0, 4).forEach((m, i) => {
    const x = 72 + i * (cardW + cardGap);
    drawRoundedRect(ctx, x, cardTop, cardW, cardH, 16);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(m.label, x + 18, cardTop + 34);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 24px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(m.valueText.slice(0, 16), x + 18, cardTop + 76);

    // Bar background
    drawRoundedRect(ctx, x + 18, cardTop + 98, cardW - 36, 10, 5);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.fill();

    // Bar fill
    const fillW = Math.max(8, ((cardW - 36) * Math.min(100, Math.max(0, m.pct))) / 100);
    drawRoundedRect(ctx, x + 18, cardTop + 98, fillW, 10, 5);
    ctx.fillStyle = toneColors[m.tone] || '#3b82f6';
    ctx.fill();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 12px system-ui, -apple-system, sans-serif';
    const noteLines = wrapLines(ctx, m.subText, cardW - 36, 2);
    noteLines.forEach((nl, ni) => {
      ctx.fillText(nl, x + 18, cardTop + 132 + ni * 16);
    });
  });

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '600 14px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText('pooldeck.fulcrumstudios.dev · 100% client-side, zero PII', 72, 558);

  return canvas.toDataURL('image/png');
}

export function formatVerdictMarkdownSummary(
  verdict: SubscriptionVerdict,
  apiValueSummary?: PlanApiValueSummary
): string {
  const lines = [
    `**PoolDeck AI Subscription Verdict (${verdict.currentTierName} · $${verdict.currentMonthlyCostUsd.toFixed(2)}/mo)**`,
    `> ${verdict.headline}`,
    `${verdict.subheadline}`,
    ...(apiValueSummary && apiValueSummary.totalIncludedMonthlyCeilingUsd > 0
      ? [
          `- **API List-Price Value Ceiling:** ${formatUsdWhole(apiValueSummary.totalIncludedMonthlyCeilingUsd)}/mo (${apiValueSummary.totalCeilingMultiplier.toFixed(1)}x plan price · ~${formatUsdWhole(apiValueSummary.realizedMonthlyPaceUsd)}/mo live pace)`,
        ]
      : []),
    '',
    ...verdict.proofMetrics.map((m) => `- **${m.label}:** ${m.valueText} (${m.subText})`),
    '',
    `_Confidence: ${verdict.confidenceLabel} · Generated locally by PoolDeck_`,
  ];
  return lines.join('\n');
}
