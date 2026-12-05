// -----------------------------------------------------------------------------
// The one function that talks to the network: an HTTPS GET on node:https (or
// HTTP, for the fake YNAB of the container tests). GET only: the integration
// never writes to YNAB. Kept on node:http rather than fetch for its overall
// deadline and body limit, tested in test/http.test.js.
//
// The client takes this function as a parameter: the tests replace it with an
// in-memory YNAB (test/helpers/world.js).
// -----------------------------------------------------------------------------

import http from 'node:http';
import https from 'node:https';

// A month of a large plan (hundreds of categories) is a few hundred KB.
const MAX_BODY_BYTES = 4 * 1024 * 1024;

/**
 * @param {string} url absolute URL
 * @param {object} [options]
 * @param {Record<string, string>} [options.headers]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<{ status: number, headers: Record<string, string>, body: string }>}
 */
export function httpRequest(url, { headers = {}, timeoutMs = 15_000 } = {}) {
  const target = new URL(url);
  const isHttps = target.protocol === 'https:';
  const requestHeaders = { accept: 'application/json', ...headers };

  return new Promise((resolve, reject) => {
    const request = (isHttps ? https : http).request(
      target,
      {
        method: 'GET',
        headers: requestHeaders,
        timeout: timeoutMs,
      },
      (response) => {
        const chunks = [];
        let size = 0;
        response.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_BODY_BYTES) {
            request.destroy(new Error('Response too large'));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
        response.on('error', reject);
      },
    );
    // `timeout` is socket inactivity only: a server trickling bytes would hold
    // a cycle forever without this overall deadline.
    const deadline = setTimeout(() => {
      const error = new Error(`Timed out after ${timeoutMs} ms`);
      error.code = 'ETIMEDOUT';
      request.destroy(error);
    }, timeoutMs);
    deadline.unref?.();
    request.on('close', () => clearTimeout(deadline));
    request.on('timeout', () => {
      const error = new Error(`Timed out after ${timeoutMs} ms`);
      error.code = 'ETIMEDOUT';
      request.destroy(error);
    });
    request.on('error', reject);
    request.end();
  });
}
