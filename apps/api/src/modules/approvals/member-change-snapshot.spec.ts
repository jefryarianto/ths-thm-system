import { buildMemberChangeSnapshot } from './member-change-snapshot';

const currentUser = {
  id: 'u-1',
  namaLengkap: 'Siti Aminah',
  email: 'siti@test.com',
};

const currentAnggota = {
  id: 'a-1',
  namaLengkap: 'Siti Aminah',
  email: 'siti@test.com',
  noHp: '081234567890',
  alamat: 'Jl. Melati',
  tempatLahir: 'Jakarta',
  tanggalLahir: new Date('1990-01-02T00:00:00.000Z'),
  pekerjaan: 'Guru',
  pelantikan: '2020-01-01',
  fotoPath: 'old.jpg',
};

type SnapshotInput = {
  userId: string;
  anggotaId: string;
  currentUser: Record<string, unknown>;
  currentAnggota: Record<string, unknown>;
  proposedUser: Record<string, unknown>;
  proposedAnggota: Record<string, unknown>;
  proposedStatusData: { after: string; missingFieldsAfter: string[] };
  photo?: { beforePath: string | null; afterPath: string | null };
};

const baseInput = (): SnapshotInput => ({
  userId: 'u-1',
  anggotaId: 'a-1',
  currentUser: { ...currentUser },
  currentAnggota: { ...currentAnggota },
  proposedUser: { ...currentUser },
  proposedAnggota: { ...currentAnggota },
  proposedStatusData: { after: 'complete', missingFieldsAfter: [] },
});

describe('buildMemberChangeSnapshot', () => {
  it('returns empty changes when proposed values equal current values', () => {
    const snapshot = buildMemberChangeSnapshot(baseInput());

    expect(snapshot.changes).toEqual([]);
  });

  it('uses current approved values as before when resubmitting a pending change', () => {
    const input = baseInput();
    input.proposedAnggota.tempatLahir = 'Surabaya';

    const snapshot = buildMemberChangeSnapshot(input);

    expect(snapshot.changes).toEqual([
      expect.objectContaining({
        entity: 'Anggota',
        field: 'tempatLahir',
        label: 'Tempat lahir',
        before: 'Jakarta',
        after: 'Surabaya',
      }),
    ]);
    expect(snapshot.before.Anggota.tempatLahir).toBe('Jakarta');
    expect(snapshot.after.Anggota.tempatLahir).toBe('Surabaya');
  });

  it('formats tanggalLahir as yyyy-MM-dd', () => {
    const input = baseInput();
    input.proposedAnggota.tanggalLahir = '1991-03-04';

    const snapshot = buildMemberChangeSnapshot(input);

    expect(snapshot.changes).toEqual([
      expect.objectContaining({
        field: 'tanggalLahir',
        label: 'Tanggal lahir',
        before: '1990-01-02',
        after: '1991-03-04',
      }),
    ]);
  });

  it('stores only whitelisted fields in snapshot before and after', () => {
    const input = baseInput();
    input.currentUser = {
      ...currentUser,
      passwordHash: 'secret-hash',
      refreshToken: 'secret-token',
      totpSecret: 'secret-totp',
    };
    input.proposedUser = { ...input.currentUser };
    input.currentAnggota = { ...currentAnggota, internalNote: 'secret-note' };
    input.proposedAnggota = { ...input.currentAnggota };

    const snapshot = buildMemberChangeSnapshot(input);

    expect(snapshot.before.User).toEqual({
      id: 'u-1',
      namaLengkap: 'Siti Aminah',
      email: 'siti@test.com',
    });
    expect(snapshot.before.Anggota).not.toHaveProperty('internalNote');
    expect(JSON.stringify(snapshot)).not.toContain('secret-');
  });

  it('includes foto profil change when photo paths differ', () => {
    const input = baseInput();
    input.proposedAnggota.fotoPath = 'new.jpg';
    input.photo = { beforePath: 'old.jpg', afterPath: 'new.jpg' };

    const snapshot = buildMemberChangeSnapshot(input);

    expect(snapshot.changes).toEqual([
      expect.objectContaining({
        field: 'fotoPath',
        label: 'Foto profil',
        before: 'old.jpg',
        after: 'new.jpg',
      }),
    ]);
    expect(snapshot.photo).toEqual({ beforePath: 'old.jpg', afterPath: 'new.jpg' });
  });
});
