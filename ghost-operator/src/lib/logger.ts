export type LogLevel = 'info' | 'warn' | 'error';

export type LogEntry = {
  timestamp: string;
  level: LogLevel;
  message: string;
};

export type JobLogger = {
  log: (level: LogLevel, message: string) => void;
  getLogs: () => LogEntry[];
};

/**
 * Create an in-memory logger for a single job.
 * Logs are collected and returned with the job result.
 */
export function createJobLogger(jobId: string): JobLogger {
  const logs: LogEntry[] = [];

  return {
    log(level: LogLevel, message: string) {
      const entry: LogEntry = {
        timestamp: new Date().toISOString(),
        level,
        message: `[${jobId.slice(0, 8)}] ${message}`,
      };
      logs.push(entry);

      // Also print to stdout for server-side observability
      const tag = level === 'error' ? 'ERR' : level === 'warn' ? 'WRN' : 'INF';
      console.log(`  [${tag}] ${entry.message}`);
    },
    getLogs() {
      return [...logs];
    },
  };
}
