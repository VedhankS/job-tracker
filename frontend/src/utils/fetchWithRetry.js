const RETRYABLE_STATUSES = new Set([502, 503, 504]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export async function fetchWithRetry(
  url,
  options = {},
  { timeoutMs = 90000, retries = 2, backoffMs = 2000 } = {}
) {
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt++){
    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, { ...options, signal: controller.signal, });
      clearTimeout(timerId);

      if (RETRYABLE_STATUSES.has(response.status) && attempt < retries) {
        await sleep(backoffMs * 2 ** attempt);
        continue;
      }
      return response;
    } catch (err) {
      clearTimeout(timerId);
      lastError = err.name === 'AbortError'
        ? new Error('Request timed out whiel waiting for sever to wake up.')
        : err;
      if (attempt < retries) {
        await sleep(backoffMs * 2 ** attempt);
        continue;
      }
    }
  }
  throw lastError;
}
