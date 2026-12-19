import { BrowserWorkerDispatcher } from '../browser-worker/worker-dispatcher.js';
import { GatewayMetricsSnapshot } from '../shared/mcp-protocol-types.js';

export class MetricsRegistry {
  private readonly startedAt = Date.now();
  private totalRequests = 0;
  private toolCallsTotal = 0;
  private toolCallsFailed = 0;
  private authFailures = 0;
  private ssrfBlockedCount = 0;

  incrementRequests(): void {
    this.totalRequests += 1;
  }

  incrementToolCall(success: boolean): void {
    this.toolCallsTotal += 1;
    if (!success) this.toolCallsFailed += 1;
  }

  incrementAuthFailure(): void {
    this.authFailures += 1;
  }

  incrementSsrfBlocked(): void {
    this.ssrfBlockedCount += 1;
  }

  snapshot(dispatcher: BrowserWorkerDispatcher): GatewayMetricsSnapshot {
    const mem = process.memoryUsage();
    const storeStats = dispatcher.store.getStats();
    const chromium = dispatcher.store.chromium.status();
    return {
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      totalRequests: this.totalRequests,
      toolCallsTotal: this.toolCallsTotal,
      toolCallsFailed: this.toolCallsFailed,
      authFailures: this.authFailures,
      ssrfBlockedCount: this.ssrfBlockedCount,
      activeSessions: storeStats.activeSessions,
      activeTabs: storeStats.activeTabs,
      activeTasks: storeStats.activeTasks,
      memoryRssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      memoryHeapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
      chromiumRssMb: chromium.rssMb,
      chromium: {
        state: chromium.state,
        version: chromium.version,
        launches: chromium.launches,
        lastError: chromium.lastError,
      },
      workerStatus: chromium.state === 'failed' ? 'degraded' : 'healthy',
    };
  }
}
