import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  Logger,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { UserScope } from '../../common/interfaces/user-scope.interface';
import { ScopeHelper } from '../../common/utils/scope-helpers';
import { NotificationsService } from '../notifications/notifications.service';
import { PersistentAuditService } from '../../common/services/persistent-audit.service';
import { EventBusService } from '../../common/services/event-bus.service';
import { MemberChangeSnapshot, SnapshotChange } from './member-change-snapshot';

export interface SubmitApprovalDto {
  requestType: 'member_create' | 'member_update' | 'claim' | 'letter' | 'certificate' | 'berita';
  itemId: string;
  note?: string;
}

const USER_SNAPSHOT_FIELDS = ['namaLengkap', 'email'];
const ANGGOTA_SNAPSHOT_FIELDS = [
  'namaLengkap',
  'email',
  'noHp',
  'noHpNormalized',
  'alamat',
  'tempatLahir',
  'tanggalLahir',
  'pekerjaan',
  'pelantikan',
  'fotoPath',
];

function isMemberChangeSnapshot(payload: unknown): payload is MemberChangeSnapshot {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    (payload as { kind?: unknown }).kind === 'member_profile_update'
  );
}

function pickSnapshotFields(
  values: Record<string, unknown>,
  fields: string[],
): Record<string, unknown> {
  return fields.reduce<Record<string, unknown>>((picked, field) => {
    if (values[field] !== undefined) {
      picked[field] = values[field];
    }
    return picked;
  }, {});
}

@Injectable()
export class ApprovalService {
  private readonly logger = new Logger(ApprovalService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeHelper: ScopeHelper,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly persistentAudit?: PersistentAuditService,
    @Optional() private readonly eventBus?: EventBusService,
  ) {}

  private audit(
    action: string,
    entityId: string,
    userId?: string,
    details?: Record<string, unknown> | null,
  ) {
    void this.persistentAudit?.log({
      action,
      entity: 'ApprovalRequest',
      entityId,
      userId: userId ?? null,
      ipAddress: null,
      userAgent: null,
      details: details ?? null,
    });
  }

  async submit(dto: SubmitApprovalDto, userId: string, scope?: UserScope) {
    // Get approval levels based on request type
    const levels = await this.prisma.approvalLevel.findMany({
      where: { isActive: true },
      orderBy: { order: 'asc' },
    });

    if (levels.length === 0) {
      // Auto-approve if no levels configured
      return { autoApproved: true };
    }

    // Create approval request + levels dalam satu transaksi atomik
    const request = await this.prisma.$transaction(async (tx) => {
      const created = await tx.approvalRequest.create({
        data: {
          requestType: dto.requestType,
          itemId: dto.itemId,
          submittedBy: userId,
          status: 'pending',
        },
      });

      for (const level of levels) {
        await tx.approvalRequestLevel.create({
          data: {
            requestId: created.id,
            approvalLevelId: level.id,
            status: 'pending',
          },
        });
      }

      return created;
    });

    this.logger.log(`Approval request created: ${request.id} type=${dto.requestType}`);

    this.audit('APPROVAL_SUBMIT', request.id, userId, {
      requestType: dto.requestType,
      itemId: dto.itemId,
    });

    // Send notification to first-level approvers
    await this.notifyApprovers(request.id, levels[0].id, scope, dto.requestType);

    return { id: request.id, status: request.status };
  }

