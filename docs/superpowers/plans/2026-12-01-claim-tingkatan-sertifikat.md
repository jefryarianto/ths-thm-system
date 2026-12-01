# Tingkatan Klaim & Sertifikat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` atau `superpowers:executing-plans`. Steps memakai checkbox (`- [ ]`) syntax untuk tracking.

**Goal:** Menambahkan pilihan tingkatan pada semua form klaim anggota dan mewajibkan upload sertifikat tingkatan untuk Tamtama ke atas.

**Architecture:** `Klaim` menyimpan `tingkat` sebagai string tervalidasi ke tabel `Tingkatan`. Sertifikat disimpan sebagai `BuktiKeanggotaan` dengan `tipe='sertifikat_tingkatan'`. Validasi dilakukan saat submit dan sekali lagi saat approval final, sehingga klaim bulk/legacy tidak bisa lolos tanpa sertifikat.

**Tech Stack:** NestJS, Prisma, Next.js, Flutter, Playwright, Vitest, Jest.

**Spec:** Requirement dari percakapan ini; belum ada design doc terpisah.

## Global Constraints

- Jangan menambah komentar kode baru.
- Jangan mengubah `kta_mobile/` kecuali diminta.
- Jangan menjalankan `flutter analyze` atau `dart format` repo-wide.
- Eksekusi native di `master`, bukan worktree.
- E2E dan test berat dijalankan lewat monkey subagent; main agent tidak menjalankan focused tests langsung.
- Jangan commit/push tanpa izin eksplisit.
- Tingkatan wajib untuk klaim `keanggotaan` baru.
- Tamtama ke atas ditentukan dari `Tingkatan.urutan`, bukan daftar nama hardcode.
- Sertifikat wajib dicek saat submit dan saat approval final.
- Klaim lama dengan `tingkat = null` tetap boleh diproses; tidak ada backfill.

## Review Focus

- Klien lama yang belum mengirim `tingkat` akan mendapat `400 Pilih tingkatan`.
- `Tingkatan.urutan` berubah-ubah; ambang harus selalu dibaca dari baris `Tamtama`.
- Mode pembuktian `cerita` tetap wajib sertifikat untuk Tamtama ke atas.
- Bulk claim tidak punya upload per baris; sertifikat harus bisa diunggah dari detail klaim sebelum approval final.
- Batas total file upload naik dari 6 menjadi 7: 3 bukti + 3 dokumen + 1 sertifikat tingkatan.

## File Structure

