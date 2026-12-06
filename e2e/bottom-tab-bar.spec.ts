import { expect, test } from './support/overflow';

// #432: on a phone the main places sit in a bottom tab bar and Quick entry is one tap away.
test.use({ viewport: { width: 390, height: 844 } });

test('Quick entry opens with one tap from the bottom tab bar, and More opens the rest', async ({
  page,
}) => {
  await page.goto('/dashboard');
  const bar = page.locator('nav[data-slot="bottom-tab-bar"]');
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
    'aria-current',
    'page',
  );

  await bar.getByRole('link', { name: 'Quick entry' }).click();
  await expect(page).toHaveURL(/\/quick$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Quick entry' })).toBeVisible();
  await expect(bar.getByRole('link', { name: 'Quick entry' })).toHaveAttribute(
    'aria-current',
    'page',
  );

  await bar.getByRole('button', { name: 'More' }).click();
  const sheet = page.getByRole('dialog');
  for (const name of ['Lab results', 'Level', 'Settings']) {
    await expect(sheet.getByRole('link', { name })).toBeVisible();
  }
});