  async upsertMemberProfilePending(input: {
    userId: string;
    anggotaId: string;
    snapshot: MemberChangeSnapshot;
  }): Promise<{ approvalId: string; status: 'pending'; updated: boolean }> {
    const levels = await this.prisma.approvalLevel.findMany({
      where: { isActive: true },
      orderBy: { order: 'asc' },
    });

    if (levels.length === 0) {
      throw new ForbiddenException('Level persetujuan belum dikonfigurasi');
    }

    const existing = await this.prisma.approvalRequest.findFirst({
      where: { requestType: 'member_update', itemId: input.anggotaId, status: 'pending' },
      include: { levels: true },
    });

    const levelData = levels.map((level) => ({
      requestId: '',
      approvalLevelId: level.id,
      status: 'pending',
    }));

    if (existing) {
      return this.updateExistingMemberProfilePending(existing, input, levels, levelData);
    }

    let request;
    try {
      request = await this.prisma.$transaction(async (tx) => {
        const created = await tx.approvalRequest.create({
          data: {
            requestType: 'member_update',
            itemId: input.anggotaId,
            submittedBy: input.userId,
            status: 'pending',
            payload: input.snapshot as any,
          },
        });

        await tx.approvalRequestLevel.createMany({
          data: levelData.map((level) => ({ ...level, requestId: created.id })),
        });

        return created;
      });
    } catch (error) {
      if ((error as { code?: unknown }).code === 'P2002') {
        const raced = await this.prisma.approvalRequest.findFirst({
          where: { requestType: 'member_update', itemId: input.anggotaId, status: 'pending' },
          include: { levels: true },
        });
        if (raced) {
          return this.updateExistingMemberProfilePending(raced, input, levels, levelData);
        }
      }
      throw error;
    }

    await this.notifyApprovers(request.id, levels[0].id, undefined, 'member_update');
    this.audit('APPROVAL_SUBMIT', request.id, input.userId, {
      requestType: 'member_update',
      itemId: input.anggotaId,
    });

    return { approvalId: request.id, status: 'pending', updated: false };
  }

  private async updateExistingMemberProfilePending(
    existing: any,
    input: {
      userId: string;
      anggotaId: string;
      snapshot: MemberChangeSnapshot;
    },
    levels: Array<{ id: string }>,
    levelData: Array<{ requestId: string; approvalLevelId: string; status: string }>,
  ): Promise<{ approvalId: string; status: 'pending'; updated: boolean }> {
    let stagedPhotoToDelete: string | null = null;
    if (isMemberChangeSnapshot(existing.payload)) {
      const previousAfter = existing.payload.photo?.afterPath ?? null;
      const nextAfter = input.snapshot.photo?.afterPath ?? null;
      if (previousAfter && previousAfter !== nextAfter) {
        stagedPhotoToDelete = previousAfter;
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.approvalRequest.update({
        where: { id: existing.id },
        data: {
          payload: input.snapshot as any,
          submittedBy: input.userId,
          status: 'pending',
          completedAt: null,
        },
      });
      await tx.approvalRequestLevel.deleteMany({ where: { requestId: existing.id } });
      await tx.approvalRequestLevel.createMany({
        data: levelData.map((level) => ({ ...level, requestId: existing.id })),
      });
    });

    if (stagedPhotoToDelete) {
      this.deleteStoredPhoto(stagedPhotoToDelete);
    }

    const previousLevels: Array<{ status: string; approvalLevelId: string }> =
      existing.levels ?? [];
    const resetLevels = previousLevels.filter((level) => level.status !== 'pending');
    for (const level of resetLevels) {
      await this.notifyApprovers(existing.id, level.approvalLevelId, undefined, 'member_update');
    }
    if (resetLevels.length === 0) {
      await this.notifyApprovers(existing.id, levels[0].id, undefined, 'member_update');
    }

    this.audit('APPROVAL_RESUBMIT', existing.id, input.userId, {
      anggotaId: input.anggotaId,
      changes: (input.snapshot.changes ?? []).length,
    });

    return { approvalId: existing.id, status: 'pending', updated: true };
  }

  async findMemberPending(anggotaId: string): Promise<{
    approvalId: string;
    submittedAt: string;
    updatedAt: string;
    changes: SnapshotChange[];
  } | null> {
    const request = await this.prisma.approvalRequest.findFirst({
      where: { requestType: 'member_update', itemId: anggotaId, status: 'pending' },
      orderBy: { createdAt: 'desc' },
    });

    if (!request || !isMemberChangeSnapshot(request.payload)) {
      return null;
    }

    return {
      approvalId: request.id,
      submittedAt: new Date(request.createdAt).toISOString(),
      updatedAt: new Date(request.updatedAt ?? request.createdAt).toISOString(),
      changes: request.payload.changes,
    };
  }

