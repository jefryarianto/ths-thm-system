import { test, expect } from '@playwright/test';
import { mockAuth } from './helpers';

const pendingApproval = {
  approvalId: 'approval-3',
  submittedAt: '2026-11-29T00:00:00.000Z',
  updatedAt: '2026-11-29T01:00:00.000Z',
  changes: [
    {
      entity: 'Anggota',
      field: 'tempatLahir',
      label: 'Tempat Lahir',
      before: 'Jakarta',
      after: 'Surabaya',
    },
  ],
};

test.describe('Profile approval — /profile', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuth(page, {
      role: 'anggota',
      profileOverrides: { tempatLahir: 'Jakarta' },
      pendingApproval,
    });
    await page.goto('/profile');
  });

  test('Profile pending approval keeps saved values and shows banner', async ({ page }) => {
    const banner = page.getByTestId('pending-approval-banner');
    await expect(banner).toBeVisible({ timeout: 8000 });
    await expect(banner).toContainText('Menunggu persetujuan');
    await expect(page.getByRole('textbox', { name: 'Tempat Lahir' })).toHaveValue('Jakarta');
  });

  test('Profile save while approval pending shows wait message', async ({ page }) => {
    await page.getByRole('textbox', { name: 'Tempat Lahir' }).fill('Bandung');
    await page.getByRole('button', { name: 'Simpan Perubahan' }).click();

    await expect(page.getByTestId('profile-save-message')).toContainText(
      'Menunggu persetujuan',
      { timeout: 8000 },
    );
  });
});
