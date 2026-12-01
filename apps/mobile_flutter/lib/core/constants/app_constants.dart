/// Konstanta aplikasi — base URL API & daftar endpoint.
///
/// Default disetel ke **produksi** (`https://ths-thm.cloud/api`) agar semua
/// build (termasuk `flutter run` tanpa argumen) langsung terhubung ke server
/// live. Untuk pengembangan lokal, override saat menjalankan:
/// ```sh
/// flutter run --dart-define=API_URL=http://10.0.2.2:3001/api
/// ```
///
/// PENTING: gunakan `https://ths-thm.cloud/api` (BUKAN `api.ths-thm.cloud`).
/// Sertifikat Let's Encrypt produksi hanya mencakup `ths-thm.cloud` dan
/// `www.ths-thm.cloud`; `api.ths-thm.cloud` tidak termasuk SAN sehingga semua
/// klien native (Flutter/Dart, curl, dsb.) gagal TLS dengan
/// `CERTIFICATE_VERIFY_FAILED: Hostname mismatch` — sebagaimana dilaporkan
/// apps/mobile_flutter (bug "Iuran Internal Server Error" versi Flutter).
/// Nginx produksi sudah mem-proxy `/api` ke container API (lihat
/// nginx/production.conf), dan aplikasi Expo memakai konvensi yang sama
/// (EXPO_PUBLIC_API_URL=https://ths-thm.cloud di .github/workflows/eas-build.yml).
class AppConstants {
  static const String baseUrl = String.fromEnvironment(
    'API_URL',
    defaultValue: 'https://ths-thm.cloud/api',
  );

  // Auth
  static const String authLogin = '$baseUrl/auth/login';
  static const String authRefresh = '$baseUrl/auth/refresh';
  static const String authForgot = '$baseUrl/auth/forgot';
  static const String authForceChangePassword =
      '$baseUrl/auth/force-change-password';
  static const String authChangePassword = '$baseUrl/auth/change-password';

  // ── Registrasi Calon Anggota (publik) ──
  static const String registrations = '$baseUrl/registrations';
  static String registrationById(String id) => '$baseUrl/registrations/$id';
  static String registrationApprove(String id) =>
      '$baseUrl/registrations/$id/approve';
  static String registrationReject(String id) =>
      '$baseUrl/registrations/$id/reject';
  static String registrationVerify(String id) =>
      '$baseUrl/registrations/$id/verify';

  // ── Klaim Akun Anggota ──
  static const String claims = '$baseUrl/claims';
  static String claimById(String id) => '$baseUrl/claims/$id';
  static String claimApprove(String id) => '$baseUrl/claims/$id/approve';
  static String claimReject(String id) => '$baseUrl/claims/$id/reject';
  static String claimProcess(String id) => '$baseUrl/claims/$id/process';

  // ── Struktur Organisasi (publik — dropdown distrik → wilayah → ranting) ──
  static const String publicDistrik = '$baseUrl/public/struktur/distrik';
  static const String publicWilayah = '$baseUrl/public/struktur/wilayah';
  static const String publicRanting = '$baseUrl/public/struktur/ranting';
  static const String publicTingkatan = '$baseUrl/public/tingkatan';

  // �� Feed publik beranda: berita + satuan beranda (public.controller) ��
  static const String publicBeranda = '$baseUrl/public/beranda';
  static const String publicBerita = '$baseUrl/public/berita';
  static String publicBeritaBySlug(String slug) =>
      '$baseUrl/public/berita/$slug';

  // Kegiatan/Agenda (ActivitiesController, scope member) ��
  static const String activities = '$baseUrl/activities';

  // Member
  static const String memberMe = '$baseUrl/members/me';
  static const String members = '$baseUrl/members';

  // Iuran
  static const String duesMe = '$baseUrl/dues/members/me';
  static const String duesLockStatus = '$baseUrl/dues/lock-status';
  static String duesUploadProof(String id) =>
      '$baseUrl/payments/$id/upload-proof';

  // Rekening tujuan pembayaran (GET /payments/bank-info, scope member)
  static const String paymentsBankInfo = '$baseUrl/payments/bank-info';

  // Dokumen
  static String memberDocuments(String id) => '$baseUrl/members/$id/documents';
  static String documentFile(String id) => '$baseUrl/documents/$id/file';

  // Notifikasi
  static const String notifications = '$baseUrl/notifications';

  // Kegiatan (Scan QR)
  static const String graduationsMe = '$baseUrl/graduations/invitations/me';
  static String graduationCheckIn(String id) =>
      '$baseUrl/graduations/$id/checkin';

  // ── Pendadaran (Graduations) ──
  // Daftar kegiatan yang ditugaskan untuk user login (penguji / admin_kegiatan).
  static const String graduationsMy = '$baseUrl/graduations/my';
  // Daftar semua pendadaran dalam scope (admin_distrik / admin_ranting / dst).
  static const String graduations = '$baseUrl/graduations';
  static String graduationById(String id) => '$baseUrl/graduations/$id';
  static String graduationParticipants(String id) =>
      '$baseUrl/graduations/$id/participants';
  static String graduationInvitations(String id) =>
      '$baseUrl/graduations/$id/invitations';
  static String graduationGenerateInvitations(String id) =>
      '$baseUrl/graduations/$id/invitations/generate';
  static String graduationConfirmInvitation(String id, String invitationId) =>
      '$baseUrl/graduations/$id/invitations/$invitationId/confirm';
  static String graduationExaminers(String id) =>
      '$baseUrl/graduations/$id/examiners';
  static String graduationExaminerCandidates(String id) =>
      '$baseUrl/graduations/$id/examiner-candidates';
  static String graduationReviewExaminer(String id, String penugasanId) =>
      '$baseUrl/graduations/$id/examiners/$penugasanId/review';
  static String graduationResults(String id) =>
      '$baseUrl/graduations/$id/results';
  static String graduationScores(String id) =>
      '$baseUrl/graduations/$id/scores';
  static String graduationScoreProgress(String id) =>
      '$baseUrl/graduations/$id/score-progress';
  static String graduationCheckInById(String id) =>
      '$baseUrl/graduations/$id/checkin';
  static String graduationQr(String id) => '$baseUrl/graduations/$id/qr';
  static String get assessmentsAspects => "$baseUrl/assessments/aspects";
  static String assessmentAspectById(String id) =>
      "$baseUrl/assessments/aspects/$id";

  static String get assessmentsItems => "$baseUrl/assessments/items";
  static String assessmentItemById(String id) => "$baseUrl/assessments/items/$id";
  static String get assessmentsScores => "$baseUrl/assessments/scores";

  // Alur input nilai penguji yg benar: via sesi ujian praktek
  // (aturan: semua penguji x semua aspek). POST bulk per penguji.
  static String graduationUjianPraktek(String id) =>
      '$baseUrl/graduations/$id/ujian-praktek';
  static String graduationUjianPraktekScore(String id, String ujianId) =>
      '$baseUrl/graduations/$id/ujian-praktek/$ujianId/score';
  // Agregat layar input nilai penguji: ujian aktif + aspek/item + peserta
  // + skor penguji pemanggil dalam satu respons (1 request, bukan 3).
  static String graduationMyScoreCard(String id) =>
      '$baseUrl/graduations/$id/ujian-praktek/my-score-card';
  static String assessmentScoresByGraduation(String id) => "$baseUrl/graduations/$id/scores";
}