  async approve(requestId: string, userId: string, note?: string, scope?: UserScope) {
    const request = await this.prisma.approvalRequest.findUnique({
      where: { id: requestId },
      include: {
        levels: { include: { approvalLevel: true }, orderBy: { approvalLevel: { order: 'asc' } } },
      },
    });

    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan');
    if (request.status !== 'pending') throw new ForbiddenException('Pengajuan sudah diproses');

    // Find current pending level (first one)
    const currentLevel = request.levels.find((l) => l.status === 'pending');
    if (!currentLevel) throw new ForbiddenException('Semua level sudah diproses');

    let photoToDelete: string | null = null;

    // Approve current level + (bila final) set status request dalam satu transaksi
    await this.prisma.$transaction(async (tx) => {
      await tx.approvalRequestLevel.update({
        where: {
          requestId_approvalLevelId: { requestId, approvalLevelId: currentLevel.approvalLevelId },
        },
        data: { status: 'approved', decidedBy: userId, decidedAt: new Date(), note: note || null },
      });

      // Check if all levels are approved
      const remainingLevels = request.levels.filter(
        (l) => l.status === 'pending' && l.approvalLevelId !== currentLevel.approvalLevelId,
      );

      if (remainingLevels.length === 0) {
        await tx.approvalRequest.update({
          where: { id: requestId },
          data: { status: 'approved', completedAt: new Date() },
        });
        photoToDelete = await this.finalizeApproval(request, userId, tx);
      }
    });

    if (photoToDelete) {
      this.deleteStoredPhoto(photoToDelete);
    }

    const remainingLevels = request.levels.filter(
      (l) => l.status === 'pending' && l.approvalLevelId !== currentLevel.approvalLevelId,
    );

    if (remainingLevels.length === 0) {
      this.logger.log(`Approval completed: ${requestId}`);
      this.audit('APPROVAL_APPROVE', requestId, userId, { finalized: true, note });
      // Notify submitter for berita approval
      if (request.requestType === 'berita' && this.notificationsService) {
        const beritaTitle = await this.prisma.berita.findUnique({
          where: { id: request.itemId },
          select: { judul: true },
        });
        this.notificationsService
          .send(request.submittedBy, {
            judul: '✅ Berita Disetujui',
            isi: `Berita Anda "${beritaTitle?.judul || ''}" telah disetujui dan kini tampil di publik.`,
            tipe: 'approval_result',
            data: {
              screen: 'berita',
              beritaId: request.itemId,
            },
          })
          .catch((err) => this.logger.error(`Failed to notify berita approval: ${err.message}`));
      }
    } else {
      // Notify next level approvers
      const nextLevel = remainingLevels[0];
      await this.notifyApprovers(requestId, nextLevel.approvalLevelId, scope, request.requestType);
      this.audit('APPROVAL_APPROVE', requestId, userId, { finalized: false, note });
    }
  }

