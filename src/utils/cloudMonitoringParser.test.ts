import { describe, expect, it } from 'vitest';
import {
  buildSampleMonitoringJson,
  parseGcloudMonitoringJson,
} from './cloudMonitoringParser';

describe('cloudMonitoringParser', () => {
  it('parses Cloud Monitoring timeSeries JSON into 24h and 7d Gemini API, Vertex, and quota totals', () => {
    const now = new Date('2026-12-09T18:00:00Z');
    const sample = buildSampleMonitoringJson(now);
    const parsed = parseGcloudMonitoringJson(sample, 'fallback', now);

    expect(parsed.projectId).toBe('my-ai-studio-project');
    expect(parsed.geminiApiRequests24h).toBe(286);
    expect(parsed.geminiApiRequests7d).toBe(286 + 1490);
    expect(parsed.vertexApiRequests24h).toBe(24);
    expect(parsed.vertexApiRequests7d).toBe(24 + 112);

    const imageMetric = parsed.quotaMetrics.find((m) =>
      m.metricKey.includes('generate_images')
    );
    expect(imageMetric).toBeDefined();
    expect(imageMetric?.last24hTotal).toBe(48);
    expect(imageMetric?.modelHint).toMatch(/Nano Banana 3/i);
  });

  it('rejects invalid or empty Monitoring JSON payloads', () => {
    expect(() => parseGcloudMonitoringJson('not json')).toThrow(/Invalid JSON/);
    expect(() => parseGcloudMonitoringJson('{"timeSeries":[]}')).toThrow(/0 timeSeries/);
  });
});
