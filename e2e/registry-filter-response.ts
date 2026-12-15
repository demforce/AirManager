import type { Page, Route } from '@playwright/test';

/** Capture a real streamed filter response before Chromium discards its body. */
export async function registryFilterResponse(page: Page, matches: (url: URL) => boolean, apply: () => Promise<void>): Promise<string> {
  let complete!: (text: string) => void;
  let fail!: (error: unknown) => void;
  const body = new Promise<string>((resolve, reject) => { complete = resolve; fail = reject; });
  const capture = async (route: Route) => {
    if (route.request().headers().rsc !== '1') return route.continue();
    try {
      const response = await route.fetch();
      const bytes = await response.body();
      await route.fulfill({ response, body: bytes });
      if (!response.ok()) throw new Error(`Registry filter returned HTTP ${response.status()}`);
      complete(bytes.toString('utf8'));
    } catch (error) {
      fail(error);
    }
  };
  await page.route(matches, capture);
  try {
    const [text] = await Promise.all([body, apply()]);
    return text;
  } finally {
    await page.unroute(matches, capture);
  }
}
