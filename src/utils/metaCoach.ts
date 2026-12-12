import type {
  DismissReasonId,
  ExecutionTargetId,
  MetaCoachPatchProposal,
  MetaCoachReport,
  PlaybookPolicyState,
  PromptArchetypeId,
  PromptOutcomeEvent,
} from '../types/dashboard';

const MIN_EXPLORATION_RATE = 0.2;
const MAX_STEP_DELTA = 0.1;

export function createDefaultPlaybookPolicy(nowIso: string = new Date().toISOString()): PlaybookPolicyState {
  return {
    version: 1,
    updatedAt: nowIso,
    explorationRate: MIN_EXPLORATION_RATE,
    archetypeWeights: {},
    agentWeights: {},
    projectArchetypeMultipliers: {},
    mutedProjectIds: [],
    cooldownUntilByFingerprint: {},
    activeMetaRules: [
      'Always anchor prompts to concrete changed files, commits, or live URLs — never output generic advice.',
      'Prefer cross-lab fresh-perspective reviews (e.g. Codex GPT-6.3-Astra auditing Gemini/Claude subsystems) when one subsystem has >=3 recent commits.',
      'Only pitch Google Flow video/visual tasks on public-facing web/game projects with abundant monthly Flow credits.',
      'Reserve at least 20% of top cards for exploration (revisiting an older project, finishing touches, or creative Flow ideas).',
    ],
  };
}

function clampWeight(v: number): number {
  return Math.round(Math.max(0.5, Math.min(1.5, v)) * 100) / 100;
}

/**
 * Browser-side mirror of Skill #2 (`pooldeck-prompt-meta`) so GitHub Pages users
 * get full bounded self-improvement even without running the local bridge.
 */
export function runBrowserMetaCoachAnalysis(
  events: PromptOutcomeEvent[] | undefined,
  currentPolicy: PlaybookPolicyState | undefined,
  now: Date = new Date()
): MetaCoachReport {
  const list = Array.isArray(events) ? events : [];
  const policy = { ...createDefaultPlaybookPolicy(now.toISOString()), ...(currentPolicy || {}) };
  const nowMs = now.getTime();
  const sevenDaysAgo = nowMs - 7 * 24 * 3600 * 1000;

  const sessionBuckets = new Set<number>();
  const dismissReasonCounts: Record<DismissReasonId, number> = {
    too_generic: 0,
    wrong_agent: 0,
    already_done: 0,
    bad_timing: 0,
    not_relevant: 0,
  };

  let completedLast7d = 0;
  let copiedCount = 0;
  let completedCount = 0;
  let dismissedCount = 0;
  let expiringPoolMovesCompleted = 0;

  const byArchetype = new Map<
    PromptArchetypeId,
    { total: number; copied: number; completed: number; dismissed: number; tooGeneric: number }
  >();
  const byAgent = new Map<
    ExecutionTargetId,
    { total: number; completed: number; wrongAgent: number; dismissed: number }
  >();

  for (const evt of list) {
    const ts = Date.parse(evt.at) || nowMs;
    sessionBuckets.add(Math.floor(ts / (30 * 60 * 1000)));

    if (!byArchetype.has(evt.archetype)) {
      byArchetype.set(evt.archetype, { total: 0, copied: 0, completed: 0, dismissed: 0, tooGeneric: 0 });
    }
    if (!byAgent.has(evt.targetAgent)) {
      byAgent.set(evt.targetAgent, { total: 0, completed: 0, wrongAgent: 0, dismissed: 0 });
    }
    const aStat = byArchetype.get(evt.archetype)!;
    const agStat = byAgent.get(evt.targetAgent)!;
    aStat.total += 1;
    agStat.total += 1;

    if (evt.event === 'copied' || evt.event === 'launched') {
      copiedCount += 1;
      aStat.copied += 1;
    } else if (evt.event === 'completed') {
      completedCount += 1;
      aStat.completed += 1;
      agStat.completed += 1;
      if (ts >= sevenDaysAgo) completedLast7d += 1;
      if (
        evt.targetPoolId === 'google-flow' ||
        evt.targetPoolId === 'openai-codex' ||
        evt.targetPoolId === 'antigravity-partner'
      ) {
        expiringPoolMovesCompleted += 1;
      }
    } else if (evt.event === 'dismissed') {
      dismissedCount += 1;
      aStat.dismissed += 1;
      agStat.dismissed += 1;
      if (evt.reason && evt.reason in dismissReasonCounts) {
        dismissReasonCounts[evt.reason] += 1;
      }
      if (evt.reason === 'too_generic') aStat.tooGeneric += 1;
      if (evt.reason === 'wrong_agent') agStat.wrongAgent += 1;
    }
  }

  const sessionsObserved = sessionBuckets.size;
  const meetsMinimumEvidence = list.length >= 10 && sessionsObserved >= 3;
  const proposals: MetaCoachPatchProposal[] = [];

  for (const [arch, st] of byArchetype.entries()) {
    const actionable = st.completed + st.dismissed;
    if (actionable < 2) continue;
    const curW = policy.archetypeWeights?.[arch] ?? 1.0;
    const completionRate = st.completed / actionable;
    const dismissRate = st.dismissed / actionable;
    const meetsGate = st.total >= 5 && sessionsObserved >= 3;

    if (completionRate >= 0.65 && curW < 1.45) {
      proposals.push({
        id: `patch-arch-up-${arch}`,
        scope: 'global',
        scopeLabel: 'Global Playbook',
        kind: 'archetype_weight',
        key: arch,
        fromValue: curW,
        toValue: clampWeight(curW + MAX_STEP_DELTA),
        reason: `Strong completion rate (${st.completed}/${actionable} completed) — boost ${arch} cards by +10%.`,
        sampleSize: st.total,
        meetsSampleGate: meetsGate,
        confidence: meetsGate ? 'high' : 'early',
      });
    } else if (dismissRate >= 0.65 && curW > 0.55) {
      proposals.push({
        id: `patch-arch-down-${arch}`,
        scope: 'global',
        scopeLabel: 'Global Playbook',
        kind: 'archetype_weight',
        key: arch,
        fromValue: curW,
        toValue: clampWeight(curW - MAX_STEP_DELTA),
        reason:
          st.tooGeneric >= 2
            ? `Dismissed ${st.dismissed}/${actionable} times (${st.tooGeneric} "too generic") — tighten weight by -10%.`
            : `Dismissed ${st.dismissed}/${actionable} times — lower ${arch} priority by -10%.`,
        sampleSize: st.total,
        meetsSampleGate: meetsGate,
        confidence: meetsGate ? 'high' : 'early',
      });
    }
  }

  for (const [agent, st] of byAgent.entries()) {
    if (st.wrongAgent >= 2) {
      const curW = policy.agentWeights?.[agent] ?? 1.0;
      if (curW > 0.55) {
        const meetsGate = st.total >= 5 && sessionsObserved >= 3;
        proposals.push({
          id: `patch-agent-down-${agent}`,
          scope: 'global',
          scopeLabel: 'Agent Routing',
          kind: 'agent_weight',
          key: agent,
          fromValue: curW,
          toValue: clampWeight(curW - MAX_STEP_DELTA),
          reason: `Marked "wrong agent" ${st.wrongAgent} times — reduce ${agent} routing preference by -10%.`,
          sampleSize: st.total,
          meetsSampleGate: meetsGate,
          confidence: meetsGate ? 'high' : 'early',
        });
      }
    }
  }

  const copyToDoneRatePct =
    copiedCount > 0 ? Math.min(100, Math.round((completedCount / copiedCount) * 100)) : 0;

  const headline =
    completedCount > 0
      ? `${completedLast7d} prompt move${completedLast7d === 1 ? '' : 's'} completed this week (${copyToDoneRatePct}% copy→done) · ${proposals.length} reviewable policy patch${proposals.length === 1 ? '' : 'es'}.`
      : list.length > 0
        ? `${list.length} interaction${list.length === 1 ? '' : 's'} logged — mark moves Done or Dismiss with a reason to generate surgical tuning patches.`
        : 'Outcome ledger ready — act on Next Moves cards to start teaching your personalized Meta Coach.';

  return {
    generatedAt: now.toISOString(),
    policyVersion: policy.version,
    totalEvents: list.length,
    sessionsObserved,
    completedLast7d,
    copiedCount,
    completedCount,
    dismissedCount,
    copyToDoneRatePct,
    expiringPoolMovesCompleted,
    dismissReasonCounts,
    proposals,
    headline,
    meetsMinimumEvidence,
  };
}

