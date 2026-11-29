import * as fs from 'fs';
import { ApprovalService } from './approval.service';
import { MemberChangeSnapshot } from './member-change-snapshot';

jest.mock('fs', () => {
  const actual = jest.requireActual('fs');
  return {
    ...actual,
    existsSync: jest.fn(() => true),
    unlinkSync: jest.fn(),
  };
});

function makeSnapshot(): MemberChangeSnapshot {
  return {
    kind: 'member_profile_update',
    userId: 'u-member',
    anggotaId: 'a-1',
    submittedAt: '2026-11-29T00:00:00.000Z',
    before: {
      User: { id: 'u-member', namaLengkap: 'Lama' },
      Anggota: { id: 'a-1', tempatLahir: 'Jakarta', fotoPath: 'old.jpg' },
    },
    after: {
      User: { id: 'u-member', namaLengkap: 'Baru' },
      Anggota: {
        id: 'a-1',
        tempatLahir: 'Surabaya',
        fotoPath: 'new.jpg',
        statusData: 'complete',
        missingFields: [],
      },
    },
    statusData: { before: 'complete', after: 'complete', missingFieldsAfter: [] },
    changes: [
      {
        entity: 'Anggota',
        field: 'tempatLahir',
        label: 'Tempat lahir',
        before: 'Jakarta',
        after: 'Surabaya',
      },
    ],
    photo: { beforePath: 'old.jpg', afterPath: 'new.jpg' },
  };
}

function makeRequest(payload: unknown = null) {
  return {
    id: 'req-1',
    requestType: 'member_update',
    itemId: 'a-1',
    submittedBy: 'u-member',
    status: 'pending',
    payload,
    createdAt: new Date('2026-11-29T00:00:00.000Z'),
    updatedAt: new Date('2026-11-29T00:00:00.000Z'),
    levels: [
      {
        status: 'pending',
        approvalLevelId: 'lvl-1',
        approvalLevel: { order: 1, id: 'lvl-1' },
      },
    ],
  };
}

