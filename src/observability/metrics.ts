import { Pool } from 'pg';

export interface QueueCountable {
  getJobCounts(...types: string[]): Promise<Record<string, number>>;
}

class MetricsRegistry {
  public bookingSuccessTotal = 0;
  public bookingFailureTotal = 0;

  recordBookingSuccess(): void {
    this.bookingSuccessTotal += 1;
  }

  recordBookingFailure(): void {
    this.bookingFailureTotal += 1;
  }

  getDatabasePoolStats(dbPool: Pool) {
    return {
      totalCount: dbPool.totalCount,
      idleCount: dbPool.idleCount,
      waitingCount: dbPool.waitingCount,
    };
  }

  async getQueueMetrics(queues: Record<string, QueueCountable>) {
    const result: Record<string, { waiting: number; failed: number }> = {};
    for (const [name, queue] of Object.entries(queues)) {
      const counts = await queue.getJobCounts('waiting', 'failed');
      result[name] = {
        waiting: counts.waiting ?? 0,
        failed: counts.failed ?? 0,
      };
    }
    return result;
  }
}

export const metrics = new MetricsRegistry();
