interface MemberChange {
  entity: string;
  field: string;
  label: string;
  before: string | null;
  after: string | null;
}

interface MemberChangePayload {
  kind: 'member_profile_update';
  changes: MemberChange[];
}

function isMemberChangePayload(payload: unknown): payload is MemberChangePayload {
  if (!payload || typeof payload !== 'object') return false;
  const candidate = payload as Partial<MemberChangePayload>;
  return (
    candidate.kind === 'member_profile_update' &&
    Array.isArray(candidate.changes) &&
    candidate.changes.every(
      (change) =>
        !!change &&
        typeof change.entity === 'string' &&
        typeof change.field === 'string' &&
        typeof change.label === 'string',
    )
  );
}

export function memberChangeSummary(payload: unknown): string | null {
  if (!isMemberChangePayload(payload)) return null;
  return `${payload.changes.length} field diubah`;
}

export default function MemberChangeDiff({ payload }: { payload: unknown }) {
  if (!isMemberChangePayload(payload)) return null;

  return (
    <section className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
      <div className="p-6 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white">
            Perubahan Data Anggota
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Periksa data lama dan data usulan sebelum mengambil keputusan.
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-400">
          Belum diterapkan
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-gray-900/40 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <tr>
              <th className="px-6 py-3 font-medium">Field</th>
              <th className="px-6 py-3 font-medium">Sebelum</th>
              <th className="px-6 py-3 font-medium">Sesudah</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
            {payload.changes.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-6 py-4 text-gray-500 dark:text-gray-400">
                  Tidak ada field yang diubah.
                </td>
              </tr>
            ) : (
              payload.changes.map((change, index) => (
                <tr key={`${change.entity}-${change.field}-${index}`}>
                  <td className="px-6 py-3 align-top">
                    <span className="font-medium text-gray-900 dark:text-white">
                      {change.label}
                    </span>
                    <span className="block text-xs text-gray-400 dark:text-gray-500">
                      {change.entity}
                    </span>
                  </td>
                  <td className="px-6 py-3 align-top text-gray-600 dark:text-gray-300">
                    {change.before ?? '—'}
                  </td>
                  <td className="px-6 py-3 align-top font-medium text-green-700 dark:text-green-400">
                    {change.after ?? '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