**API**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/<timestamp>_add_claim_tingkat/migration.sql`
- Modify: `apps/api/src/modules/claims/dto/claim.dto.ts`
- Modify: `apps/api/src/modules/claims/claims.controller.ts`
- Modify: `apps/api/src/modules/claims/claims.service.ts`
- Modify: `apps/api/src/common/utils/claim-upload.util.ts`
- Modify: `apps/api/src/modules/public/public.controller.ts`
- Modify: `apps/api/src/modules/public/public.service.ts`
- Tests: `claims.service.spec.ts`, `claims.approval.spec.ts`, `claims.controller.spec.ts`, `public.service.spec.ts`

**Web**
- Modify: `apps/web/src/components/claims/public-claim-payload.ts`
- Modify: `apps/web/src/components/claims/claim-form-validation.ts`
- Modify: `apps/web/src/components/claims/admin-claim-form-data.ts`
- Modify: `apps/web/src/components/claims/bulk.ts`
- Modify: `apps/web/app/klaim/page.tsx`
- Modify: `apps/web/app/(dashboard)/claims/new/page.tsx`
- Modify: `apps/web/app/(dashboard)/claims/bulk/page.tsx`
- Modify: `apps/web/app/(dashboard)/claims/[id]/page.tsx`
- Tests: `claim-form-validation.test.ts`, `bulk.test.ts`, `public-pages.spec.ts`

**Mobile**
- Modify: `apps/mobile_flutter/lib/core/constants/app_constants.dart`
- Modify: `apps/mobile_flutter/lib/logic/claim/claim_event.dart`
- Modify: `apps/mobile_flutter/lib/logic/claim/claim_payload.dart`
- Modify: `apps/mobile_flutter/lib/logic/claim/claim_bloc.dart`
- Modify: `apps/mobile_flutter/lib/presentation/screens/claim_account_form_screen.dart`
- Create: `apps/mobile_flutter/lib/presentation/widgets/tingkatan_fields.dart`
- Tests: `claim_payload_test.dart`, `claim_account_form_test.dart`

---

## Task 1: Public Tingkatan Endpoint

**Files:**
- Modify: `apps/api/src/modules/public/public.controller.ts:152`
- Modify: `apps/api/src/modules/public/public.service.ts:452`
- Test: `apps/api/src/modules/public/public.service.spec.ts`

**Interfaces:**
- Produces: `PublicService.getTingkatan(): Promise<Array<{ id: string; nama: string; urutan: number; stripCount: number; stripWarna: string }>>`
- Produces: `GET /api/public/tingkatan` → `{ success: true, data: Tingkatan[] }`

- [ ] **Step 1: Tulis test gagal**

Tambahkan test `getTingkatan returns rows ordered by urutan` dengan mock `prisma.tingkatan.findMany` mengembalikan `Tamtama` lalu `Pratama`, dan assert urutan hasil tetap sesuai `orderBy: [{ urutan: 'asc' }, { nama: 'asc' }]`.

- [ ] **Step 2: Jalankan test**

Run: `pnpm --filter @ths-thm/api test -- --runInBand src/modules/public/public.service.spec.ts`
Expected: FAIL karena `getTingkatan` belum ada.

- [ ] **Step 3: Implementasi**

Tambahkan `getTingkatan()` di `PublicService` dengan `select: { id: true, nama: true, urutan: true, stripCount: true, stripWarna: true }`.

Tambahkan handler `@Public() @Get('tingkatan')` di `PublicController` yang mengembalikan `{ success: true, data }`.

- [ ] **Step 4: Jalankan test**

Run: `pnpm --filter @ths-thm/api test -- --runInBand src/modules/public/public.service.spec.ts`
Expected: PASS.

---

## Task 2: Schema, Migration, DTO, dan Upload Contract

**Files:**
- Modify: `apps/api/prisma/schema.prisma:434-479`
- Create: `apps/api/prisma/migrations/<timestamp>_add_claim_tingkat/migration.sql`
- Modify: `apps/api/src/modules/claims/dto/claim.dto.ts:52-168`
- Modify: `apps/api/src/modules/claims/claims.controller.ts:42-113`
- Modify: `apps/api/src/common/utils/claim-upload.util.ts:27-35,106-109`

**Interfaces:**
- Produces: `Klaim.tingkat String?`
- Produces: `CreateClaimDto.tingkat?: string`
- Produces: multipart field `sertifikatTingkatanFile` max 1
- Produces: total Multer file limit `7`

- [ ] **Step 1: Tambah kolom schema**

Di model `Klaim`, tambahkan `tingkat String?` dekat `pekerjaan`/`pelantikan`.

- [ ] **Step 2: Buat migration**

Buat migration SQL:

```sql
ALTER TABLE "klaim" ADD COLUMN "tingkat" TEXT;
```

- [ ] **Step 3: Update DTO**

Tambahkan:

```ts
@ApiPropertyOptional({ description: 'Tingkatan anggota', maxLength: 50 })
@IsOptional()
@IsString()
@MaxLength(50)
tingkat?: string;

