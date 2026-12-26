import { expect } from '@playwright/test';
import { liveEnv, person, row, send, test, uniqueNick } from './helpers';

test('a restart of the server is announced and survived without loss', async ({ browser }) => {
  const an = uniqueNick('Eiche');
  const a = await person(browser, an);
  await send(a, `vor dem Neustart ${an}`);
  await expect(row(a, `vor dem Neustart ${an}`)).toBeVisible();
  process.kill(liveEnv().pid, 'SIGUSR2');
  await a.waitForTimeout(600);
  await send(a, `während des Neustarts ${an}`);
  const other = await browser.newContext();
  await expect.poll(async () => (await other.request.get('http://localhost:4180/readyz').catch(() => null))?.status(), { timeout: 20_000 }).toBe(200);
  await other.close();
  await expect(row(a, `während des Neustarts ${an}`)).not.toContainText('Wird gesendet', { timeout: 25_000 });
  await a.reload();
  await expect(a.locator('.mlist').getByText(`während des Neustarts ${an}`)).toHaveCount(1);
});
