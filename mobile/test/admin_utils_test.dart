// The package name is not assumed, so this imports by relative path.
// ignore_for_file: avoid_relative_lib_imports
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart' hide matches;

import '../lib/screens/admin/admin_utils.dart';

DioException _error(int status, dynamic data) {
  final request = RequestOptions(path: '/x');
  return DioException(
    requestOptions: request,
    response: Response(requestOptions: request, statusCode: status, data: data),
  );
}

void main() {
  test('401 and 403 are reported clearly', () {
    expect(describeError(_error(401, null)), contains('expired'));
    expect(describeError(_error(403, null)), contains('Admin access'));
  });

  test('validation errors do not echo submitted input', () {
    final message = describeError(
      _error(422, {
        'detail': [
          {
            'loc': ['body', 'name'],
            'msg': 'Field required',
            'input': 'hidden-value',
          },
        ],
      }),
    );
    expect(message, 'name: Field required');
  });

  test('tokens in URLs and keys are hidden', () {
    expect(redact('https://h/m.gguf?token=abc'), 'https://h/m.gguf?…');
    expect(redact('https://u:p@h/m'), 'https://…@h/m');
    expect(redact('key sk-abcdefgh1234'), 'key sk-…');
    expect(isSensitiveUrl('https://h/m.gguf'), isFalse);
  });

  test('PATCH sends only changed values, including cleared ones', () {
    expect(changedFields({'a': 1, 'b': 'x'}, {'a': 1, 'b': null}), {'b': null});
  });

  test('search and upload types', () {
    expect(matches({'email': 'A@b.com'}, 'a@B', ['email']), isTrue);
    expect(contentTypeFor('/tmp/a.JPG'), 'image/jpeg');
    expect(contentTypeFor('/tmp/a.exe'), isNull);
  });
}