@ApiPropertyOptional({ description: 'Sertifikat tingkatan (max 1 file)' })
@IsOptional()
sertifikatTingkatanFile?: Express.Multer.File[];
```

Perluas union tipe bukti menjadi `'sertifikat' | 'kartu_anggota' | 'sertifikat_tingkatan'`.

- [ ] **Step 4: Update controller**

Di `FileFieldsInterceptor` tambahkan `{ name: 'sertifikatTingkatanFile', maxCount: 1 }`.

Update `@ApiBody` agar memuat `tingkat` dan `sertifikatTingkatanFile`.

Update tipe parameter `files` dan teruskan ke `service.create`.

- [ ] **Step 5: Update limit upload**

Di `buildClaimUploadOptions()` ubah `limits.files` dari `6` menjadi `7`.

Tambahkan konstanta `MAX_SERTIFIKAT_TINGKATAN_FILES = 1`.

- [ ] **Step 6: Generate Prisma client**

Run: `pnpm --filter @ths-thm/api exec prisma generate`
Expected: sukses tanpa error.

---

## Task 3: Validasi Tingkatan Saat Create

**Files:**
- Modify: `apps/api/src/modules/claims/claims.service.ts:126-197,270-287,559-581`
- Test: `apps/api/src/modules/claims/claims.service.spec.ts`

**Interfaces:**
- Produces: `private async validateTingkatan(tingkat: string): Promise<TingkatanRow>`
- Produces: `private async requiresSertifikatTingkatan(tingkat: string): Promise<boolean>`
- Changes: `validateClaimEvidence(dto, files): Promise<void>`
- Changes: `saveBuktiFiles(klaimId, files, tipe)` menerima `'sertifikat_tingkatan'`

- [ ] **Step 1: Tulis test gagal**

Tambahkan test:

- `rejects keanggotaan claim without tingkat` → `BadRequestException('Pilih tingkatan')`
- `rejects unknown tingkat` → `BadRequestException('Tingkatan tidak ditemukan')`
- `accepts Pratama without certificate`
- `rejects Tamtama without certificate` → `BadRequestException('Sertifikat tingkatan wajib diunggah untuk Tamtama ke atas')`
- `persists tingkat and saves certificate as sertifikat_tingkatan`

Mock `mockPrisma.tingkatan.findUnique` untuk `Pratama` urutan 1, `Tamtama` urutan 2.

- [ ] **Step 2: Jalankan test**

Run: `pnpm --filter @ths-thm/api test -- --runInBand src/modules/claims/claims.service.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi validasi**

Ubah `validateClaimEvidence` menjadi async. Untuk `tipe === 'keanggotaan'`:

1. Ambil `tingkat = dto.tingkat?.trim()`.
2. Jika kosong, lempar `BadRequestException('Pilih tingkatan')`.
3. Cari `prisma.tingkatan.findUnique({ where: { nama: tingkat } })`; jika null, lempar `BadRequestException('Tingkatan tidak ditemukan')`.
4. Cari baris `Tamtama`; jika `selected.urutan >= tamtama.urutan` dan `files?.sertifikatTingkatanFile?.length` kosong, lempar `BadRequestException('Sertifikat tingkatan wajib diunggah untuk Tamtama ke atas')`.
5. Validasi `modeBukti` yang sudah ada tetap berjalan.

Jika baris `Tamtama` tidak ada, gunakan fallback urutan `['Anggota','Pratama','Tamtama','Muda','Madya','Utama']` dan anggap `Tamtama` = indeks 2.

- [ ] **Step 4: Simpan file sertifikat**

Di `create()`:

- Tambahkan `sertifikatTingkatanFile` ke `uploadFields`.
- Setelah `saveBuktiFiles`, jika ada `files.sertifikatTingkatanFile`, panggil `saveBuktiFiles(claim.id, files.sertifikatTingkatanFile, 'sertifikat_tingkatan')`.

Perluas tipe `saveBuktiFiles` dan `addBuktiFiles`.

- [ ] **Step 5: Jalankan test**

Run: `pnpm --filter @ths-thm/api test -- --runInBand src/modules/claims/claims.service.spec.ts`
Expected: PASS.

---

## Task 4: Approval Final Gate + Copy ke Anggota

**Files:**
- Modify: `apps/api/src/modules/claims/claims.service.ts:402-503`
- Test: `apps/api/src/modules/claims/claims.approval.spec.ts`

**Interfaces:**
- Consumes: `requiresSertifikatTingkatan(tingkat)`
- Changes: `approve()` memuat `buktiKeanggotaan`
- Produces: `anggota.create` menerima `tingkat: claim.tingkat`

- [ ] **Step 1: Tulis test gagal**

Tambahkan test:

- `copies claim tingkat into the new anggota` → assert `anggota.create` dipanggil dengan `tingkat: 'Muda'`.
- `rejects final approval for Tamtama+ without certificate` → `BadRequestException('Sertifikat tingkatan wajib diunggah sebelum klaim disetujui')`.
- `allows final approval for Pratama without certificate`.
- `allows legacy claim with null tingkat`.

- [ ] **Step 2: Jalankan test**

