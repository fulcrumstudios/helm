import type {
  CloudMonitoringMetricSummary,
  LiveCloudMonitoringSnapshot,
} from '../types/dashboard';

interface MonitoringPoint {
  interval?: {
    startTime?: string;
    endTime?: string;
  };
  value?: {
    int64Value?: string | number;
    doubleValue?: number;
  };
}

interface MonitoringTimeSeries {
  metric?: {
    type?: string;
    labels?: Record<string, string>;
  };
  resource?: {
    type?: string;
    labels?: Record<string, string>;
  };
  points?: MonitoringPoint[];
}

interface MonitoringListResponse {
  timeSeries?: MonitoringTimeSeries[];
}

function readPointValue(pt: MonitoringPoint): number {
  if (!pt.value) return 0;
  if (pt.value.int64Value !== undefined) {
    const n = Number(pt.value.int64Value);
    return Number.isNaN(n) ? 0 : n;
  }
  if (typeof pt.value.doubleValue === 'number' && !Number.isNaN(pt.value.doubleValue)) {
    return pt.value.doubleValue;
  }
  return 0;
}

function humanizeQuotaMetric(metricKey: string): {
  label: string;
  kind: 'requests' | 'tokens' | 'quota';
  modelHint?: string;
} {
  const short = metricKey.split('/').pop() || metricKey;
  const lower = short.toLowerCase();

  let kind: 'requests' | 'tokens' | 'quota' = 'quota';
  if (lower.includes('token')) kind = 'tokens';
  else if (lower.includes('request')) kind = 'requests';

  let modelHint: string | undefined;
  if (lower.includes('image') || lower.includes('imagen') || lower.includes('banana')) {
    modelHint = 'Nano Banana 3 / Image API';
  } else if (lower.includes('video') || lower.includes('veo')) {
    modelHint = 'Veo Video API';
  } else if (lower.includes('generate_content') || lower.includes('gemini')) {
    modelHint = 'Gemini API';
  } else if (lower.includes('embed')) {
    modelHint = 'Embeddings API';
  }

  const label = short
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  return { label, kind, modelHint };
}

/**
 * Parses Google Cloud Monitoring v3 timeSeries payloads (from live REST API or `gcloud monitoring time-series list --format=json`)
 * into a clean 24h & 7d LiveCloudMonitoringSnapshot.
 */
export function parseCloudMonitoringSeries(input: {
  projectId: string;
  requestSeries: MonitoringTimeSeries[];
  quotaSeries?: MonitoringTimeSeries[];
  now?: Date;
  source?: LiveCloudMonitoringSnapshot['source'];
}): LiveCloudMonitoringSnapshot {
  const now = input.now ?? new Date();
  const cutoff24hMs = now.getTime() - 24 * 3600 * 1000;

  let geminiApiRequests24h = 0;
  let geminiApiRequests7d = 0;
  let vertexApiRequests24h = 0;
  let vertexApiRequests7d = 0;

  for (const ts of input.requestSeries) {
    const service = ts.resource?.labels?.service ?? '';
    for (const pt of ts.points ?? []) {
      const val = readPointValue(pt);
      const endMs = pt.interval?.endTime ? Date.parse(pt.interval.endTime) : now.getTime();
      const in24h = Number.isNaN(endMs) ? true : endMs >= cutoff24hMs;

      if (service === 'generativelanguage.googleapis.com' || !service) {
        geminiApiRequests7d += val;
        if (in24h) geminiApiRequests24h += val;
      } else if (service === 'aiplatform.googleapis.com') {
        vertexApiRequests7d += val;
        if (in24h) vertexApiRequests24h += val;
      }
    }
  }

  const quotaMap = new Map<string, CloudMonitoringMetricSummary>();

  for (const ts of input.quotaSeries ?? []) {
    const serviceRaw = ts.resource?.labels?.service;
    const service: CloudMonitoringMetricSummary['service'] =
      serviceRaw === 'aiplatform.googleapis.com'
        ? 'aiplatform.googleapis.com'
        : 'generativelanguage.googleapis.com';

    const metricKey =
      ts.metric?.labels?.quota_metric ||
      ts.resource?.labels?.method ||
      ts.metric?.type ||
      'unknown_quota';

    const meta = humanizeQuotaMetric(metricKey);
    const prev = quotaMap.get(metricKey) ?? {
      metricKey,
      label: meta.label,
      service,
      kind: meta.kind,
      last24hTotal: 0,
      last7dTotal: 0,
      modelHint: meta.modelHint,
    };

    for (const pt of ts.points ?? []) {
      const val = readPointValue(pt);
      const endMs = pt.interval?.endTime ? Date.parse(pt.interval.endTime) : now.getTime();
      const in24h = Number.isNaN(endMs) ? true : endMs >= cutoff24hMs;
      prev.last7dTotal += val;
      if (in24h) prev.last24hTotal += val;
    }

    quotaMap.set(metricKey, prev);
  }

  const quotaMetrics = [...quotaMap.values()]
    .map((m) => ({
      ...m,
      last24hTotal: Math.round(m.last24hTotal),
      last7dTotal: Math.round(m.last7dTotal),
    }))
    .filter((m) => m.last7dTotal > 0 || m.last24hTotal > 0)
    .sort((a, b) => b.last24hTotal - a.last24hTotal);

  return {
    projectId: input.projectId,
    syncedAt: now.toISOString(),
    geminiApiRequests24h: Math.round(geminiApiRequests24h),
    geminiApiRequests7d: Math.round(geminiApiRequests7d),
    vertexApiRequests24h: Math.round(vertexApiRequests24h),
    vertexApiRequests7d: Math.round(vertexApiRequests7d),
    quotaMetrics,
    source: input.source ?? 'oauth_live',
  };
}

