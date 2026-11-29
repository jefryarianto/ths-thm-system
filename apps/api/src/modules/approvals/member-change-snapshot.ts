export type SnapshotEntity = 'User' | 'Anggota';

export interface SnapshotChange {
  entity: SnapshotEntity;
  field: string;
  label: string;
  before: string | null;
  after: string | null;
}

export interface MemberChangeSnapshot {
  kind: 'member_profile_update';
  userId: string;
  anggotaId: string;
  submittedAt: string;
  before: {
    User: Record<string, unknown>;
    Anggota: Record<string, unknown>;
  };
  after: {
    User: Record<string, unknown>;
    Anggota: Record<string, unknown>;
  };
  statusData: {
    before: string;
    after: string;
    missingFieldsAfter: string[];
  };
  changes: SnapshotChange[];
  photo?: { beforePath: string | null; afterPath: string | null };
}

export interface BuildMemberChangeSnapshotInput {
  userId: string;
  anggotaId: string;
  currentUser: Record<string, unknown>;
  currentAnggota: Record<string, unknown>;
  proposedUser: Record<string, unknown>;
  proposedAnggota: Record<string, unknown>;
  proposedStatusData: { after: string; missingFieldsAfter: string[] };
  photo?: { beforePath: string | null; afterPath: string | null };
}

const FIELD_LABELS: Record<string, string> = {
  namaLengkap: 'Nama lengkap',
  email: 'Email',
  noHp: 'No. HP',
  alamat: 'Alamat',
  tempatLahir: 'Tempat lahir',
  tanggalLahir: 'Tanggal lahir',
  pekerjaan: 'Pekerjaan',
  pelantikan: 'Pelantikan',
  fotoPath: 'Foto profil',
};

const USER_FIELDS = ['namaLengkap', 'email'];
const ANGGOTA_FIELDS = [
  'namaLengkap',
  'email',
  'noHp',
  'alamat',
  'tempatLahir',
  'tanggalLahir',
  'pekerjaan',
  'pelantikan',
  'fotoPath',
];
const USER_SNAPSHOT_FIELDS = ['id', ...USER_FIELDS];
const ANGGOTA_SNAPSHOT_FIELDS = ['id', 'noHpNormalized', ...ANGGOTA_FIELDS];

function pickFields(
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

function displayValue(field: string, value: unknown): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (field === 'tanggalLahir') {
    if (value instanceof Date) {
      return value.toISOString().slice(0, 10);
    }
    return String(value).slice(0, 10);
  }
  return String(value);
}

function collectChanges(
  entity: SnapshotEntity,
  fields: string[],
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): SnapshotChange[] {
  return fields.reduce<SnapshotChange[]>((changes, field) => {
    const beforeValue = displayValue(field, before[field]);
    const afterValue = displayValue(field, after[field]);
    if (beforeValue === afterValue) {
      return changes;
    }
    changes.push({
      entity,
      field,
      label: FIELD_LABELS[field] ?? field,
      before: beforeValue,
      after: afterValue,
    });
    return changes;
  }, []);
}

export function buildMemberChangeSnapshot(
  input: BuildMemberChangeSnapshotInput,
): MemberChangeSnapshot {
  const beforeUser = pickFields(input.currentUser, USER_SNAPSHOT_FIELDS);
  const beforeAnggota = pickFields(input.currentAnggota, ANGGOTA_SNAPSHOT_FIELDS);
  const afterUser = pickFields(
    { ...input.currentUser, ...input.proposedUser },
    USER_SNAPSHOT_FIELDS,
  );
  const afterAnggota = pickFields(
    { ...input.currentAnggota, ...input.proposedAnggota },
    ANGGOTA_SNAPSHOT_FIELDS,
  );

  if (input.photo) {
    beforeAnggota.fotoPath = input.photo.beforePath;
    afterAnggota.fotoPath = input.photo.afterPath;
  }

  return {
    kind: 'member_profile_update',
    userId: input.userId,
    anggotaId: input.anggotaId,
    submittedAt: new Date().toISOString(),
    before: { User: beforeUser, Anggota: beforeAnggota },
    after: { User: afterUser, Anggota: afterAnggota },
    statusData: {
      before: String(input.currentAnggota.statusData ?? 'complete'),
      after: input.proposedStatusData.after,
      missingFieldsAfter: input.proposedStatusData.missingFieldsAfter,
    },
    changes: [
      ...collectChanges('User', USER_FIELDS, beforeUser, afterUser),
      ...collectChanges('Anggota', ANGGOTA_FIELDS, beforeAnggota, afterAnggota),
    ],
    ...(input.photo ? { photo: input.photo } : {}),
  };
}
