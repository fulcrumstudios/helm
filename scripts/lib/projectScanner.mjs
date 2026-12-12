/**
 * Safe, read-only local repository signal scanner for PoolDeck Predictive Prompt Agent.
 *
 * Security boundaries:
 * - Only scans explicit allowlisted roots from `~/.pooldeck/projects-config.json` (never committed to git).
 * - Canonicalizes paths via `fs.realpath` and rejects symlinks/junctions escaping the allowlisted root.
 * - Never reads `.env*`, `.secrets`, keys, credentials, or raw transcripts.
 * - Never exposes raw local filesystem paths in returned bundles (uses opaque `prj_<sha256_8>` IDs + repo name).
 * - Extracts fast, deterministic, relationship-driven engineering & creative signals (<150ms/repo).
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const DAY_MS = 24 * 3600 * 1000;
const MAX_REPOS = 16;
const MAX_TODO_FILES = 12;
const MAX_FILE_READ_BYTES = 48 * 1024;
const MAX_DOC_READ_BYTES = 24 * 1024;
const SENSITIVE_NAME_RE = /(^\.env($|\.)|secret|credential|id_rsa|\.pem$|\.key$|token\.json)/i;
const TEST_FILE_RE = /(\.test\.|\.spec\.|__tests__|\/tests?\/)/i;
const SOURCE_FILE_RE = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|cs|svelte|vue)$/i;
const UI_FILE_RE = /(\.(tsx|jsx|css|scss|svelte|vue|html)$|components\/|pages\/|scenes\/|app\/)/i;
const DOC_FILE_RE = /(^readme\.md$|^changelog\.md$|^docs\/)/i;
const VISUAL_ASSET_RE = /(screenshot|preview|demo|video|trailer|og-image|\.(png|jpg|jpeg|webp|mp4|gif)$)/i;

function formatCommitAge(dateIso, nowMs) {
  const ts = Date.parse(dateIso || '');
  if (!Number.isFinite(ts)) return 'recently';
  const diffMin = Math.max(0, Math.round((nowMs - ts) / 60_000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  return `${diffDays}d ago`;
}

async function readSafeDocHighlights(canonicalRoot) {
  const candidates = ['NEXT.md', 'TODO.md', 'ROADMAP.md', 'README.md'];
  const bullets = [];
  for (const name of candidates) {
    const full = path.join(canonicalRoot, name);
    if (!(await isPathInsideRoot(full, canonicalRoot))) continue;
    try {
      const st = await fs.stat(full);
      if (!st.isFile() || st.size > MAX_DOC_READ_BYTES) continue;
      const text = await fs.readFile(full, 'utf8');
      const lines = text.split(/\r?\n/);
      let inNextSection = name !== 'README.md';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (/^#{1,3}\s+(next|todo|roadmap|open|decisions?|phase|upcoming)/i.test(line)) {
          inNextSection = true;
          continue;
        }
        if (/^#{1,3}\s+/.test(line) && name === 'README.md') {
          inNextSection = false;
          continue;
        }
        if (inNextSection && /^([-*]|\d+\.)\s+\[?\s?\]?\s*\S/.test(line)) {
          const clean = line
            .replace(/^([-*]|\d+\.)\s+(\[[ xX]\]\s*)?/, '')
            .replace(/\*\*/g, '')
            .trim()
            .slice(0, 140);
          if (clean.length >= 12 && !SENSITIVE_NAME_RE.test(clean)) {
            bullets.push(`${name}: ${clean}`);
            if (bullets.length >= 3) return bullets;
          }
        }
      }
    } catch {
      // ignore missing/unreadable doc
    }
  }
  return bullets;
}

export function getProjectsConfigPath() {
  const custom = process.env.POOLDECK_PROJECTS_CONFIG?.trim();
  if (custom) return path.resolve(custom);
  return path.join(os.homedir(), '.pooldeck', 'projects-config.json');
}

