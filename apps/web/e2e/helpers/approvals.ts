import { Page } from '@playwright/test';

/**
 * Register mock endpoints for the approvals page.
 * Covers pending list, approve, and reject actions.
 */
export async function registerApprovalsMocks(page: Page) {
  // ── GET /approvals/pending — list of pending approval requests ──
  await page.route(/\/api\/approvals\/pending/, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [
          {
            id: 'approval-1',
            requestType: 'Pendaftaran Anggota Baru',
            itemId: 'member-123',
            createdAt: new Date(Date.now() - 3600000).toISOString(),
            levels: [
              { status: 'approved', approvalLevel: { name: 'Admin Ranting' } },
              { status: 'pending', approvalLevel: { name: 'Admin Wilayah' } },
            ],
          },
          {
            id: 'approval-2',
            requestType: 'Kenaikan Tingkat',
            itemId: 'member-456',
            createdAt: new Date(Date.now() - 7200000).toISOString(),
            levels: [{ status: 'pending', approvalLevel: { name: 'Pelatih' } }],
          },
          {
            id: 'approval-3',
            requestType: 'member_update',
            itemId: 'member-789',
            createdAt: new Date(Date.now() - 10800000).toISOString(),
            levels: [{ status: 'pending', approvalLevel: { name: 'Admin Wilayah' } }],
            payload: {
              kind: 'member_profile_update',
              changes: [
                {
                  entity: 'Anggota',
                  field: 'alamat',
                  label: 'Alamat',
                  before: 'Jakarta',
                  after: 'Surabaya',
                },
                {
                  entity: 'Anggota',
                  field: 'noHp',
                  label: 'No. HP',
                  before: null,
                  after: '081398765432',
                },
                {
                  entity: 'User',
                  field: 'email',
                  label: 'Email',
                  before: 'lama@ths-thm.org',
                  after: 'baru@ths-thm.org',
                },
              ],
            },
          },
        ],
      }),
    });
  });

  await page.route(/\/api\/approvals\/(?!pending$)[^/]+$/, async (route, request) => {
    if (request.method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          id: 'approval-3',
          requestType: 'member_update',
          itemId: 'member-789',
          status: 'pending',
          submittedBy: 'mock-user-1',
          createdAt: '2026-11-28T00:00:00.000Z',
          updatedAt: '2026-11-29T01:00:00.000Z',
          completedAt: null,
          levels: [
            {
              id: 'level-1',
              requestId: 'approval-3',
              approvalLevelId: 'config-level-1',
              status: 'pending',
              decidedBy: null,
              decidedAt: null,
              note: null,
              approvalLevel: {
                id: 'config-level-1',
                name: 'Admin Wilayah',
                order: 1,
                roleName: 'admin_wilayah',
              },
            },
          ],
          payload: {
            kind: 'member_profile_update',
            changes: [
              {
                entity: 'Anggota',
                field: 'alamat',
                label: 'Alamat',
                before: 'Jakarta',
                after: 'Surabaya',
              },
              {
                entity: 'Anggota',
                field: 'noHp',
                label: 'No. HP',
                before: null,
                after: '081398765432',
              },
              {
                entity: 'User',
                field: 'email',
                label: 'Email',
                before: 'lama@ths-thm.org',
                after: 'baru@ths-thm.org',
              },
            ],
          },
        },
      }),
    });
  });

  // ── POST /approvals/:id/approve — approve a request ──
  await page.route(/\/api\/approvals\/[^/]+\/approve/, async (route, request) => {
    if (request.method() !== 'POST') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        message: 'Pengajuan disetujui',
      }),
    });
  });

  // ── POST /approvals/:id/reject — reject a request ──
  await page.route(/\/api\/approvals\/[^/]+\/reject/, async (route, request) => {
    if (request.method() !== 'POST') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        message: 'Pengajuan ditolak',
      }),
    });
  });
}