  async reject(requestId: string, userId: string, note?: string) {
    const request = await this.prisma.approvalRequest.findUnique({
      where: { id: requestId },
      include: { levels: true },
    });

    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan');
    if (request.status !== 'pending') throw new ForbiddenException('Pengajuan sudah diproses');

    // Reject current pending level
    const currentLevel = request.levels.find((l) => l.status === 'pending');

    // Reject level + request dalam satu transaksi atomik
    await this.prisma.$transaction(async (tx) => {
      if (currentLevel) {
        await tx.approvalRequestLevel.update({
          where: {
            requestId_approvalLevelId: { requestId, approvalLevelId: currentLevel.approvalLevelId },
          },
          data: {
            status: 'rejected',
            decidedBy: userId,
            decidedAt: new Date(),
            note: note || null,
          },
        });
      }

      await tx.approvalRequest.update({
        where: { id: requestId },
        data: { status: 'rejected', completedAt: new Date() },
      });
    });

    this.logger.log(`Approval rejected: ${requestId}`);
    this.audit('APPROVAL_REJECT', requestId, userId, { note });

    if (request.requestType === 'member_update') {
      if (isMemberChangeSnapshot(request.payload)) {
        this.discardMemberProfileSnapshot(request.payload);
      }
      if (this.notificationsService) {
        this.notificationsService
          .send(request.submittedBy, {
            judul: '❌ Perubahan Data Ditolak',
            isi: `Perubahan data Anda ditolak${note ? ` (alasan: ${note})` : ''}. Data yang berlaku tetap seperti sebelumnya.`,
            tipe: 'approval_result',
            data: { screen: 'profile' },
          })
          .catch((err) =>
            this.logger.error(`Failed to notify member_update rejection: ${err.message}`),
          );
      }
    }

    // Notify submitter for berita rejection
    if (request.requestType === 'berita' && this.notificationsService) {
      const beritaTitle = await this.prisma.berita.findUnique({
        where: { id: request.itemId },
        select: { judul: true },
      });
      this.notificationsService
        .send(request.submittedBy, {
          judul: '❌ Berita Ditolak',
          isi: `Berita Anda "${beritaTitle?.judul || ''}" ditolak${note ? ` (alasan: ${note})` : ''}. Silakan perbaiki dan ajukan ulang.`,
          tipe: 'approval_result',
          data: {
            screen: 'berita',
            beritaId: request.itemId,
          },
        })
        .catch((err) => this.logger.error(`Failed to notify berita rejection: ${err.message}`));
    }
  }

  async findOne(id: string, scope?: UserScope) {
    const request = await this.prisma.approvalRequest.findUnique({
      where: { id },
      include: {
        levels: {
          include: { approvalLevel: true },
          orderBy: { approvalLevel: { order: 'asc' } },
        },
      },
    });

    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan');
    return request;
  }