export function applyBoundedPolicyPatch(
  currentPolicy: PlaybookPolicyState | undefined,
  proposal: MetaCoachPatchProposal,
  now: Date = new Date()
): PlaybookPolicyState {
  const base = { ...createDefaultPlaybookPolicy(now.toISOString()), ...(currentPolicy || {}) };
  const next: PlaybookPolicyState = {
    ...base,
    version: base.version + 1,
    updatedAt: now.toISOString(),
    explorationRate: Math.max(MIN_EXPLORATION_RATE, base.explorationRate || MIN_EXPLORATION_RATE),
    archetypeWeights: { ...base.archetypeWeights },
    agentWeights: { ...base.agentWeights },
    projectArchetypeMultipliers: { ...base.projectArchetypeMultipliers },
    mutedProjectIds: [...(base.mutedProjectIds || [])],
    cooldownUntilByFingerprint: { ...(base.cooldownUntilByFingerprint || {}) },
    activeMetaRules: [...(base.activeMetaRules || [])],
  };

  if (proposal.kind === 'archetype_weight' && typeof proposal.toValue === 'number') {
    const key = proposal.key as PromptArchetypeId;
    const prev = next.archetypeWeights[key] ?? 1.0;
    const bounded = clampWeight(
      prev + Math.max(-MAX_STEP_DELTA, Math.min(MAX_STEP_DELTA, proposal.toValue - prev))
    );
    next.archetypeWeights[key] = bounded;
  } else if (proposal.kind === 'agent_weight' && typeof proposal.toValue === 'number') {
    const key = proposal.key as ExecutionTargetId;
    const prev = next.agentWeights[key] ?? 1.0;
    const bounded = clampWeight(
      prev + Math.max(-MAX_STEP_DELTA, Math.min(MAX_STEP_DELTA, proposal.toValue - prev))
    );
    next.agentWeights[key] = bounded;
  } else if (proposal.kind === 'meta_rule' && proposal.ruleText) {
    if (!next.activeMetaRules.includes(proposal.ruleText)) {
      next.activeMetaRules = [...next.activeMetaRules.slice(-7), proposal.ruleText.slice(0, 220)];
    }
  }

  return next;
}