export function makeOpaqueProjectId(canonicalRoot) {
  const hash = crypto
    .createHash('sha256')
    .update(canonicalRoot.toLowerCase())
    .digest('hex')
    .slice(0, 8);
  return `prj_${hash}`;
}

export async function isPathInsideRoot(candidatePath, canonicalRoot) {
  try {
    const resolved = await fs.realpath(candidatePath);
    const rel = path.relative(canonicalRoot, resolved);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  } catch {
    return false;
  }
}

function runGit(cwd, args, timeoutMs = 4000, preserveLeadingSpace = false) {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['-C', cwd, ...args],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 512 * 1024 },
      (err, stdout) => {
        if (err) {
          resolve('');
          return;
        }
        const raw = stdout || '';
        resolve(preserveLeadingSpace ? raw.replace(/[\r\n]+$/, '') : raw.trim());
      }
    );
  });
}

function sanitizeRelativeFile(raw) {
  return String(raw || '')
    .replace(/\\/g, '/')
    .replace(/^"+|"+$/g, '')
    .slice(0, 140);
}

async function readSafePackageMeta(canonicalRoot) {
  const pkgPath = path.join(canonicalRoot, 'package.json');
  if (!(await isPathInsideRoot(pkgPath, canonicalRoot))) return null;
  try {
    const raw = await fs.readFile(pkgPath, 'utf8');
    const parsed = JSON.parse(raw);
    const deps = {
      ...(parsed.dependencies || {}),
      ...(parsed.devDependencies || {}),
    };
    const depNames = Object.keys(deps);
    const isWebOrGame = depNames.some((d) =>
      /^(react|vite|next|astro|svelte|vue|three|phaser|pixi|remotion|tailwindcss|@cloudflare\/workers-types|wrangler|hono)$/i.test(
        d
      )
    );
    return {
      name: typeof parsed.name === 'string' ? parsed.name.slice(0, 80) : null,
      hasTestScript: Boolean(parsed.scripts?.test || parsed.scripts?.['test:run']),
      isWebOrGame,
      homepage:
        typeof parsed.homepage === 'string' && /^https?:\/\//i.test(parsed.homepage)
          ? parsed.homepage.slice(0, 200)
          : null,
    };
  } catch {
    return null;
  }
}