describe('ApprovalService member_update final approval', () => {
  let service: ApprovalService;
  let prisma: any;
  let eventBus: { emit: jest.Mock };
  let notificationsService: { send: jest.Mock };
  let persistentAudit: { log: jest.Mock };

  beforeEach(() => {
    jest.clearAllMocks();
    eventBus = { emit: jest.fn() };
    notificationsService = { send: jest.fn().mockResolvedValue(undefined) };
    persistentAudit = { log: jest.fn() };
    prisma = {
      approvalRequest: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'req-1', status: 'pending' }),
        update: jest.fn().mockResolvedValue({}),
      },
      approvalRequestLevel: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
        update: jest.fn().mockResolvedValue({}),
      },
      approvalLevel: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'lvl-1', name: 'Admin Ranting', order: 1, roleName: 'admin_ranting' },
          { id: 'lvl-2', name: 'Admin Wilayah', order: 2, roleName: 'admin_wilayah' },
        ]),
        findUnique: jest.fn().mockResolvedValue({
          id: 'lvl-1',
          name: 'Admin Ranting',
          roleName: 'admin_ranting',
        }),
      },
      anggota: {
        update: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn().mockResolvedValue({ email: 'm@test.com', namaLengkap: 'M' }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({ id: 'u-member' }),
        findMany: jest.fn().mockResolvedValue([{ id: 'approver-1' }]),
        update: jest.fn().mockResolvedValue({}),
      },
      dataRevision: {
        create: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn(async (cb: (tx: any) => unknown) => cb(prisma)),
    };

    service = new ApprovalService(
      prisma,
      {} as any,
      notificationsService as any,
      persistentAudit as any,
      eventBus as any,
    );
  });

  it('emits approval:member_update:approved on final member_update approval', async () => {
    prisma.approvalRequest.findUnique.mockResolvedValue(makeRequest());

    await service.approve('req-1', 'approver-1');

    expect(prisma.approvalRequest.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'req-1' },
        data: expect.objectContaining({ status: 'approved' }),
      }),
    );
    expect(eventBus.emit).toHaveBeenCalledWith('approval:member_update:approved', {
      anggotaId: 'a-1',
      userId: 'approver-1',
    });
  });

  it('creates one pending request and resets levels when member resubmits', async () => {
    const snapshot = makeSnapshot();
    prisma.approvalRequest.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(makeRequest(snapshot));

    const first = await service.upsertMemberProfilePending({
      userId: 'u-member',
      anggotaId: 'a-1',
      snapshot,
    });
    const second = await service.upsertMemberProfilePending({
      userId: 'u-member',
      anggotaId: 'a-1',
      snapshot,
    });

    expect(first).toEqual({ approvalId: 'req-1', status: 'pending', updated: false });
    expect(second).toEqual({ approvalId: 'req-1', status: 'pending', updated: true });
    expect(prisma.approvalRequest.create).toHaveBeenCalledTimes(1);
    expect(prisma.approvalRequest.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'req-1' },
        data: expect.objectContaining({
          payload: snapshot,
          status: 'pending',
          submittedBy: 'u-member',
        }),
      }),
    );
    expect(prisma.approvalRequestLevel.deleteMany).toHaveBeenCalledWith({
      where: { requestId: 'req-1' },
    });
    expect(prisma.approvalRequestLevel.createMany).toHaveBeenCalledWith({
      data: [
        { requestId: 'req-1', approvalLevelId: 'lvl-1', status: 'pending' },
        { requestId: 'req-1', approvalLevelId: 'lvl-2', status: 'pending' },
      ],
    });
  });

  it('falls back to updating the pending request when concurrent create hits P2002', async () => {
    const snapshot = makeSnapshot();
    prisma.approvalRequest.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(makeRequest(snapshot));
    prisma.approvalRequest.create.mockRejectedValueOnce({ code: 'P2002' });

    const result = await service.upsertMemberProfilePending({
      userId: 'u-member',
      anggotaId: 'a-1',
      snapshot,
    });

    expect(result).toEqual({ approvalId: 'req-1', status: 'pending', updated: true });
    expect(prisma.approvalRequest.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'req-1' },
        data: expect.objectContaining({ payload: snapshot, status: 'pending' }),
      }),
    );
  });

  it('deletes the stale staged photo when a pending member change is replaced', async () => {
    const previous = makeSnapshot();
    previous.photo = { beforePath: 'old.jpg', afterPath: 'stale.jpg' };
    const next = makeSnapshot();
    next.photo = { beforePath: 'old.jpg', afterPath: 'fresh.jpg' };
    prisma.approvalRequest.findFirst.mockResolvedValue(makeRequest(previous));

    await service.upsertMemberProfilePending({
      userId: 'u-member',
      anggotaId: 'a-1',
      snapshot: next,
    });

    expect(fs.unlinkSync).toHaveBeenCalledWith(expect.stringContaining('stale.jpg'));
    expect(fs.unlinkSync).toHaveBeenCalledWith(expect.stringContaining('stale.jpg.bg.png'));
    expect(fs.unlinkSync).not.toHaveBeenCalledWith(expect.stringContaining('fresh.jpg'));
  });

  it('deletes the staged photo when a pending member change is replaced without photo', async () => {
    const previous = makeSnapshot();
    previous.photo = { beforePath: 'old.jpg', afterPath: 'stale.jpg' };
    const next = makeSnapshot();
    delete next.photo;
    prisma.approvalRequest.findFirst.mockResolvedValue(makeRequest(previous));

    await service.upsertMemberProfilePending({
      userId: 'u-member',
      anggotaId: 'a-1',
      snapshot: next,
    });

    expect(fs.unlinkSync).toHaveBeenCalledWith(expect.stringContaining('stale.jpg'));
    expect(fs.unlinkSync).toHaveBeenCalledWith(expect.stringContaining('stale.jpg.bg.png'));
  });

  it('refuses to stage a member change when no approval levels are configured', async () => {
    prisma.approvalLevel.findMany.mockResolvedValue([]);

    await expect(
      service.upsertMemberProfilePending({
        userId: 'u-member',
        anggotaId: 'a-1',
        snapshot: makeSnapshot(),
      }),
    ).rejects.toThrow('Level persetujuan belum dikonfigurasi');
    expect(prisma.approvalRequest.create).not.toHaveBeenCalled();
  });

  it('approve applies exact User and Anggota snapshot, writes DataRevision, emits KTA event once', async () => {
    const snapshot = makeSnapshot();
    prisma.approvalRequest.findUnique.mockResolvedValue(makeRequest(snapshot));

    await service.approve('req-1', 'approver-1');

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u-member' },
      data: { namaLengkap: 'Baru' },
    });
    expect(prisma.anggota.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'a-1' },
        data: expect.objectContaining({
          tempatLahir: 'Surabaya',
          fotoPath: 'new.jpg',
          statusData: 'complete',
          missingFields: [],
        }),
      }),
    );
    expect(prisma.dataRevision.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entity: 'Anggota',
          entityId: 'a-1',
          changedById: 'approver-1',
        }),
      }),
    );
    expect(eventBus.emit).toHaveBeenCalledTimes(1);
    expect(eventBus.emit).toHaveBeenCalledWith('approval:member_update:approved', {
      anggotaId: 'a-1',
      userId: 'approver-1',
    });
  });

  it('does not delete the replaced photo when final approval transaction rolls back', async () => {
    const snapshot = makeSnapshot();
    prisma.approvalRequest.findUnique.mockResolvedValue(makeRequest(snapshot));
    prisma.dataRevision.create.mockRejectedValueOnce(new Error('rollback'));

    await expect(service.approve('req-1', 'approver-1')).rejects.toThrow('rollback');

    expect(fs.unlinkSync).not.toHaveBeenCalledWith(expect.stringContaining('old.jpg'));
  });

  it('reject leaves active data unchanged and deletes staged photo', async () => {
    const snapshot = makeSnapshot();
    prisma.approvalRequest.findUnique.mockResolvedValue(makeRequest(snapshot));

    await service.reject('req-1', 'approver-1', 'tidak sesuai');

    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.anggota.update).not.toHaveBeenCalled();
    expect(fs.unlinkSync).toHaveBeenCalledWith(expect.stringContaining('new.jpg'));
    expect(fs.unlinkSync).toHaveBeenCalledWith(expect.stringContaining('new.jpg.bg.png'));
  });

  it('notifies submitter when member_update is rejected', async () => {
    prisma.approvalRequest.findUnique.mockResolvedValue(makeRequest(makeSnapshot()));

    await service.reject('req-1', 'approver-1', 'tidak sesuai');

    expect(notificationsService.send).toHaveBeenCalledWith(
      'u-member',
      expect.objectContaining({
        tipe: 'approval_result',
        isi: expect.stringContaining('tidak sesuai'),
      }),
    );
  });

  it('legacy member_update without payload keeps old behavior', async () => {
    prisma.approvalRequest.findUnique.mockResolvedValue(makeRequest());

    await service.approve('req-1', 'approver-1');

    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.dataRevision.create).not.toHaveBeenCalled();
    expect(prisma.anggota.update).toHaveBeenCalledWith({
      where: { id: 'a-1' },
      data: { statusValidasi: 'approved', statusData: 'complete' },
    });
    expect(eventBus.emit).toHaveBeenCalledTimes(1);
  });

  it('findMemberPending returns latest snapshot summary', async () => {
    prisma.approvalRequest.findFirst.mockResolvedValue({
      id: 'req-1',
      payload: makeSnapshot(),
      createdAt: new Date('2026-11-29T00:00:00.000Z'),
      updatedAt: new Date('2026-11-29T01:00:00.000Z'),
    });

    const result = await service.findMemberPending('a-1');

    expect(result).toEqual({
      approvalId: 'req-1',
      submittedAt: '2026-11-29T00:00:00.000Z',
      updatedAt: '2026-11-29T01:00:00.000Z',
      changes: makeSnapshot().changes,
    });
  });
});
