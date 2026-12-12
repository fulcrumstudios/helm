export type ExtensionPoolId =
  | 'google-flow'
  | 'gemini-app'
  | 'jules'
  | 'notebooklm'
  | 'cloud-credits'
  | 'claude-code'
  | 'openai-codex';

export interface ExtensionPoolObservation {
  poolId: ExtensionPoolId;
  capturedAt: string;
  surfaceHost: string;
  confidence: 'high' | 'medium';
  remaining?: number;
  used?: number;
  limit?: number;
  primaryRemainingPct?: number;
  weeklyRemainingPct?: number;
  secondaryUsed?: number;
  resetHintText?: string;
  exactPrimaryResetAt?: string | null;
  exactWeeklyResetAt?: string | null;
  tierHint?: string;
  activePromoUsd?: number;
  prepayBalanceUsd?: number | null;
  apiBillingMode?: 'prepay_ai_studio' | 'postpay_gcp';
  summary: string;
}

function parseFormattedInt(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!/^\d+$/.test(cleaned)) return null;
  const val = Number.parseInt(cleaned, 10);
  return Number.isFinite(val) ? val : null;
}

function parseUsdAmount(raw: string): number | null {
  const normalized = raw.replace(/−/g, '-').replace(/[$,\s]/g, '').trim();
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const val = Number.parseFloat(normalized);
  return Number.isFinite(val) ? Math.round(val * 100) / 100 : null;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function parseRelativeResetIso(text: string, now: Date): string | null {
  const hrMin = text.match(
    /(?:resets?|refreshes?|available again|try again)\s+(?:in\s+)?(?:(\d{1,2})\s*(?:hours?|hrs?|h)\b)?\s*(?:and\s+)?(?:(\d{1,2})\s*(?:minutes?|mins?|m)\b)?/i
  );
  if (hrMin && (hrMin[1] || hrMin[2])) {
    const hrs = hrMin[1] ? Number.parseInt(hrMin[1], 10) : 0;
    const mins = hrMin[2] ? Number.parseInt(hrMin[2], 10) : 0;
    const totalMins = hrs * 60 + mins;
    if (totalMins > 0 && totalMins <= 24 * 60) {
      return new Date(now.getTime() + totalMins * 60_000).toISOString();
    }
  }
  return null;
}

/**
 * Extracts Google Flow credit balance & renewal hints from visible page text on
 * `flow.google.com` or `labs.google/fx/tools/flow`. Enforces strict bounds (0..250,000 credits).
 */
export function parseFlowPageText(
  rawText: string,
  now: Date = new Date(),
  surfaceHost = 'flow.google.com'
): ExtensionPoolObservation | null {
  const text = rawText.slice(0, 40_000);
  if (!text.trim()) return null;

  const renewMatch = text.match(
    /(?:renews?|resets?)\s+(?:on\s+)?([A-Z][a-z]{2,8}\s+\d{1,2}(?:\s+at\s+\d{1,2}:\d{2}\s*(?:AM|PM))?)/i
  );

  // Pattern 1: "25,040 / 25,050 credits" or "25,040 of 25,050 Google Flow credits"
  const ratioMatch = text.match(
    /\b([\d,]{1,7})\s*(?:\/|of)\s*([\d,]{2,7})\s*(?:google\s+flow\s+|flow\s+|ai\s+)?credits?\b/i
  );
  if (ratioMatch) {
    const remaining = parseFormattedInt(ratioMatch[1]);
    const limit = parseFormattedInt(ratioMatch[2]);
    if (
      remaining !== null &&
      limit !== null &&
      limit >= 100 &&
      limit <= 250_000 &&
      remaining >= 0 &&
      remaining <= limit
    ) {
      return {
        poolId: 'google-flow',
        capturedAt: now.toISOString(),
        surfaceHost,
        confidence: 'high',
        remaining,
        limit,
        used: Math.max(0, limit - remaining),
        resetHintText: renewMatch ? `Resets ${renewMatch[1]}` : undefined,
        summary: `${remaining.toLocaleString()} / ${limit.toLocaleString()} Flow credits left`,
      };
    }
  }

  // Pattern 2: "25,040 Google Flow credits", "25,040 AI credits", "Credits: 25,040"
  const singlePatterns = [
    /\b([\d,]{2,7})\s*(?:google\s+flow\s+|flow\s+|ai\s+)?credits?(?:\s+(?:remaining|left|available))?\b/i,
    /\b(?:google\s+flow\s+|flow\s+|ai\s+)?credits?\s*[:\-]\s*([\d,]{2,7})\b/i,
  ];
  for (const re of singlePatterns) {
    const match = text.match(re);
    if (!match) continue;
    const remaining = parseFormattedInt(match[1]);
    if (remaining !== null && remaining >= 0 && remaining <= 250_000) {
      return {
        poolId: 'google-flow',
        capturedAt: now.toISOString(),
        surfaceHost,
        confidence: 'high',
        remaining,
        resetHintText: renewMatch ? `Resets ${renewMatch[1]}` : undefined,
        summary: `${remaining.toLocaleString()} Flow credits remaining`,
      };
    }
  }

  return null;
}

/**
 * Extracts eligible monthly GCP promo credits & AI Studio Prepay buffer from
 * `aistudio.google.com/billing` (read-only). Enforces strict bounds.
 */
export function parseAiStudioBillingPageText(
  rawText: string,
  now: Date = new Date()
): ExtensionPoolObservation | null {
  const text = rawText.slice(0, 40_000);
  if (!text.trim()) return null;

  const isBillingSurface =
    /(?:eligible\s+gcp\s+credits|credit\s+balance|prepay|buy\s+credits|CREDIT_TYPE_MONTHLY|auto-reload|available\s+credits)/i.test(
      text
    );
  if (!isBillingSurface) return null;

  let activePromoUsd: number | undefined;
  let limitUsd: number | undefined;
  let prepayBalanceUsd: number | null | undefined;

  // Match monthly developer credit ratio: "$99.45 of $100.00 available"
  const monthlyRatio = text.match(
    /\$(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)\s+of\s+\$(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)\s+available/i
  );
  if (monthlyRatio) {
    const rem = parseUsdAmount(monthlyRatio[1]);
    const lim = parseUsdAmount(monthlyRatio[2]);
    if (rem !== null && lim !== null && lim > 0 && lim <= 2000 && rem >= 0 && rem <= lim) {
      activePromoUsd = rem;
      limitUsd = lim;
    }
  }

  // Match summary pill: "$99.46 eligible GCP credits"
  if (activePromoUsd === undefined) {
    const eligibleMatch = text.match(
      /\$(\d{1,5}(?:,\d{3})*(?:\.\d{2})?)\s+eligible\s+(?:gcp|cloud)\s+credits?/i
    );
    if (eligibleMatch) {
      const rem = parseUsdAmount(eligibleMatch[1]);
      if (rem !== null && rem >= 0 && rem <= 10_000) {
        activePromoUsd = rem;
      }
    }
  }

  // Match Prepay balance: "Credit balance -$0.17", "Prepay balance: $4.83", "Available credits $4.83"
  const prepayPatterns = [
    /(?:prepay(?:\s+credit)?\s+balance|credit\s+balance|available\s+prepay(?:\s+credits?)?)\s*[:\n\s]*([−-]?\$?\d{1,5}(?:,\d{3})*(?:\.\d{2})?)/i,
    /([−-]\$\d{1,4}(?:\.\d{2})?)\s*(?:prepay|to\s+keep\s+your\s+services\s+running)/i,
  ];
  for (const re of prepayPatterns) {
    const m = text.match(re);
    if (!m) continue;
    const val = parseUsdAmount(m[1]);
    if (val !== null && val >= -500 && val <= 10_000) {
      prepayBalanceUsd = val;
      break;
    }
  }

  if (activePromoUsd === undefined && prepayBalanceUsd === undefined) {
    return null;
  }

  const isPrepay = /(?:buy\s+credits|prepay|auto-reload|manual\s+payments)/i.test(text);
  const apiBillingMode: 'prepay_ai_studio' | 'postpay_gcp' = isPrepay
    ? 'prepay_ai_studio'
    : 'postpay_gcp';

  const summaryParts: string[] = [];
  if (activePromoUsd !== undefined) {
    summaryParts.push(`$${activePromoUsd.toFixed(2)} promo credits`);
  }
  if (prepayBalanceUsd !== undefined && prepayBalanceUsd !== null) {
    summaryParts.push(
      `Prepay ${prepayBalanceUsd < 0 ? '-' : ''}$${Math.abs(prepayBalanceUsd).toFixed(2)}`
    );
  }

  return {
    poolId: 'cloud-credits',
    capturedAt: now.toISOString(),
    surfaceHost: 'aistudio.google.com',
    confidence: 'high',
    activePromoUsd,
    limit: limitUsd,
    used:
      activePromoUsd !== undefined && limitUsd !== undefined
        ? Math.max(0, Math.round((limitUsd - activePromoUsd) * 100) / 100)
        : undefined,
    prepayBalanceUsd,
    apiBillingMode,
    summary: `AI Studio Billing: ${summaryParts.join(' · ')}`,
  };
}

/**
 * Extracts Gemini App rate-limit cooldown banners or usage % hints from visible page text.
 */
export function parseGeminiAppPageText(
  rawText: string,
  now: Date = new Date()
): ExtensionPoolObservation | null {
  const text = rawText.slice(0, 40_000);
  if (!text.trim()) return null;

  const tierMatch = text.match(/\bGoogle\s+AI\s+(Ultra|Pro|Plus)\b/i);
  const tierHint = tierMatch ? `Google AI ${tierMatch[1]}` : undefined;

  const hitWall =
    /(?:you(?:'|’)ve\s+reached\s+(?:your\s+)?(?:usage\s+)?limit|limit\s+reached\s+until|temporarily\s+limited|switch\s+to\s+another\s+model\s+until)/i.test(
      text
    );
  if (hitWall) {
    const exactReset = parseRelativeResetIso(text, now);
    const timeHint = text.match(
      /(?:until|resets?\s+(?:at|in))\s+([0-9]{1,2}(?::[0-9]{2})?\s*(?:AM|PM|h|hr|min)[^\n.]{0,18})/i
    );
    return {
      poolId: 'gemini-app',
      capturedAt: now.toISOString(),
      surfaceHost: 'gemini.google.com',
      confidence: 'high',
      primaryRemainingPct: 0,
      exactPrimaryResetAt: exactReset,
      resetHintText: timeHint ? timeHint[0].trim() : 'Cooldown active',
      tierHint,
      summary: timeHint
        ? `Gemini App 5h limit reached (${timeHint[0].trim()})`
        : 'Gemini App 5h limit reached',
    };
  }

  const pctMatch = text.match(
    /(?:five\s*hour|5\s*-?\s*hour|daily|usage)\s+limit\s+remaining[^\d]{0,20}(\d{1,3})%/i
  );
  if (pctMatch) {
    const pct = clamp(Number.parseInt(pctMatch[1], 10), 0, 100);
    return {
      poolId: 'gemini-app',
      capturedAt: now.toISOString(),
      surfaceHost: 'gemini.google.com',
      confidence: 'high',
      primaryRemainingPct: pct,
      exactPrimaryResetAt: parseRelativeResetIso(text, now),
      tierHint,
      summary: `Gemini App ${pct}% remaining`,
    };
  }

  return null;
}

/**
 * Extracts Jules daily session/task counts & concurrent running tasks from jules.google.com / jules.google.
 */
export function parseJulesPageText(
  rawText: string,
  now: Date = new Date()
): ExtensionPoolObservation | null {
  const text = rawText.slice(0, 40_000);
  if (!text.trim()) return null;

  const concurrentMatch = text.match(/\b(\d{1,2})\s+(?:active|running|in\s+progress)\s+tasks?\b/i);
  const secondaryUsed = concurrentMatch
    ? clamp(Number.parseInt(concurrentMatch[1], 10), 0, 60)
    : undefined;

  // Pattern 0 (exact 2026 Jules UI): "Daily session limit (0/300)" or "Daily session limit: 12 / 300"
  const sessionLimit = text.match(
    /daily\s+(?:session|task)\s+limit\s*(?:\(|:|\s)\s*(\d{1,4})\s*(?:\/|of)\s*(\d{1,4})\s*\)?/i
  );
  if (sessionLimit) {
    const used = Number.parseInt(sessionLimit[1], 10);
    const limit = Number.parseInt(sessionLimit[2], 10);
    if (limit >= 5 && limit <= 1000 && used >= 0 && used <= limit) {
      const remaining = limit - used;
      return {
        poolId: 'jules',
        capturedAt: now.toISOString(),
        surfaceHost: 'jules.google.com',
        confidence: 'high',
        used,
        limit,
        remaining,
        secondaryUsed,
        summary: `${remaining} / ${limit} Jules daily sessions left`,
      };
    }
  }

  // Pattern 1: "12 / 300 tasks" or "12 of 300 daily tasks"
  const usedOfLimit = text.match(/\b(\d{1,4})\s*(?:\/|of)\s*(\d{1,4})\s*(?:daily\s+)?(?:tasks?|sessions?)\b/i);
  if (usedOfLimit) {
    const first = Number.parseInt(usedOfLimit[1], 10);
    const limit = Number.parseInt(usedOfLimit[2], 10);
    if (limit >= 5 && limit <= 1000 && first >= 0 && first <= limit) {
      const isRemaining = /remaining|left/i.test(
        text.slice(usedOfLimit.index ?? 0, (usedOfLimit.index ?? 0) + usedOfLimit[0].length + 24)
      );
      const used = isRemaining ? limit - first : first;
      const remaining = limit - used;
      return {
        poolId: 'jules',
        capturedAt: now.toISOString(),
        surfaceHost: 'jules.google.com',
        confidence: 'high',
        used,
        limit,
        remaining,
        secondaryUsed,
        summary: `${remaining} / ${limit} Jules daily tasks left`,
      };
    }
  }

  // Pattern 2: "288 tasks remaining today"
  const remOnly = text.match(
    /\b(\d{1,4})\s*(?:daily\s+)?(?:tasks?|sessions?)\s+(?:remaining|left)(?:\s+today)?\b/i
  );
  if (remOnly) {
    const remaining = Number.parseInt(remOnly[1], 10);
    if (remaining >= 0 && remaining <= 1000) {
      return {
        poolId: 'jules',
        capturedAt: now.toISOString(),
        surfaceHost: 'jules.google.com',
        confidence: 'medium',
        remaining,
        secondaryUsed,
        summary: `${remaining} Jules daily tasks left`,
      };
    }
  }

  return null;
}

/**
 * Extracts NotebookLM daily Audio/Video Overview quota signals from notebooklm.google.com.
 */
export function parseNotebookLmPageText(
  rawText: string,
  now: Date = new Date()
): ExtensionPoolObservation | null {
  const text = rawText.slice(0, 40_000);
  if (!text.trim()) return null;

  const tierMatch = text.match(/\bNotebookLM\s+(Plus|Ultra|Pro)\b/i);
  const tierHint = tierMatch ? `NotebookLM ${tierMatch[1]}` : undefined;

  const ratio = text.match(
    /\b(\d{1,3})\s*(?:\/|of)\s*(\d{1,3})\s*(?:daily\s+)?(?:audio|video)?\s*overviews?\b/i
  );
  if (ratio) {
    const first = Number.parseInt(ratio[1], 10);
    const limit = Number.parseInt(ratio[2], 10);
    if (limit >= 3 && limit <= 200 && first >= 0 && first <= limit) {
      const isRemaining = /remaining|left/i.test(
        text.slice(ratio.index ?? 0, (ratio.index ?? 0) + ratio[0].length + 24)
      );
      const used = isRemaining ? limit - first : first;
      return {
        poolId: 'notebooklm',
        capturedAt: now.toISOString(),
        surfaceHost: 'notebooklm.google.com',
        confidence: 'high',
        used,
        limit,
        remaining: limit - used,
        tierHint,
        summary: `${limit - used} / ${limit} NotebookLM overviews left`,
      };
    }
  }

  const remOnly = text.match(
    /\b(\d{1,3})\s*(?:audio|video)?\s*overviews?\s+(?:remaining|left)(?:\s+today)?\b/i
  );
  if (remOnly) {
    const remaining = Number.parseInt(remOnly[1], 10);
    if (remaining >= 0 && remaining <= 200) {
      return {
        poolId: 'notebooklm',
        capturedAt: now.toISOString(),
        surfaceHost: 'notebooklm.google.com',
        confidence: 'medium',
        remaining,
        tierHint,
        summary: `${remaining} NotebookLM overviews left today`,
      };
    }
  }

  return null;
}

/**
 * Extracts Claude Pro / Max 5-hour session and weekly usage percentages from
 * `claude.ai/settings/usage` or active Claude rate-limit banners (opt-in host permission).
 * Strictly reads structured usage percentages — never reads chat content or credentials.
 */
export function parseClaudeUsagePageText(
  rawText: string,
  now: Date = new Date()
): ExtensionPoolObservation | null {
  const text = rawText.slice(0, 40_000);
  if (!text.trim()) return null;

  const tierMatch = text.match(/\bClaude\s+(Max\s*(?:20x|5x)|Pro|Ultra)\b/i);
  const tierHint = tierMatch ? `Claude ${tierMatch[1].replace(/\s+/g, ' ')}` : undefined;

  // Check rate-limit wall banner first
  const hitWall =
    /(?:you(?:'|’)ve\s+reached\s+your\s+(?:session|usage|claude)\s+limit|message\s+limit\s+reached|usage\s+limit\s+reached)/i.test(
      text
    );

  let primaryRemainingPct: number | undefined;
  let weeklyRemainingPct: number | undefined;

  // Session / 5-hour window patterns ("Current session ... 38% used" or "Current session ... 62% remaining")
  const sessionUsed = text.match(
    /(?:current\s+session|5\s*-?\s*hour(?:\s+limit)?|session\s+limit)[\s\S]{0,120}?(\d{1,3})\s*%\s*used\b/i
  );
  const sessionRem = text.match(
    /(?:current\s+session|5\s*-?\s*hour(?:\s+limit)?|session\s+limit)[\s\S]{0,120}?(\d{1,3})\s*%\s*(?:remaining|left)\b/i
  );
  if (sessionUsed) {
    primaryRemainingPct = clamp(100 - Number.parseInt(sessionUsed[1], 10), 0, 100);
  } else if (sessionRem) {
    primaryRemainingPct = clamp(Number.parseInt(sessionRem[1], 10), 0, 100);
  } else if (hitWall) {
    primaryRemainingPct = 0;
  }

  // Weekly window patterns ("All models ... 22% used", "Weekly limits ... 78% remaining")
  const weeklyUsed = text.match(
    /(?:weekly\s+(?:limits?|usage)|all\s+models|7\s*-?\s*day(?:\s+limit)?)[\s\S]{0,140}?(\d{1,3})\s*%\s*used\b/i
  );
  const weeklyRem = text.match(
    /(?:weekly\s+(?:limits?|usage)|all\s+models|7\s*-?\s*day(?:\s+limit)?)[\s\S]{0,140}?(\d{1,3})\s*%\s*(?:remaining|left)\b/i
  );
  if (weeklyUsed) {
    weeklyRemainingPct = clamp(100 - Number.parseInt(weeklyUsed[1], 10), 0, 100);
  } else if (weeklyRem) {
    weeklyRemainingPct = clamp(Number.parseInt(weeklyRem[1], 10), 0, 100);
  }

  if (primaryRemainingPct === undefined && weeklyRemainingPct === undefined) {
    return null;
  }

  const exactPrimaryResetAt = parseRelativeResetIso(text, now);
  const resetHintMatch = text.match(
    /resets?\s+(?:in\s+\d+\s*(?:hr|h|hour|min|m)[^\n.]{0,20}|(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[^\n.]{0,24}|\d{1,2}:\d{2}\s*(?:AM|PM))/i
  );

  const parts: string[] = [];
  if (primaryRemainingPct !== undefined) parts.push(`${primaryRemainingPct}% 5h left`);
  if (weeklyRemainingPct !== undefined) parts.push(`${weeklyRemainingPct}% wk left`);

  return {
    poolId: 'claude-code',
    capturedAt: now.toISOString(),
    surfaceHost: 'claude.ai',
    confidence: 'high',
    primaryRemainingPct: primaryRemainingPct ?? weeklyRemainingPct,
    weeklyRemainingPct,
    exactPrimaryResetAt,
    resetHintText: resetHintMatch ? resetHintMatch[0].trim() : undefined,
    tierHint,
    summary: `Claude.ai: ${parts.join(' · ')}`,
  };
}

/**
 * Extracts OpenAI ChatGPT / Codex 5-hour and weekly usage percentages from
 * `chatgpt.com/codex/settings/usage` or rate-limit banners (opt-in host permission).
 */
export function parseChatGptUsagePageText(
  rawText: string,
  now: Date = new Date()
): ExtensionPoolObservation | null {
  const text = rawText.slice(0, 40_000);
  if (!text.trim()) return null;

  const isCodexOrUsage =
    /(?:codex|usage\s+limits?|5\s*-?\s*hour|weekly\s+usage|rate\s+limit|plan\s+usage)/i.test(text);
  if (!isCodexOrUsage) return null;

  const tierMatch = text.match(/\bChatGPT\s+(Pro|Plus|Team)\b/i);
  const tierHint = tierMatch ? `ChatGPT ${tierMatch[1]}` : undefined;

  const hitWall =
    /(?:you(?:'|’)ve\s+reached\s+(?:your\s+)?(?:codex|usage|message)\s+limit|usage\s+limit\s+reached)/i.test(
      text
    );

  let primaryRemainingPct: number | undefined;
  let weeklyRemainingPct: number | undefined;

  const fiveHrRem = text.match(
    /(?:5\s*-?\s*hour(?:\s+usage)?(?:\s+limit)?|session\s+limit)[\s\S]{0,120}?(\d{1,3})\s*%\s*(?:remaining|left)\b/i
  );
  const fiveHrUsed = text.match(
    /(?:5\s*-?\s*hour(?:\s+usage)?(?:\s+limit)?|session\s+limit)[\s\S]{0,120}?(\d{1,3})\s*%\s*used\b/i
  );
  if (fiveHrRem) {
    primaryRemainingPct = clamp(Number.parseInt(fiveHrRem[1], 10), 0, 100);
  } else if (fiveHrUsed) {
    primaryRemainingPct = clamp(100 - Number.parseInt(fiveHrUsed[1], 10), 0, 100);
  } else if (hitWall) {
    primaryRemainingPct = 0;
  }

  const wkRem = text.match(
    /(?:weekly(?:\s+usage)?(?:\s+limit)?|7\s*-?\s*day(?:\s+limit)?)[\s\S]{0,120}?(\d{1,3})\s*%\s*(?:remaining|left)\b/i
  );
  const wkUsed = text.match(
    /(?:weekly(?:\s+usage)?(?:\s+limit)?|7\s*-?\s*day(?:\s+limit)?)[\s\S]{0,120}?(\d{1,3})\s*%\s*used\b/i
  );
  if (wkRem) {
    weeklyRemainingPct = clamp(Number.parseInt(wkRem[1], 10), 0, 100);
  } else if (wkUsed) {
    weeklyRemainingPct = clamp(100 - Number.parseInt(wkUsed[1], 10), 0, 100);
  }

  if (primaryRemainingPct === undefined && weeklyRemainingPct === undefined) {
    return null;
  }

  const exactPrimaryResetAt = parseRelativeResetIso(text, now);
  const resetHintMatch = text.match(
    /resets?\s+(?:in\s+\d+\s*(?:hr|h|hour|min|m)[^\n.]{0,20}|on\s+[A-Z][a-z]{2,8}\s+\d{1,2})/i
  );

  const parts: string[] = [];
  if (primaryRemainingPct !== undefined) parts.push(`${primaryRemainingPct}% 5h left`);
  if (weeklyRemainingPct !== undefined) parts.push(`${weeklyRemainingPct}% wk left`);

  return {
    poolId: 'openai-codex',
    capturedAt: now.toISOString(),
    surfaceHost: 'chatgpt.com',
    confidence: 'high',
    primaryRemainingPct: primaryRemainingPct ?? weeklyRemainingPct,
    weeklyRemainingPct,
    exactPrimaryResetAt,
    resetHintText: resetHintMatch ? resetHintMatch[0].trim() : undefined,
    tierHint,
    summary: `ChatGPT / Codex: ${parts.join(' · ')}`,
  };
}

export function parseSurfaceText(
  hostname: string,
  rawText: string,
  now: Date = new Date()
): ExtensionPoolObservation | null {
  const host = hostname.toLowerCase();
  if (host === 'flow.google.com' || host === 'labs.google' || host.endsWith('.labs.google')) {
    return parseFlowPageText(rawText, now, host);
  }
  if (host === 'aistudio.google.com') {
    return parseAiStudioBillingPageText(rawText, now);
  }
  if (host === 'gemini.google.com') {
    return parseGeminiAppPageText(rawText, now);
  }
  if (host === 'jules.google' || host === 'jules.google.com') {
    return parseJulesPageText(rawText, now);
  }
  if (host === 'notebooklm.google.com') {
    return parseNotebookLmPageText(rawText, now);
  }
  if (host === 'claude.ai' || host.endsWith('.claude.ai')) {
    return parseClaudeUsagePageText(rawText, now);
  }
  if (host === 'chatgpt.com' || host.endsWith('.chatgpt.com')) {
    return parseChatGptUsagePageText(rawText, now);
  }
  return null;
}