/**
 * Parses JSON output pasted from `gcloud monitoring time-series list --format=json`
 * or raw Monitoring v3 `{ timeSeries: [...] }` response.
 */
export function parseGcloudMonitoringJson(
  rawText: string,
  fallbackProjectId = 'pasted-gcp-project',
  now: Date = new Date()
): LiveCloudMonitoringSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(
      'Invalid JSON. Paste the JSON output from gcloud monitoring time-series list --format=json.'
    );
  }

  let series: MonitoringTimeSeries[] = [];
  if (Array.isArray(parsed)) {
    series = parsed as MonitoringTimeSeries[];
  } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as MonitoringListResponse).timeSeries)) {
    series = (parsed as MonitoringListResponse).timeSeries ?? [];
  } else {
    throw new Error('Expected a JSON array of timeSeries or an object with a timeSeries array.');
  }

  if (series.length === 0) {
    throw new Error('The Monitoring JSON contains 0 timeSeries entries.');
  }

  const detectedProjectId =
    series[0]?.resource?.labels?.project_id || fallbackProjectId;

  const requestSeries = series.filter((s) =>
    (s.metric?.type ?? '').includes('api/request_count')
  );
  const quotaSeries = series.filter(
    (s) => !(s.metric?.type ?? '').includes('api/request_count')
  );

  return parseCloudMonitoringSeries({
    projectId: detectedProjectId,
    requestSeries,
    quotaSeries,
    now,
    source: 'gcloud_paste',
  });
}

export function buildSampleMonitoringJson(now: Date = new Date()): string {
  const recent = new Date(now.getTime() - 2 * 3600 * 1000).toISOString();
  const older = new Date(now.getTime() - 3 * 24 * 3600 * 1000).toISOString();
  return JSON.stringify(
    {
      timeSeries: [
        {
          metric: { type: 'serviceruntime.googleapis.com/api/request_count' },
          resource: {
            type: 'consumed_api',
            labels: {
              project_id: 'my-ai-studio-project',
              service: 'generativelanguage.googleapis.com',
            },
          },
          points: [
            { interval: { endTime: recent }, value: { int64Value: '286' } },
            { interval: { endTime: older }, value: { int64Value: '1490' } },
          ],
        },
        {
          metric: { type: 'serviceruntime.googleapis.com/api/request_count' },
          resource: {
            type: 'consumed_api',
            labels: {
              project_id: 'my-ai-studio-project',
              service: 'aiplatform.googleapis.com',
            },
          },
          points: [
            { interval: { endTime: recent }, value: { int64Value: '24' } },
            { interval: { endTime: older }, value: { int64Value: '112' } },
          ],
        },
        {
          metric: {
            type: 'serviceruntime.googleapis.com/quota/rate/net_usage',
            labels: {
              quota_metric: 'generativelanguage.googleapis.com/generate_images_paid_tier_requests',
            },
          },
          resource: {
            type: 'consumer_quota',
            labels: {
              project_id: 'my-ai-studio-project',
              service: 'generativelanguage.googleapis.com',
            },
          },
          points: [
            { interval: { endTime: recent }, value: { int64Value: '48' } },
            { interval: { endTime: older }, value: { int64Value: '275' } },
          ],
        },
        {
          metric: {
            type: 'serviceruntime.googleapis.com/quota/rate/net_usage',
            labels: {
              quota_metric: 'generativelanguage.googleapis.com/generate_content_paid_tier_input_token_count',
            },
          },
          resource: {
            type: 'consumer_quota',
            labels: {
              project_id: 'my-ai-studio-project',
              service: 'generativelanguage.googleapis.com',
            },
          },
          points: [
            { interval: { endTime: recent }, value: { int64Value: '1420000' } },
            { interval: { endTime: older }, value: { int64Value: '8650000' } },
          ],
        },
      ],
    },
    null,
    2
  );
}
