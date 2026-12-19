import { test, expect } from '@playwright/test';
import { fileUrl, recordLeaks } from './support';

// A made-up address: ".invalid" never resolves. It is not meant to be reached, and it cannot be:
// the route below answers for every http(s) request, so nothing leaves the machine even if the
// policy did not hold.
const PROBE_URL = 'https://probe.invalid/ping';

// The specs look for the violations that the browser prints (POLICY_MESSAGE in support.ts), so this
// test also shows that the pattern matches what Chromium prints.

test('the built page carries a CSP that the browser enforces, so nothing can leave it', async ({
  page,
}) => {
  const { requests, policyMessages } = recordLeaks(page);
  // A request that is not stopped by the policy gets as far as this route, and gets an answer.
  const answered: string[] = [];
  await page.route(/^https?:/, (route) => {
    answered.push(route.request().url());
    return route.fulfill({ status: 200, body: 'reached' });
  });

  await page.goto(fileUrl);
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
    'content',
    /connect-src 'none'/,
  );

  const settled = await page.evaluate(
    (url) => fetch(url).then(() => 'answered', () => 'rejected'),
    PROBE_URL,
  );
  expect(settled, 'the fetch was let through').toBe('rejected');
  // The browser reports the block to the console a moment later.
  await expect.poll(() => policyMessages.length).toBeGreaterThan(0);
  // The policy stops the request before the network: Playwright sees no request, and the route is
  // not reached.
  expect(answered).toEqual([]);
  expect(requests).toEqual([]);
});

test('the policy also stops an image, a style, a script, a frame, and a fetch from a worker', async ({
  page,
}) => {
  // A loosened img-src, style-src or script-src, or a policy without default-src 'none', would let
  // one of these through to the route; so would a worker that did not take the page's policy, as
  // the generator's worker, started from a blob, does.
  const answered: string[] = [];
  await page.route(/^https?:/, (route) => {
    answered.push(route.request().url());
    return route.fulfill({ status: 200, body: '' });
  });
  await page.goto(fileUrl);

  const settled = await page.evaluate(async (base) => {
    /** Puts the element in the page and waits until it has loaded or failed. */
    const attach = (element: HTMLElement) =>
      new Promise<string>((resolve) => {
        element.addEventListener('load', () => resolve('load'));
        element.addEventListener('error', () => resolve('error'));
        document.body.append(element);
      });
    const image = Object.assign(document.createElement('img'), { src: `${base}/image.png` });
    const style = Object.assign(document.createElement('link'), {
      rel: 'stylesheet',
      href: `${base}/style.css`,
    });
    const script = Object.assign(document.createElement('script'), { src: `${base}/script.js` });
    const frame = Object.assign(document.createElement('iframe'), { src: `${base}/frame.html` });
    const outcomes = await Promise.all([image, style, script, frame].map(attach));

    const source =
      `fetch('${base}/worker')` + `.then(() => 'answered', () => 'rejected').then(postMessage);`;
    const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
    const fromWorker = await new Promise<string>((resolve) => {
      worker.onmessage = (event) => resolve(String(event.data));
      worker.onerror = () => resolve('error');
    });
    worker.terminate();
    return { outcomes, fromWorker };
  }, 'https://probe.invalid');

  // Blocked, the image, the style sheet and the script fail, the frame shows an error page of its
  // own, and the worker's fetch is rejected. And the route is not reached.
  expect(settled).toEqual({
    outcomes: ['error', 'error', 'error', 'load'],
    fromWorker: 'rejected',
  });
  expect(answered).toEqual([]);
});