Run: `pnpm --filter @ths-thm/api test -- --runInBand src/modules/claims/claims.approval.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Di `approve()`, tambahkan `buktiKeanggotaan: { select: { tipe: true } }` ke `findUnique`.

Sebelum transaksi final:

```ts
if (claim.tingkat && await this.requiresSertifikatTingkatan(claim.tingkat)) {
  const hasCertificate = claim.buktiKeanggotaan.some(
    (file) => file.tipe === 'sertifikat_tingkatan',
  );
  if (!hasCertificate) {
    throw new BadRequestException('Sertifikat tingkatan wajib diunggah sebelum klaim disetujui');
  }
}
```

Tambahkan `tingkat: claim.tingkat` ke `tx.anggota.create`.

- [ ] **Step 4: Jalankan test**

Run: `pnpm --filter @ths-thm/api test -- --runInBand src/modules/claims/claims.approval.spec.ts`
Expected: PASS.

---

## Task 5: Bulk Claim Tingkatan + Upload Sertifikat di Detail

**Files:**
- Modify: `apps/api/src/modules/claims/claims.service.ts:199-268`
- Modify: `apps/api/src/modules/claims/claims.controller.ts:165-179`
- Modify: `apps/web/src/components/claims/bulk.ts`
- Modify: `apps/web/app/(dashboard)/claims/bulk/page.tsx`
- Modify: `apps/web/app/(dashboard)/claims/[id]/page.tsx`
- Test: `apps/web/src/components/claims/__tests__/bulk.test.ts`

**Interfaces:**
- Produces: `BulkClaimRow.tingkat: string`
- Produces: `POST /claims/:id/bukti` menerima `tipe='sertifikat_tingkatan'`
- Produces: detail page certificate upload card

- [ ] **Step 1: Tulis test bulk gagal**

Tambahkan test:

- `validateBulkRows requires tingkat per row`
- `buildBulkPayload includes tingkat`

- [ ] **Step 2: Jalankan test**

Run: `pnpm --filter @ths-thm/web test -- --run src/components/claims/__tests__/bulk.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi bulk web**

Tambahkan `tingkat` ke `BulkClaimRow`, `emptyRow`, validasi, dan payload. Tambahkan select tingkatan per baris, opsi diambil dari `/public/tingkatan`.

- [ ] **Step 4: Implementasi bulk API**

Di `createBulk()`, validasi setiap baris `keanggotaan`:

- `tingkat` wajib.
- `tingkat` harus ada di tabel `Tingkatan`.

Jangan wajibkan file di bulk; file menyusul lewat detail klaim.

- [ ] **Step 5: Implementasi detail upload**

Di `apps/web/app/(dashboard)/claims/[id]/page.tsx`:

- Tambahkan `tingkat?: string | null` ke `ClaimDetail`.
- Tampilkan tingkatan pada blok data pemohon.
- Label `sertifikat_tingkatan` menjadi `Sertifikat Tingkatan`.
- Tampilkan `FileUploadZone` max 1 jika tingkatan memerlukan sertifikat dan belum ada file.
- Upload ke `POST /api/claims/:id/bukti` dengan `tipe=sertifikat_tingkatan`.
- Refresh detail setelah sukses.

- [ ] **Step 6: Jalankan test**

Run: `pnpm --filter @ths-thm/web test -- --run src/components/claims/__tests__/bulk.test.ts`
Expected: PASS.

---

## Task 6: Web Shared Helpers

**Files:**
- Modify: `apps/web/src/components/claims/public-claim-payload.ts`
- Modify: `apps/web/src/components/claims/claim-form-validation.ts`
- Modify: `apps/web/src/components/claims/admin-claim-form-data.ts`
- Test: `apps/web/src/components/claims/__tests__/claim-form-validation.test.ts`

**Interfaces:**
- Produces: `PublicClaimFormValues.tingkat: string`
- Produces: `buildPublicClaimFormData(form, rantingId, buktiFiles, sertifikatTingkatanFile?: PublicClaimFile)`
- Produces: `validateClaimForm(form, org, buktiFileCount, options?: { sertifikatTingkatanFileCount?: number; sertifikatTingkatanRequired?: boolean })`

- [ ] **Step 1: Tulis test gagal**

Tambahkan test:

- `requires tingkat`
- `requires certificate when selected tingkatan is Tamtama or above`
- `does not require certificate for Pratama`
- existing `validForm` ditambah `tingkat: 'Pratama'`.

Expected error strings:

