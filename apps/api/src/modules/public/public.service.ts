import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { PeriodeService } from '../periode/periode.service';

type Level = 'nasional' | 'distrik' | 'wilayah' | 'ranting';

@Injectable()
export class PublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly periodeService: PeriodeService,
  ) {}

  // ── Existing methods ──────────────────────────────────

  async getBerita() {
    return this.prisma.berita.findMany({
      where: { isVisible: true },
      orderBy: { tanggal: 'desc' },
    });
  }

  async getBeritaBySlug(slug: string) {
    return this.prisma.berita.findFirst({
      where: { slug, isVisible: true },
    });
  }

  async getGaleri() {
    const items = await this.prisma.galeri.findMany({
      where: { isVisible: true, status: 'APPROVED' },
      orderBy: { tanggal: 'desc' },
      // Hanya kolom yang memang publik: storageKey/jalur internal, ukuran file,
      // dan data reviewer tidak boleh ikut keluar ke browser.
      select: {
        id: true,
        judul: true,
        deskripsi: true,
        kategori: true,
        tanggal: true,
      },
    });

    return items.map((item) => ({
      id: item.id,
      judul: item.judul,
      deskripsi: item.deskripsi,
      kategori: item.kategori ?? 'Lainnya',
      tanggal: item.tanggal,
      url: `/galeri/${item.id}/image`,
      thumbnailUrl: `/galeri/${item.id}/thumbnail`,
    }));
  }

  async getDonasiProgram() {
    return this.prisma.donasiProgram.findMany({
      where: { isVisible: true },
    });
  }

  async getSejarah() {
    return this.prisma.sejarah.findFirst({
      where: { isVisible: true },
    });
  }

  async getSambutan() {
    return this.prisma.sambutan.findFirst({
      where: { isVisible: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getBeranda() {
    const [
      sambutan,
      berita,
      donasi,
      totalDistrik,
      totalWilayah,
      totalRanting,
      totalAnggota,
      totalCalonAnggota,
    ] = await Promise.all([
      this.getSambutan(),
      this.prisma.berita.findMany({
        where: { isVisible: true },
        orderBy: { tanggal: 'desc' },
        take: 3,
      }),
      this.prisma.donasiProgram.findMany({
        where: { isVisible: true },
        take: 3,
      }),
      this.prisma.distrik.count({ where: { isVisible: true } }),
      this.prisma.wilayah.count({ where: { isVisible: true } }),
      this.prisma.ranting.count({ where: { isVisible: true } }),
      this.prisma.anggota.count({
        where: {
          statusKeanggotaan: 'aktif',
          deletedAt: null,
        },
      }),
      this.prisma.calonAnggota.count(),
    ]);

    return {
      sambutan,
      berita,
      donasi,
      stats: {
        totalDistrik,
        totalWilayah,
        totalRanting,
        totalAnggota,
        totalCalonAnggota,
      },
    };
  }

  async getOrganisasi() {
    return this.prisma.organisasi.findFirst({
      where: { isVisible: true },
    });
  }

  async getBankInfo() {
    return this.prisma.bankInfo.findMany({
      where: { isActive: true },
      orderBy: { bankName: 'asc' },
    });
  }

  async getKepengurusan() {
    // Kumpulkan periode aktif: semua relasi PeriodeAktif (per-unit) + periode isActive global.
    const paRows = await this.prisma.periodeAktif.findMany({
      select: { periodeId: true },
      distinct: ['periodeId'],
    });
    const globalActive = await this.prisma.periode.findFirst({
      where: { isActive: true },
      select: { id: true },
    });

    const aktifPeriodeIds = new Set<string>([
      ...paRows.map((p) => p.periodeId),
      ...(globalActive ? [globalActive.id] : []),
    ]);

    return this.prisma.kepengurusan.findMany({
      where: {
        periodeId: { in: [...aktifPeriodeIds] },
      },
      include: {
        user: { select: { namaLengkap: true } },
        jabatan: { select: { nama: true, urutan: true } },
        periode: { select: { nama: true } },
        nasional: { select: { nama: true } },
        distrik: { select: { nama: true } },
        wilayah: { select: { nama: true } },
        ranting: { select: { nama: true } },
      },
      orderBy: {
        jabatan: { urutan: 'asc' },
      },
    });
  }

  // ── Struktur Organisasi Public ─────────────────────────

  async getDistriks() {
    return this.prisma.distrik.findMany({
      where: { isVisible: true },
      select: { id: true, nama: true, kodeDistrik: true },
      orderBy: { nama: 'asc' },
    });
  }

  async getWilayahs(distrikId?: string) {
    const where: Record<string, unknown> = { isVisible: true };
    if (distrikId) where.distrikId = distrikId;

    return this.prisma.wilayah.findMany({
      where,
      select: { id: true, nama: true, kodeWilayah: true, distrikId: true },
      orderBy: { nama: 'asc' },
    });
  }

  async getRantings(wilayahId?: string) {
    const where: Record<string, unknown> = { isVisible: true };
    if (wilayahId) where.wilayahId = wilayahId;

    return this.prisma.ranting.findMany({
      where,
      select: { id: true, nama: true, kodeRanting: true, wilayahId: true },
      orderBy: { nama: 'asc' },
    });
  }

  async getPeriodes(level: Level, unitId?: string) {
    // For all levels, find periods that have kepengurusan records
    const where: Record<string, unknown> = {};

    if (level === 'nasional') {
      where.nasionalId = { not: null };
    } else if (level === 'distrik' && unitId) {
      where.distrikId = unitId;
    } else if (level === 'wilayah' && unitId) {
      where.wilayahId = unitId;
    } else if (level === 'ranting' && unitId) {
      where.rantingId = unitId;
    } else if (unitId) {
      // Has unit but specific level handling already covered above
    } else if (level === 'distrik') {
      where.distrikId = { not: null };
    } else if (level === 'wilayah') {
      where.wilayahId = { not: null };
    } else if (level === 'ranting') {
      where.rantingId = { not: null };
    }

    const periodeIds = await this.prisma.kepengurusan.findMany({
      where,
      select: { periodeId: true },
      distinct: ['periodeId'],
    });

    if (periodeIds.length === 0) return [];

    const periodes = await this.prisma.periode.findMany({
      where: { id: { in: periodeIds.map((p) => p.periodeId) } },
      select: { id: true, nama: true, tglMulai: true, tglSelesai: true, isActive: true },
      orderBy: { tglMulai: 'desc' },
    });

    // Tandai periode aktif khusus untuk unit ini (bukan global).
    const aktifUnitId = await this.periodeService.getActivePeriodeIdForUnit(level, unitId ?? null);

    return periodes.map((p) => ({
      ...p,
      isActive: p.isActive || (aktifUnitId != null && p.id === aktifUnitId),
    }));
  }

  async getKepengurusanFiltered(level: Level, unitId?: string, periodeId?: string) {
    // Build where clause based on level
    const where: Record<string, unknown> = {};

    if (level === 'nasional') {
      where.nasionalId = { not: null };
    } else if (level === 'distrik') {
      if (!unitId) throw new BadRequestException('unitId wajib untuk level distrik');
      where.distrikId = unitId;
    } else if (level === 'wilayah') {
      if (!unitId) throw new BadRequestException('unitId wajib untuk level wilayah');
      where.wilayahId = unitId;
    } else if (level === 'ranting') {
      if (!unitId) throw new BadRequestException('unitId wajib untuk level ranting');
      where.rantingId = unitId;
    }

    // Only show approved kepengurusan on public pages
    where.status = 'approved';

    // Filter by period if provided, otherwise resolve active period for this unit
    if (periodeId) {
      where.periodeId = periodeId;
    } else {
      const resolvedId = await this.periodeService.getActivePeriodeIdForUnit(level, unitId ?? null);
      if (resolvedId) {
        where.periodeId = resolvedId;
      } else {
        // Tidak ada periode aktif → tidak ada data yang cocok
        where.periodeId = '__none__';
      }
    }

    const kepengurusans = await this.prisma.kepengurusan.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            namaLengkap: true,
          },
        },
        jabatan: { select: { id: true, nama: true, urutan: true } },
        periode: {
          select: { id: true, nama: true, tglMulai: true, tglSelesai: true, isActive: true },
        },
        nasional: { select: { id: true, nama: true } },
        distrik: { select: { id: true, nama: true } },
        wilayah: { select: { id: true, nama: true } },
        ranting: { select: { id: true, nama: true } },
      },
      orderBy: { jabatan: { urutan: 'asc' } },
    });

    // Get unit info for the info card
    let unitInfo: Record<string, unknown> | null = null;
    let memberCount = 0;

    if (level === 'nasional') {
      const nasional = await this.prisma.nasional.findFirst({ where: { id: unitId || undefined } });
      unitInfo = nasional;
    } else if (level === 'distrik' && unitId) {
      unitInfo = await this.prisma.distrik.findUnique({ where: { id: unitId } });
      // Count members in all rantings under this distrik
      const wilayahs = await this.prisma.wilayah.findMany({
        where: { distrikId: unitId },
        select: { id: true },
      });
      const rantings = await this.prisma.ranting.findMany({
        where: { wilayahId: { in: wilayahs.map((w) => w.id) } },
        select: { id: true },
      });
      if (rantings.length > 0) {
        memberCount = await this.prisma.anggota.count({
          where: { rantingId: { in: rantings.map((r) => r.id) } },
        });
      }
    } else if (level === 'wilayah' && unitId) {
      unitInfo = await this.prisma.wilayah.findUnique({ where: { id: unitId } });
      const rantings = await this.prisma.ranting.findMany({
        where: { wilayahId: unitId },
        select: { id: true },
      });
      if (rantings.length > 0) {
        memberCount = await this.prisma.anggota.count({
          where: { rantingId: { in: rantings.map((r) => r.id) } },
        });
      }
    } else if (level === 'ranting' && unitId) {
      unitInfo = await this.prisma.ranting.findUnique({ where: { id: unitId } });
      memberCount = await this.prisma.anggota.count({
        where: { rantingId: unitId },
      });
    }

    // Period yang sedang ditampilkan: selalu tandai isActive=true bila periode ini
    // sedang menjadi periode aktif unit bersangkutan (bisa dari PeriodeAktif per-unit
    // maupun dari periode global isActive).
    let activePeriode = kepengurusans[0]?.periode ?? null;
    if (activePeriode && !periodeId) {
      const resolvedId = await this.periodeService.getActivePeriodeIdForUnit(level, unitId ?? null);
      activePeriode = { ...activePeriode, isActive: resolvedId === activePeriode.id };
    }

    return {
      unitInfo,
      unitLevel: level,
      periode: activePeriode || null,
      pengurusCount: kepengurusans.length,
      memberCount,
      pengurus: kepengurusans.map((k) => ({
        id: k.id,
        nama: k.user?.namaLengkap || '-',
        fotoPath: null,
        jabatan: k.jabatan.nama,
        jabatanUrutan: k.jabatan.urutan,
        parentId: k.parentId,
        status: 'aktif',
        distrik: k.distrik?.nama || null,
        wilayah: k.wilayah?.nama || null,
        ranting: k.ranting?.nama || null,
        nasional: k.nasional?.nama || null,
      })),
    };
  }

  async searchKepengurusan(q: string) {
    if (!q || q.trim().length < 2) return [];

    const search = q.trim();

    const results = await this.prisma.kepengurusan.findMany({
      where: {
        status: 'approved',
        OR: [
          {
            user: { namaLengkap: { contains: search, mode: 'insensitive' } },
          },
          {
            jabatan: { nama: { contains: search, mode: 'insensitive' } },
          },
        ],
      },
      include: {
        user: { select: { id: true, namaLengkap: true } },
        jabatan: { select: { nama: true } },
        periode: { select: { nama: true, isActive: true } },
        nasional: { select: { id: true, nama: true } },
        distrik: { select: { id: true, nama: true } },
        wilayah: { select: { id: true, nama: true } },
        ranting: { select: { id: true, nama: true } },
      },
      take: 20,
    });

    return results.map((k) => ({
      id: k.id,
      nama: k.user?.namaLengkap || '-',
      fotoPath: null,
      jabatan: k.jabatan.nama,
      periode: k.periode.nama,
      periodeId: k.periodeId,
      level: k.rantingId
        ? 'ranting'
        : k.wilayahId
          ? 'wilayah'
          : k.distrikId
            ? 'distrik'
            : 'nasional',
      unitId: k.rantingId || k.wilayahId || k.distrikId || k.nasionalId,
      unitName: k.ranting?.nama || k.wilayah?.nama || k.distrik?.nama || k.nasional?.nama || '-',
    }));
  }

  async getUnitChildren(level: Level, unitId: string) {
    if (level === 'nasional') {
      const distriks = await this.prisma.distrik.findMany({
        where: { isVisible: true },
        select: { id: true, nama: true, kodeDistrik: true },
        orderBy: { nama: 'asc' },
      });
      return { level: 'distrik', items: distriks };
    }

    if (level === 'distrik') {
      const wilayahs = await this.prisma.wilayah.findMany({
        where: { distrikId: unitId, isVisible: true },
        select: { id: true, nama: true, kodeWilayah: true },
        orderBy: { nama: 'asc' },
      });
      return { level: 'wilayah', items: wilayahs };
    }

    if (level === 'wilayah') {
      const rantings = await this.prisma.ranting.findMany({
        where: { wilayahId: unitId, isVisible: true },
        select: { id: true, nama: true, kodeRanting: true },
        orderBy: { nama: 'asc' },
      });
      return { level: 'ranting', items: rantings };
    }

    // Ranting has no children
    return { level: null, items: [] };
  }

  async getClaimTracking(token: string) {
    const claim = await this.prisma.klaim.findUnique({
      where: { trackingToken: token },
      select: {
        id: true,
        namaLengkap: true,
        status: true,
        currentStage: true,
        createdAt: true,
        updatedAt: true,
        ranting: { select: { nama: true } },
        approvalHistories: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            stage: true,
            action: true,
            actorRole: true,
            catatan: true,
            createdAt: true,
          },
        },
      },
    });

    if (!claim) {
      throw new NotFoundException('Klaim tidak ditemukan');
    }

    return claim;
  }

  async getTingkatan() {
    return this.prisma.tingkatan.findMany({
      select: { id: true, nama: true, urutan: true, stripCount: true, stripWarna: true },
      orderBy: [{ urutan: 'asc' }, { nama: 'asc' }],
    });
  }

  async getMobileAppInfo() {
    const setting = await this.prisma.setting.findUnique({ where: { key: 'mobile_update' } });
    const val = (setting?.value as Record<string, unknown>) ?? {};
    return {
      enabled: val.enabled ?? false,
      versionCode: val.versionCode ?? 0,
      versionName: val.versionName ?? '0.0.0',
      minVersionCode: val.minVersionCode ?? 0,
      changelog: val.changelog ?? '',
      apkUrl: val.apkUrl ?? '',
    };
  }
}
