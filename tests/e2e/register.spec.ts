import { expect, test } from '@playwright/test';

/** Simulated registration: 18+ only, self-declaration, nothing is sent or stored except the nickname. */
test.describe('registration (simulated, 18+)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
    await page.evaluate(() => localStorage.clear());
    await page.goto('./#/welcome');
    await page.reload();
    await page.getByRole('button', { name: /Registrierung ausprobieren/ }).click();
  });

  test('the form states the 18+ rule and that age is a self-declaration', async ({ page }) => {
    await expect(page.getByText('Registrierungen mit einem angegebenen Alter unter 18 Jahren werden abgelehnt.', { exact: false })).toBeVisible();
    await expect(page.getByText(/prüft das Alter nicht technisch/)).toBeVisible();
  });

  test('a declared age under 18 is refused and the input discarded', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (r) => r.method() !== 'GET' && requests.push(r.url()));
    const d = new Date();
    const under = `${d.getFullYear() - 17}-01-01`;
    await page.getByLabel('Geburtsdatum').fill(under);
    await page.getByLabel('Nickname').fill('Testperson17');
    await page.getByRole('checkbox', { name: /mindestens 18 Jahre/ }).check();
    await page.getByRole('checkbox', { name: /Nutzungsbedingungen/ }).check();
    await page.getByRole('button', { name: 'Weiter' }).click();
    await expect(page.getByRole('heading', { name: 'Registrierung nicht möglich' })).toBeVisible();
    await expect(page.getByText(/ausschließlich für Erwachsene ab 18/)).toBeVisible();
    const stored = await page.evaluate(() => localStorage.getItem('onyviq.demo') ?? '');
    expect(stored).not.toContain('Testperson17');
    expect(stored).not.toContain(under);
    expect(requests).toEqual([]);
  });

  test('an adult registration needs both confirmations and stores only nick and interests', async ({ page }) => {
    await page.getByLabel('Nickname').fill('Nordlicht.e2e');
    await page.getByRole('button', { name: 'Weiter' }).click();
    await expect(page.getByText(/mindestens 18 Jahre alt bist/)).toBeVisible();
    await page.getByRole('checkbox', { name: /mindestens 18 Jahre/ }).check();
    await page.getByRole('checkbox', { name: /Nutzungsbedingungen/ }).check();
    await page.getByRole('button', { name: 'Weiter' }).click();
    await page.getByRole('button', { name: 'Unterhaltung' }).click();
    await page.getByRole('button', { name: 'In den Global Chat' }).click();
    await expect(page.locator('.composer__input').first()).toBeVisible();
    // Writes are throttled (250 ms): wait for the stored state.
    await expect.poll(() => page.evaluate(() => localStorage.getItem('onyviq.demo') ?? '')).toContain('Nordlicht.e2e');
    const stored = await page.evaluate(() => localStorage.getItem('onyviq.demo') ?? '');
    for (const secret of ['Mara', 'Beispiel', '1994-05-12', 'example.org', 'demo-passwort']) expect(stored).not.toContain(secret);
    // Self-declaration is never shown as verified.
    await page.goto('./#/profile');
    await expect(page.getByText(/verifiziert|Alter geprüft/i)).toHaveCount(0);
  });
});
