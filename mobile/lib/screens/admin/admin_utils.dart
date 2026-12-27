// Pure helpers for the Admin screens (no Flutter imports, easy to test).
import 'package:dio/dio.dart';

const gestureNames = ['smile', 'worry', 'angry', 'thinking', 'listening'];

/// HTTP status of a failed request, or null.
int? statusOf(Object error) =>
    error is DioException ? error.response?.statusCode : null;

/// Readable text for FastAPI errors, including 422 validation lists.
/// Submitted values are never echoed back.
String describeError(Object error) {
  if (error is! DioException) return 'Request failed. Please try again.';
  final status = error.response?.statusCode;
  if (status == 401) return 'Your session has expired. Sign in again.';
  final data = error.response?.data;
  final detail = data is Map ? data['detail'] : null;
  if (detail is String) return redact(detail);
  if (detail is List) {
    return detail
        .map((item) {
          if (item is! Map) return 'Invalid value.';
          final location = item['loc'];
          final field = location is List && location.isNotEmpty
              ? '${location.last}: '
              : '';
          return redact('$field${item['msg'] ?? 'Invalid value.'}');
        })
        .join('\n');
  }
  if (status == 403) return 'Admin access is required.';
  if (error.type == DioExceptionType.connectionTimeout ||
      error.type == DioExceptionType.receiveTimeout) {
    return 'The server took too long to respond. Refresh before retrying.';
  }
  if (error.response == null) return 'Could not connect to the server.';
  return 'Request failed (HTTP $status).';
}

/// Hides URL query strings, embedded credentials and API-key-like text.
String redact(String text) => text
    .replaceAll(RegExp(r'\?[^\s"\x27]*=[^\s"\x27]*'), '?…')
    .replaceAll(RegExp(r'://[^/\s@]+@'), '://…@')
    .replaceAll(RegExp(r'\bsk-[A-Za-z0-9_\-]{8,}'), 'sk-…');

/// True when a URL may carry a secret and should not be shown or prefilled.
bool isSensitiveUrl(String? url) => url != null && redact(url) != url;

/// Case-insensitive match of [query] against the given fields.
bool matches(Map<String, dynamic> item, String query, List<String> fields) {
  final needle = query.trim().toLowerCase();
  if (needle.isEmpty) return true;
  return fields.any(
    (field) => '${item[field] ?? ''}'.toLowerCase().contains(needle),
  );
}

/// Only the values that differ from [before], for PATCH requests.
Map<String, dynamic> changedFields(
  Map<String, dynamic> before,
  Map<String, dynamic> after,
) => {
  for (final entry in after.entries)
    if (before[entry.key] != entry.value) entry.key: entry.value,
};

/// Image and PDF content types accepted by the upload endpoints.
String? contentTypeFor(String path) {
  final extension = path.toLowerCase().split('.').last;
  return const {
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png',
    'webp': 'image/webp',
    'pdf': 'application/pdf',
  }[extension];
}