async function countRecentTodos(canonicalRoot, relFiles) {
  const todoHits = [];
  for (const rel of relFiles.slice(0, MAX_TODO_FILES)) {
    const base = path.basename(rel);
    if (SENSITIVE_NAME_RE.test(base) || !SOURCE_FILE_RE.test(rel)) continue;
    const full = path.join(canonicalRoot, rel);
    if (!(await isPathInsideRoot(full, canonicalRoot))) continue;
    try {
      const st = await fs.stat(full);
      if (!st.isFile() || st.size > MAX_FILE_READ_BYTES) continue;
      const text = await fs.readFile(full, 'utf8');
      const matches = text.match(/(?:\/\/|#|\/\*|\*|--)\s*\b(TODO|FIXME|HACK|XXX)\b(?::|\s)/g);
      if (matches && matches.length > 0) {
        todoHits.push({ file: rel, count: matches.length });
      }
    } catch {
      // Skip unreadable file
    }
  }
  return todoHits;
}

export async function scanSingleLocalRepo(rawRoot, nowMs = Date.now()) {
  let canonicalRoot;
  try {
    canonicalRoot = await fs.realpath(rawRoot);
  } catch {
    return null;
  }

  // Must be an actual directory (and ideally a git repo)
  try {
    const st = await fs.stat(canonicalRoot);
    if (!st.isDirectory()) return null;
  } catch {
    return null;
  }

  const repoName = path.basename(canonicalRoot);
  const projectId = makeOpaqueProjectId(canonicalRoot);
  const pkgMeta = await readSafePackageMeta(canonicalRoot);

  // Check git metadata safely
  const isGit = (await runGit(canonicalRoot, ['rev-parse', '--is-inside-work-tree'])) === 'true';
  const signals = [];
  let lastCommitAt = null;
  let recentCommitCount7d = 0;
  let recentSourceFiles = [];
  let recentAllFiles = [];
  let hasVisualAssets = false;
  let language = pkgMeta?.isWebOrGame ? 'TypeScript / Web' : null;
  let activeBranch = null;
  let recentCommits = [];
  let dirtyFiles = [];
  let hottestSubsystemName = null;
  let staleBranchEntry = null;
  let todoHits = [];

  if (isGit) {
    // 1. Recent commits with changed files (last 10 commits)
    const logOut = await runGit(canonicalRoot, [
      'log',
      '-n',
      '10',
      '--date=iso-strict',
      '--pretty=format:__COMMIT__%H|%cI|%s',
      '--name-only',
    ]);

    const commits = [];
    let current = null;
    for (const line of logOut.split(/\r?\n/)) {
      if (line.startsWith('__COMMIT__')) {
        if (current) commits.push(current);
        const [hash, dateIso, ...subjParts] = line.slice('__COMMIT__'.length).split('|');
        current = { hash, dateIso, subject: subjParts.join('|').slice(0, 120), files: [] };
      } else if (current && line.trim()) {
        const clean = sanitizeRelativeFile(line.trim());
        if (!SENSITIVE_NAME_RE.test(path.basename(clean))) {
          current.files.push(clean);
        }
      }
    }
    if (current) commits.push(current);

    if (commits.length > 0) {
      lastCommitAt = commits[0].dateIso || null;
      recentCommits = commits.slice(0, 3).map((c) => ({
        subject: c.subject || '(no commit message)',
        ageLabel: formatCommitAge(c.dateIso, nowMs),
      }));
      const sevenDaysAgo = nowMs - 7 * DAY_MS;
      recentCommitCount7d = commits.filter((c) => Date.parse(c.dateIso) >= sevenDaysAgo).length;

      const top5 = commits.slice(0, 5);
      const top5Files = Array.from(new Set(top5.flatMap((c) => c.files)));
      recentAllFiles = top5Files;
      recentSourceFiles = top5Files.filter((f) => SOURCE_FILE_RE.test(f) && !TEST_FILE_RE.test(f));
      const recentTestFiles = top5Files.filter((f) => TEST_FILE_RE.test(f));
      const recentUiFiles = top5Files.filter((f) => UI_FILE_RE.test(f));
      const recentDocFiles = top5Files.filter((f) => DOC_FILE_RE.test(f));
      const recentVisualFiles = top5Files.filter((f) => VISUAL_ASSET_RE.test(f));
      hasVisualAssets = recentVisualFiles.length > 0;

      // Infer primary language quickly from extensions if not already set
      if (!language) {
        if (top5Files.some((f) => /\.tsx?$/i.test(f))) language = 'TypeScript';
        else if (top5Files.some((f) => /\.py$/i.test(f))) language = 'Python';
        else if (top5Files.some((f) => /\.mjs$|\.js$/i.test(f))) language = 'JavaScript';
        else if (top5Files.some((f) => /\.go$/i.test(f))) language = 'Go';
      }

      // Signal A: Production files changed without corresponding tests (HIGH confidence relationship)
      if (recentSourceFiles.length >= 2 && recentTestFiles.length === 0) {
        signals.push({
          kind: 'code_without_tests',
          summary: `${recentSourceFiles.length} source files changed across recent commits with 0 test files updated alongside them.`,
          confidence: 'high',
          files: recentSourceFiles.slice(0, 5),
          metricValue: recentSourceFiles.length,
        });
      }

      // Signal B: Subsystem concentration -> independent fresh-perspective review
      const dirCounts = new Map();
      for (const f of recentSourceFiles) {
        const parts = f.split('/');
        const key = parts.length >= 2 ? `${parts[0]}/${parts[1]}` : parts[0];
        dirCounts.set(key, (dirCounts.get(key) || 0) + 1);
      }
      const hottestSubsystem = Array.from(dirCounts.entries()).sort((a, b) => b[1] - a[1])[0];
      if (hottestSubsystem && hottestSubsystem[1] >= 3) {
        hottestSubsystemName = hottestSubsystem[0];
        signals.push({
          kind: 'subsystem_concentration',
          summary: `Recent work concentrated in ${hottestSubsystem[0]} (${hottestSubsystem[1]} files across recent commits) — high value for a fresh-perspective audit.`,
          confidence: 'high',
          files: recentSourceFiles.filter((f) => f.startsWith(hottestSubsystem[0])).slice(0, 5),
          metricValue: hottestSubsystem[1],
        });
      }

      // Signal C: Interface / feature changes without docs catch-up
      if (recentSourceFiles.length >= 3 && recentDocFiles.length === 0) {
        signals.push({
          kind: 'interface_docs_drift',
          summary: `${recentSourceFiles.length} code files updated in the last 5 commits while README/docs stayed untouched.`,
          confidence: 'medium',
          files: recentSourceFiles.slice(0, 4),
          metricValue: recentSourceFiles.length,
        });
      }

      // Signal D: Public-facing web/game UI changes -> Flow video/visual pack or UX polish
      if ((pkgMeta?.isWebOrGame || recentUiFiles.length >= 2) && recentUiFiles.length >= 1) {
        signals.push({
          kind: 'visual_flow_opportunity',
          summary: hasVisualAssets
            ? `UI & visual assets actively evolving (${recentUiFiles.length} UI files changed) — ready for a Flow Veo showcase clip or Nano Banana polish pass.`
            : `${recentUiFiles.length} UI files updated without refreshed screenshots/demo media — strong match for Google Flow visuals or responsive UX polish.`,
          confidence: recentUiFiles.length >= 2 ? 'high' : 'medium',
          files: recentUiFiles.slice(0, 4),
          metricValue: recentUiFiles.length,
        });
      }
    }

    // 2. Dirty working tree check (only file count + sanitized basenames)
    const statusOut = await runGit(canonicalRoot, ['status', '--porcelain'], 4000, true);
    dirtyFiles = statusOut
      ? statusOut
          .split(/\r?\n/)
          .filter(Boolean)
          .map((l) => sanitizeRelativeFile(l.slice(3)))
          .filter((f) => !SENSITIVE_NAME_RE.test(path.basename(f)))
      : [];
    if (dirtyFiles.length >= 2) {
      signals.push({
        kind: 'dirty_working_tree',
        summary: `${dirtyFiles.length} uncommitted local file changes waiting to be verified, cleaned up, or committed.`,
        confidence: 'medium',
        files: dirtyFiles.slice(0, 5),
        metricValue: dirtyFiles.length,
      });
    }

    // 3. Stale unmerged WIP branches (>= 10 days inactive)
    const currentBranch = await runGit(canonicalRoot, ['branch', '--show-current']);
    activeBranch = currentBranch || null;
    const branchOut = await runGit(canonicalRoot, [
      'for-each-ref',
      '--sort=-committerdate',
      '--format=%(refname:short)|%(committerdate:iso-strict)',
      'refs/heads',
    ]);
    for (const line of branchOut.split(/\r?\n/)) {
      if (!line.includes('|')) continue;
      const [bName, bIso] = line.split('|');
      if (!bName || bName === 'main' || bName === 'master' || bName === currentBranch) continue;
      const ageDays = Math.floor((nowMs - Date.parse(bIso)) / DAY_MS);
      if (ageDays >= 10 && ageDays <= 180) {
        staleBranchEntry = { branch: bName.slice(0, 64), ageDays };
        signals.push({
          kind: 'stale_wip_branch',
          summary: `Branch "${bName}" has been sitting idle for ${ageDays} days — assess whether to finish, cherry-pick, or clean up.`,
          confidence: 'medium',
          branch: bName.slice(0, 64),
          daysSinceChange: ageDays,
        });
        break; // Surface top 1 stale branch per repo to stay calm
      }
    }

    // 4. Scoped TODO/FIXME hotspots inside recently modified files only
    todoHits = await countRecentTodos(canonicalRoot, recentSourceFiles);
    const totalTodos = todoHits.reduce((acc, t) => acc + t.count, 0);
    if (totalTodos >= 2) {
      signals.push({
        kind: 'todo_hotspot',
        summary: `${totalTodos} TODO/FIXME markers inside recently modified files (${todoHits
          .slice(0, 3)
          .map((t) => `${t.file} (${t.count})`)
          .join(', ')}).`,
        confidence: 'medium',
        files: todoHits.slice(0, 4).map((t) => t.file),
        metricValue: totalTodos,
      });
    }

    // 5. Recent release polish signal if latest commit is fresh (< 5d) and project is web/public
    if (lastCommitAt && nowMs - Date.parse(lastCommitAt) <= 5 * DAY_MS && signals.length === 0) {
      signals.push({
        kind: 'recent_release_polish',
        summary: `Active development within the last 5 days (${recentCommitCount7d} commit${recentCommitCount7d === 1 ? '' : 's'} this week) — ready for finishing touches or launch assets.`,
        confidence: 'low',
        files: recentAllFiles.slice(0, 4),
        metricValue: recentCommitCount7d,
      });
    }
  }

  const docHighlights = await readSafeDocHighlights(canonicalRoot);
  const isPublicFacing = Boolean(
    pkgMeta?.isWebOrGame ||
      pkgMeta?.homepage ||
      /site|studio|pulse|dashboard|public|tactics|dota/i.test(repoName)
  );

  // Build grounded Handoff Brief (Where It Left Off + Key Points + Open Decisions)
  const latestCommit = recentCommits[0];
  const whereLeftOff = latestCommit
    ? `On branch "${activeBranch || 'main'}" — last commit ${latestCommit.ageLabel}: "${latestCommit.subject}".${
        dirtyFiles.length > 0
          ? ` ${dirtyFiles.length} uncommitted local file${dirtyFiles.length === 1 ? '' : 's'} still in progress.`
          : ` Working tree is clean (${recentCommitCount7d} commit${recentCommitCount7d === 1 ? '' : 's'} in last 7d).`
      }`
    : dirtyFiles.length > 0
      ? `Local workspace has ${dirtyFiles.length} uncommitted file${dirtyFiles.length === 1 ? '' : 's'} awaiting a checkpoint commit.`
      : `Local ${language || 'project'} workspace scanned cleanly with no recent git history.`;

  const keyPoints = [];
  if (language) keyPoints.push(`Primary stack: ${language}${pkgMeta?.hasTestScript ? ' (test runner configured)' : ''}.`);
  if (hottestSubsystemName) keyPoints.push(`Recent engineering focus clustered in ${hottestSubsystemName}.`);
  if (pkgMeta?.homepage) keyPoints.push(`Live URL: ${pkgMeta.homepage}`);
  for (const bullet of docHighlights.slice(0, 2)) {
    keyPoints.push(bullet);
  }
  if (keyPoints.length === 0 && recentAllFiles.length > 0) {
    keyPoints.push(`Recently touched files: ${recentAllFiles.slice(0, 4).join(', ')}.`);
  }

  const openDecisions = [];
  if (dirtyFiles.length >= 2) {
    openDecisions.push({
      id: 'dec-dirty-tree',
      question: `Commit, split, or discard ${dirtyFiles.length} uncommitted local edits?`,
      context: `Modified: ${dirtyFiles.slice(0, 3).join(', ')}`,
      optionsHint: 'Commit checkpoint / Isolate on feature branch / Revert experiments',
    });
  }
  if (staleBranchEntry) {
    openDecisions.push({
      id: `dec-branch-${staleBranchEntry.branch.replace(/[^a-z0-9]/gi, '_').slice(0, 20)}`,
      question: `Finish, cherry-pick, or archive idle branch "${staleBranchEntry.branch}" (${staleBranchEntry.ageDays}d old)?`,
      optionsHint: 'Merge forward / Cherry-pick best commits / Delete stale branch',
    });
  }
  if (signals.some((s) => s.kind === 'code_without_tests')) {
    openDecisions.push({
      id: 'dec-test-coverage',
      question: `Lock down regression tests for ${recentSourceFiles.slice(0, 2).join(', ')} before next feature?`,
      optionsHint: 'Add unit tests now (Codex/Gemini) / Defer behind feature flag',
    });
  }
  if (todoHits.length > 0) {
    openDecisions.push({
      id: 'dec-todo-cleanup',
      question: `Resolve ${todoHits.reduce((a, b) => a + b.count, 0)} TODO/FIXME markers in ${todoHits[0].file} now or convert to tracked tasks?`,
      optionsHint: 'Quick cleanup pass / Track as roadmap items',
    });
  }
  if (isPublicFacing && openDecisions.length < 3) {
    openDecisions.push({
      id: 'dec-launch-visuals',
      question: `Prioritize public polish (README/demo visuals via Flow) or next core engineering milestone?`,
      optionsHint: 'Cut showcase media / Ship next feature / Fresh-eyes UX pass',
    });
  }
  if (openDecisions.length === 0) {
    openDecisions.push({
      id: 'dec-next-milestone',
      question: `What is the single highest-leverage milestone to push next on ${repoName}?`,
      optionsHint: 'Ship new capability / Cross-lab audit / Cleanup & polish',
    });
  }

  return {
    projectId,
    name: repoName,
    source: 'local_git',
    language,
    homepage: pkgMeta?.homepage || null,
    htmlUrl: null,
    isPublicFacing,
    lastCommitAt,
    lastActiveAgent: 'unknown',
    recentCommitCount7d,
    signals,
    handoffBrief: {
      whereLeftOff,
      activeBranch,
      lastCommitSubject: latestCommit?.subject || null,
      recentCommits,
      dirtyFilesPreview: dirtyFiles.slice(0, 6),
      keyPoints: keyPoints.slice(0, 4),
      openDecisions: openDecisions.slice(0, 4),
    },
    scannedAt: new Date(nowMs).toISOString(),
  };
}

export async function loadAllowlistedProjectRoots(configPath = getProjectsConfigPath()) {
  try {
    const raw = await fs.readFile(configPath, 'utf8');
    const parsed = JSON.parse(raw);
    const roots = Array.isArray(parsed?.roots)
      ? parsed.roots.filter((r) => typeof r === 'string' && r.trim().length > 0)
      : [];
    return roots.slice(0, MAX_REPOS);
  } catch {
    return [];
  }
}

export async function scanAllowlistedLocalProjects({
  configPath = getProjectsConfigPath(),
  rootsOverride = null,
  nowMs = Date.now(),
} = {}) {
  const roots = Array.isArray(rootsOverride)
    ? rootsOverride.slice(0, MAX_REPOS)
    : await loadAllowlistedProjectRoots(configPath);

  if (roots.length === 0) {
    return {
      configPath,
      configuredCount: 0,
      projects: [],
    };
  }

  const results = await Promise.all(roots.map((r) => scanSingleLocalRepo(r, nowMs)));
  const projects = results
    .filter(Boolean)
    .sort((a, b) => (Date.parse(b.lastCommitAt || 0) || 0) - (Date.parse(a.lastCommitAt || 0) || 0));

  return {
    configPath,
    configuredCount: roots.length,
    projects,
  };
}
