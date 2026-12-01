import 'dart:async';

import 'package:flutter/material.dart';

import 'app_loading_spinner.dart';
import '../../core/theme/app_theme.dart';
import '../../core/api/api_client.dart';
import '../../core/constants/app_constants.dart';

class TingkatanOption {
  final String nama;
  final int urutan;
  const TingkatanOption({required this.nama, required this.urutan});
}

class TingkatanFields extends StatefulWidget {
  final ValueChanged<TingkatanOption?> onChanged;

  final Future<dynamic> Function(String url)? fetch;

  const TingkatanFields({
    super.key,
    required this.onChanged,
    this.fetch,
  });

  @override
  State<TingkatanFields> createState() => _TingkatanFieldsState();
}

class _TingkatanFieldsState extends State<TingkatanFields> {
  late final Future<dynamic> Function(String url) _fetch =
      widget.fetch ?? ((url) => ApiClient().dio.get(url));
  final _ctrl = TextEditingController();
  TingkatanOption? _selected;

  List<TingkatanOption> _items = [];
  bool _loading = true;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _failed = false;
    });
    try {
      final res = await _fetch(AppConstants.publicTingkatan);
      if (!mounted) return;
      final raw = res.data;
      final data = raw is Map ? raw['data'] : raw;
      final list = (data is List ? data : [])
          .whereType<Map<String, dynamic>>()
          .map((e) => TingkatanOption(
                nama: e['nama'] as String,
                urutan: (e['urutan'] as num).toInt(),
              ))
          .toList();
      setState(() {
        _items = list;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _failed = true;
      });
    }
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return DropdownButtonFormField<TingkatanOption?>(
      value: _selected,
      isExpanded: true,
      items: _items
          .map(
            (o) => DropdownMenuItem<TingkatanOption?>(
              value: o,
              child: Text(o.nama),
            ),
          )
          .toList(),
      onChanged: (value) {
        setState(() => _selected = value);
        widget.onChanged(value);
      },
      decoration: InputDecoration(
        labelText: 'Tingkatan *',
        prefixIcon: const Icon(Icons.military_tech_outlined),
        hintText: 'Pilih tingkatan',
        suffixIcon: _loading
            ? const SizedBox(
                width: 20,
                height: 20,
                child: AppLoadingSpinner.small(),
              )
            : _failed
                ? IconButton(
                    icon: const Icon(Icons.refresh),
                    onPressed: _load,
                    tooltip: 'Coba lagi',
                  )
                : null,
      ),
      validator: (_) => _selected == null ? 'Pilih tingkatan' : null,
    );
  }
}