- `Pilih tingkatan`
- `Sertifikat tingkatan wajib diunggah untuk Tamtama ke atas`

- [ ] **Step 2: Jalankan test**

Run: `pnpm --filter @ths-thm/web test -- --run src/components/claims/__tests__/claim-form-validation.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Tambahkan `tingkat` ke form values dan FormData.

Tambahkan parameter `sertifikatTingkatanFile` ke builder dan append sebagai `sertifikatTingkatanFile`.

Tambahkan validasi tingkat dan sertifikat.

- [ ] **Step 4: Jalankan test**

Run: `pnpm --filter @ths-thm/web test -- --run src/components/claims/__tests__/claim-form-validation.test.ts`
Expected: PASS.

---

## Task 7: Web Public dan Admin Forms

**Files:**
- Modify: `apps/web/app/klaim/page.tsx`
- Modify: `apps/web/app/(dashboard)/claims/new/page.tsx`
- Modify: `apps/web/e2e/public-pages.spec.ts`

**Interfaces:**
- Consumes: `GET /api/public/tingkatan`
- Consumes: `buildPublicClaimFormData(..., sertifikatTingkatanFile)`
- Consumes: `validateClaimForm(..., options)`

- [ ] **Step 1: Update E2E mock**

Di `mockPublicApis`, tambahkan:

```ts
await page.route('**/api/public/tingkatan*', emptyOk([]));
```

- [ ] **Step 2: Tulis E2E gagal**

Tambahkan test:

- Memilih `Tamtama` menampilkan input `Sertifikat Tingkatan`.
- Memilih `Pratama` menyembunyikan input sertifikat.
- Isi form valid tanpa tingkat menampilkan `Pilih tingkatan`.

- [ ] **Step 3: Jalankan E2E**

Run: `pnpm --filter @ths-thm/web test:e2e:web:ci --grep "formulir klaim publik"`
Expected: FAIL.

- [ ] **Step 4: Implementasi public form**

Di `apps/web/app/klaim/page.tsx`:

- Tambahkan state `tingkatanList`, `tingkat`, `sertifikatTingkatanFiles`.
- Fetch `${PUBLIC_API_URL}/api/public/tingkatan`.
- Tambahkan select `Tingkatan *`.
- Hitung `requiresSertifikat` dari `Tingkatan.urutan >= urutan Tamtama`.
- Tampilkan `FileUploadZone` max 1 hanya saat wajib.
- Kirim file ke builder.
- Reset file saat pilihan turun di bawah Tamtama.

- [ ] **Step 5: Implementasi admin form**

Di `apps/web/app/(dashboard)/claims/new/page.tsx`:

- Fetch `apiClient.get('/public/tingkatan')`.
- Tambahkan state dan select yang sama.
- Gunakan `FileUploadZone` max 1.
- Kirim lewat `buildAdminClaimFormData`.
- Update `admin-claim-form-data.ts` agar meneruskan file sertifikat.

- [ ] **Step 6: Jalankan E2E**

Run: `pnpm --filter @ths-thm/web test:e2e:web:ci --grep "formulir klaim publik"`
Expected: PASS.

---

## Task 8: Mobile Form

**Files:**
- Modify: `apps/mobile_flutter/lib/core/constants/app_constants.dart:50-53`
- Modify: `apps/mobile_flutter/lib/logic/claim/claim_event.dart:17-68`
- Modify: `apps/mobile_flutter/lib/logic/claim/claim_payload.dart`
- Modify: `apps/mobile_flutter/lib/logic/claim/claim_bloc.dart:69-95`
- Create: `apps/mobile_flutter/lib/presentation/widgets/tingkatan_fields.dart`
- Modify: `apps/mobile_flutter/lib/presentation/screens/claim_account_form_screen.dart`
- Test: `apps/mobile_flutter/test/claim_payload_test.dart`
- Test: `apps/mobile_flutter/test/claim_account_form_test.dart`

**Interfaces:**
- Produces: `AppConstants.publicTingkatan = '$baseUrl/public/tingkatan'`
- Produces: `TingkatanOption { String nama; int urutan; }`
- Produces: `TingkatanFields({ required ValueChanged<TingkatanOption?> onChanged, Future<dynamic> Function(String url)? fetch })`
- Changes: `ClaimCreateRequested.tingkat: String?`
- Changes: `ClaimCreateRequested.sertifikatTingkatanPath: String?`
- Changes: `buildClaimFormData` mengirim `sertifikatTingkatanFile`

- [ ] **Step 1: Tulis test payload gagal**

Tambahkan test:

- `buildClaimFields sends tingkat`
- `buildClaimFormData sends sertifikatTingkatanFile`
- `buildClaimFormData rejects more than 1 certificate`

- [ ] **Step 2: Jalankan test**

Run: `flutter test test/claim_payload_test.dart`
Expected: FAIL.

- [ ] **Step 3: Implementasi event/payload**

Tambahkan field `tingkat` dan `sertifikatTingkatanPath` ke `ClaimCreateRequested`.

Di `buildClaimFields`, masukkan `tingkat` jika tidak null.

Di `buildClaimFormData`, jika path sertifikat ada:

- validasi maksimal 1,
- tambahkan `MultipartFile.fromFile` dengan key `sertifikatTingkatanFile`.

- [ ] **Step 4: Implementasi mode cerita + sertifikat**

Di `ClaimBloc._onCreateRequested`, gunakan FormData jika:

```dart
event.modeBukti == 'unggah' || event.sertifikatTingkatanPath != null
```

Jika tidak, tetap kirim JSON seperti sekarang.

- [ ] **Step 5: Implementasi widget tingkatan**

Buat `tingkatan_fields.dart`:

- Fetch `AppConstants.publicTingkatan`.
- Parse `response.data['data']`.
- Tampilkan `DropdownButtonFormField<String>` berisi `nama`.
- Panggil `onChanged` dengan `TingkatanOption?`.
- Sediakan `fetch` seam untuk test.

- [ ] **Step 6: Implementasi screen**

Di `claim_account_form_screen.dart`:

- Tambahkan state `_tingkat`, `_requiresSertifikat`, `_sertifikatPath`.
- Pasang `TingkatanFields` setelah field pelantikan/dadar.
- Tampilkan tombol pilih sertifikat jika `_requiresSertifikat`.
- Validasi: `_tingkat` wajib; jika `_requiresSertifikat` dan `_sertifikatPath == null`, tampilkan `Sertifikat tingkatan wajib diunggah untuk Tamtama ke atas`.
- Batasi 1 file, 5MB, JPG/PNG/WebP/PDF.
- Kirim field baru ke `ClaimCreateRequested`.

Tambahkan parameter opsional `fetchTingkatan` pada screen untuk test widget.

- [ ] **Step 7: Jalankan test**

Run: `flutter test test/claim_payload_test.dart test/claim_account_form_test.dart`
Expected: PASS.

---

## Task 9: Verifikasi Penuh

- [ ] **Step 1: Typecheck API**

Run: `pnpm --filter @ths-thm/api typecheck`
Expected: PASS.

- [ ] **Step 2: Test API**

Run: `pnpm --filter @ths-thm/api test`
Expected: semua suite PASS.

- [ ] **Step 3: Web typecheck dan lint**

Run: `pnpm --filter @ths-thm/web typecheck`
Expected: PASS.

Run: `pnpm --filter @ths-thm/web lint`
Expected: 0 error; warning yang sudah ada boleh tetap.

- [ ] **Step 4: Test web**

Run: `pnpm --filter @ths-thm/web test`
Expected: PASS.

- [ ] **Step 5: E2E klaim publik**

Run: `pnpm --filter @ths-thm/web test:e2e:web:ci --grep "formulir klaim publik"`
Expected: PASS.

- [ ] **Step 6: Verifikasi migrasi**

Jalankan Postgres bersih, lalu:

Run: `pnpm --filter @ths-thm/api exec prisma migrate deploy`
Expected: seluruh migration sukses, termasuk migration `add_claim_tingkat`.

- [ ] **Step 7: Mobile focused tests**

Lewat monkey subagent:

Run: `flutter test test/claim_payload_test.dart test/claim_account_form_test.dart`
Expected: PASS.

- [ ] **Step 8: Review diff**

Periksa `git diff` dan `git status`. Pastikan tidak ada perubahan di `kta_mobile/`, tidak ada komentar kode baru, dan tidak ada file rahasia.

- [ ] **Step 9: Minta izin commit**

Berhenti. Jangan commit/push sampai user memberikan izin eksplisit.
