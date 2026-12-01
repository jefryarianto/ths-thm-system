part of 'claim_bloc.dart';

Map<String, dynamic> buildClaimFields(ClaimCreateRequested event) {
  final body = <String, dynamic>{
    'tipe': event.tipe,
    'modeBukti': event.modeBukti,
  };
  if (event.tipe == 'keanggotaan') {
    if (event.namaLengkap != null) body['namaLengkap'] = event.namaLengkap;
    if (event.jenisKelamin != null) body['jenisKelamin'] = event.jenisKelamin;
    if (event.tempatLahir != null) body['tempatLahir'] = event.tempatLahir;
    if (event.tanggalLahir != null) body['tanggalLahir'] = event.tanggalLahir;
    if (event.tempatDadar != null) body['tempatDadar'] = event.tempatDadar;
    if (event.tahunDadar != null) body['tahunDadar'] = event.tahunDadar;
    if (event.alamat != null) body['alamat'] = event.alamat;
    if (event.noHp != null) body['noHp'] = event.noHp;
    if (event.email != null) body['email'] = event.email;
    if (event.rantingId != null) body['rantingId'] = event.rantingId;
    final pekerjaan = event.pekerjaan?.trim();
    if (pekerjaan != null && pekerjaan.isNotEmpty) {
      body['pekerjaan'] = pekerjaan;
    }
    final pelantikan = event.pelantikan?.trim();
    if (pelantikan != null && pelantikan.isNotEmpty) {
      body['pelantikan'] = pelantikan;
    }
    if (event.tingkat != null) body['tingkat'] = event.tingkat;
  }
  if (event.anggotaId != null) body['anggotaId'] = event.anggotaId;
  if (event.catatan != null) body['catatan'] = event.catatan;
  if (event.modeBukti == 'cerita' && event.ceritaHistori != null) {
    body['ceritaHistori'] = event.ceritaHistori;
  }
  return body;
}

Future<FormData> buildClaimFormData(ClaimCreateRequested event) async {
  final paths = event.buktiFilePaths;
  if (paths.length > 3) {
    throw ArgumentError('Maksimal 3 berkas bukti');
  }
  final sertifikatPaths = event.sertifikatTingkatanPath != null ? [event.sertifikatTingkatanPath!] : [];
  if (sertifikatPaths.length > 1) {
    throw ArgumentError('Maksimal 1 berkas sertifikat tingkatan');
  }

  final data = <String, dynamic>{...buildClaimFields(event)};
  final files = <MultipartFile>[];
  for (final path in paths) {
    final fileName = path.split(RegExp(r'[\/]')).last;
    files.add(await MultipartFile.fromFile(path, filename: fileName));
  }
  if (files.isNotEmpty) {
    data['buktiFiles'] = files;
  }
  for (final path in sertifikatPaths) {
    final fileName = path.split(RegExp(r'[\/]')).last;
    data['sertifikatTingkatanFile'] = await MultipartFile.fromFile(path, filename: fileName);
  }
  return FormData.fromMap(data);
}
