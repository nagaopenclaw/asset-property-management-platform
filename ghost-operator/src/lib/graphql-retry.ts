/**
 * GraphQL call with exponential backoff retry.
 * Retries on transient network errors and 5xx responses.
 * Does NOT retry on 4xx (client errors like validation).
 */
export async function graphqlFetchWithRetry(
  endpoint: string,
  token: string,
  query: string,
  operationName: string,
  variables: Record<string, any>,
  options?: {
    maxRetries?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
  },
): Promise<any> {
  const maxRetries = options?.maxRetries ?? 3;
  const baseDelay = options?.baseDelayMs ?? 1000;
  const maxDelay = options?.maxDelayMs ?? 10000;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          operationName,
          variables,
          query,
        }),
      });

      const data = await resp.json();

      // 4xx = client error, don't retry
      if (resp.status >= 400 && resp.status < 500) {
        return data;
      }

      // 5xx or network error = retry
      if (resp.status >= 500) {
        lastError = new Error(`HTTP ${resp.status}: ${JSON.stringify(data)}`);
      } else {
        return data;
      }
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }

    if (attempt < maxRetries) {
      const delay = Math.min(baseDelay * Math.pow(2, attempt) + Math.random() * 500, maxDelay);
      console.log(`[GraphQL] Retry ${attempt + 1}/${maxRetries} after ${Math.round(delay)}ms — ${lastError?.message}`);
      await new Promise(r => setTimeout(r, delay));
    }
  }

  throw lastError ?? new Error('All retry attempts exhausted');
}