  async getPending(scope?: UserScope) {
    const where: Record<string, unknown> = { status: 'pending' };

    const requests = await this.prisma.approvalRequest.findMany({
      where,
      include: {
        levels: {
          include: { approvalLevel: true },
          orderBy: { approvalLevel: { order: 'asc' } },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return requests;
  }

  private async notifyApprovers(
    requestId: string,
    levelId: string,
    scope?: UserScope,
    requestType?: string,
  ) {
    try {
      const level = await this.prisma.approvalLevel.findUnique({ where: { id: levelId } });
      if (!level) return;

      const approvers = await this.prisma.user.findMany({
        where: { role: level.roleName as never, isActive: true },
        select: { id: true },
      });

      const requestTypeLabel = this.getRequestTypeLabel(requestType || 'umum');

      for (const approver of approvers) {
        // NotificationsService.send() handles: in-app notif, preference check,
        // socket.io events, email notification, FCM push, & cache invalidation — one call
        this.notificationsService
          ?.send(approver.id, {
            judul: '✅ Persetujuan Dibutuhkan',
            isi: `${level.name}: ${requestTypeLabel}`,
            tipe: 'approval_request',
            data: {
              approvalId: requestId,
              screen: 'approvals',
              screenId: requestId,
            },
          })
          .catch((err) =>
            this.logger.error(`Push notif failed for ${approver.id}: ${err.message}`),
          );
      }
    } catch (error) {
      this.logger.error(`Failed to notify approvers: ${(error as Error).message}`);
    }
  }

  private getRequestTypeLabel(type: string): string {
    const labels: Record<string, string> = {
      member_create: 'Pembuatan Anggota Baru',
      member_update: 'Perubahan Data Anggota',
      claim: 'Klaim',
      letter: 'Surat',
      certificate: 'Sertifikat',
      berita: 'Berita',
    };
    return labels[type] || type;
  }

  private async finalizeApproval(
    request: { requestType: string; itemId: string; payload?: unknown },
    userId: string,
    tx: any = this.prisma,
  ): Promise<string | null> {
    switch (request.requestType) {
      case 'member_create':
        await tx.anggota.update({
          where: { id: request.itemId },
          data: { statusValidasi: 'approved', statusKeanggotaan: 'aktif' },
        });
        await this.notifyMemberApproved(request.itemId);
        break;
      case 'member_update': {
        let photoToDelete: string | null = null;
        if (isMemberChangeSnapshot(request.payload)) {
          photoToDelete = await this.applyMemberProfileSnapshot(
            request.itemId,
            request.payload,
            userId,
            tx,
          );
        } else {
          await tx.anggota.update({
            where: { id: request.itemId },
            data: { statusValidasi: 'approved', statusData: 'complete' },
          });
        }
        await this.notifyMemberApproved(request.itemId);
        this.eventBus?.emit('approval:member_update:approved', {
          anggotaId: request.itemId,
          userId,
        });
        return photoToDelete;
      }
      case 'claim':
        await tx.klaim.update({
          where: { id: request.itemId },
          data: { status: 'disetujui' },
        });
        break;
      case 'letter':
        await tx.suratKeluar.update({
          where: { id: request.itemId },
          data: { status: 'terkirim' },
        });
        break;
      case 'berita':
        await tx.berita.update({
          where: { id: request.itemId },
          data: { isVisible: true },
        });
        break;
      case 'certificate':
        break;
    }
    return null;
  }

  private async applyMemberProfileSnapshot(
    anggotaId: string,
    snapshot: MemberChangeSnapshot,
    userId: string,
    tx: any,
  ): Promise<string | null> {
    const userData = pickSnapshotFields(snapshot.after.User, USER_SNAPSHOT_FIELDS);
    const anggotaData = pickSnapshotFields(snapshot.after.Anggota, ANGGOTA_SNAPSHOT_FIELDS);

    if (Object.keys(userData).length > 0) {
      await tx.user.update({ where: { id: snapshot.userId }, data: userData });
    }

    await tx.anggota.update({
      where: { id: anggotaId },
      data: {
        ...anggotaData,
        statusValidasi: 'approved',
        statusData: snapshot.statusData.after,
        missingFields: snapshot.statusData.missingFieldsAfter,
      },
    });

    const photoToDelete =
      snapshot.photo?.beforePath && snapshot.photo.beforePath !== snapshot.photo.afterPath
        ? snapshot.photo.beforePath
        : null;

    await tx.dataRevision.create({
      data: {
        entity: 'Anggota',
        entityId: anggotaId,
        action: 'UPDATE',
        before: snapshot.before as any,
        after: snapshot.after as any,
        diff: snapshot.changes as any,
        changedById: userId,
      },
    });

    return photoToDelete;
  }

  private discardMemberProfileSnapshot(snapshot: MemberChangeSnapshot) {
    if (snapshot.photo?.afterPath) {
      this.deleteStoredPhoto(snapshot.photo.afterPath);
    }
  }

  private deleteStoredPhoto(filename: string) {
    try {
      const fs = require('fs');
      const path = require('path');
      const uploadDir = process.env.UPLOAD_DIR || './uploads';
      const base = path.basename(filename);
      const candidates = [
        path.join(uploadDir, base),
        path.join(uploadDir, `${base}.bg.png`),
      ];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
          fs.unlinkSync(candidate);
        }
      }
    } catch {
      return;
    }
  }

  private async notifyMemberApproved(anggotaId: string) {
    try {
      const member = await this.prisma.anggota.findUnique({
        where: { id: anggotaId },
        select: { email: true, namaLengkap: true },
      });

      if (!member?.email) return;

      // Find user by email to send notification
      const user = await this.prisma.user.findUnique({
        where: { email: member.email },
        select: { id: true },
      });

      if (user && this.notificationsService) {
        this.notificationsService
          .send(user.id, {
            judul: '✅ Data Anggota Disetujui',
            isi: `Halo ${member.namaLengkap}, data keanggotaan Anda telah disetujui.`,
            tipe: 'umum',
            data: {
              screen: 'members',
              anggotaId,
            },
          })
          .catch((err) => this.logger.error(`Failed to notify member approval: ${err.message}`));
      }
    } catch (error) {
      this.logger.error(`Failed to notify member ${anggotaId}: ${(error as Error).message}`);
    }
  }

  async submitBeritaForApproval(beritaId: string, userId: string) {
    return this.submit(
      {
        requestType: 'berita',
        itemId: beritaId,
      },
      userId,
    );
  }
}
