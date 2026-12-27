import 'package:dio/dio.dart';
import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio_cookie_manager/dio_cookie_manager.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path_provider/path_provider.dart';

import 'api_browser_stub.dart' if (dart.library.js_interop) 'api_browser.dart';

class Api {
  Api._();
  static final Api instance = Api._();

  static const _storage = FlutterSecureStorage();
  static const _configuredUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://127.0.0.1:8000',
  );

  late final Future<Dio> _dioFuture = _createDio();
  Future<Dio> get _client => _dioFuture;
  String? accessToken;
  Future<bool>? _refreshFuture;

  Future<Dio> _createDio() async {
    final client = Dio(
      BaseOptions(
        baseUrl: _configuredUrl,
        connectTimeout: const Duration(seconds: 20),
        receiveTimeout: const Duration(seconds: 60),
        headers: {'Accept': 'application/json'},
      ),
    );

    if (kIsWeb) {
      // Send and receive the backend's HttpOnly refresh cookie in the browser.
      configureWebCredentials(client);
    } else {
      // Persist HttpOnly refresh cookies between native app launches.
      final directory = await getApplicationSupportDirectory();
      final cookiePath = '${directory.path}/http_cookies';
      client.interceptors.add(
        CookieManager(PersistCookieJar(storage: FileStorage(cookiePath))),
      );
    }

    client.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (accessToken != null) {
            options.headers['Authorization'] = 'Bearer $accessToken';
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          final request = error.requestOptions;
          if (error.response?.statusCode == 401 &&
              request.extra['retried'] != true &&
              !request.path.endsWith('/auth/refresh')) {
            var refreshed = false;
            try {
              refreshed = await (_refreshFuture ??= _performRefresh()
                  .whenComplete(() => _refreshFuture = null));
            } catch (_) {
              accessToken = null;
              if (!kIsWeb) await _storage.delete(key: 'access_token');
            }
            if (refreshed) {
              request.extra['retried'] = true;
              request.headers['Authorization'] = 'Bearer $accessToken';
              // A multipart body can only be sent once, so send a copy.
              final body = request.data;
              if (body is FormData) request.data = body.clone();
              try {
                final client = await _client;
                handler.resolve(await client.fetch(request));
              } on DioException catch (retryError) {
                // A 403, 409 or 422 on the retry must not end the session.
                handler.next(retryError);
              }
              return;
            }
          }
          handler.next(error);
        },
      ),
    );

    return client;
  }

  Future<bool> login(String email, String password) async {
    final client = await _client;
    final response = await client.post(
      '/auth/login',
      data: {'email': email, 'password': password},
    );
    accessToken = response.data['access_token'] as String?;
    if (accessToken == null) return false;
    if (!kIsWeb) {
      await _storage.write(key: 'access_token', value: accessToken);
    }
    return true;
  }

  Future<bool> refresh() {
    return _refreshFuture ??= _performRefresh().whenComplete(
      () => _refreshFuture = null,
    );
  }

  Future<bool> _performRefresh() async {
    try {
      final client = await _client;
      final response = await client.post('/auth/refresh');
      accessToken = response.data['access_token'] as String?;
      if (accessToken != null && !kIsWeb) {
        await _storage.write(key: 'access_token', value: accessToken);
      }
      return accessToken != null;
    } catch (_) {
      accessToken = null;
      if (!kIsWeb) await _storage.delete(key: 'access_token');
      return false;
    }
  }

  Future<Map<String, dynamic>?> restore() async {
    if (!kIsWeb) {
      accessToken = await _storage.read(key: 'access_token');
    }
    if (accessToken == null && !await refresh()) return null;
    try {
      final client = await _client;
      final response = await client.get('/auth/me');
      return Map<String, dynamic>.from(response.data);
    } catch (_) {
      accessToken = null;
      if (!kIsWeb) await _storage.delete(key: 'access_token');
      return null;
    }
  }

  Future<void> logout() async {
    try {
      final client = await _client;
      await client.post('/auth/logout');
    } catch (_) {}
    accessToken = null;
    if (!kIsWeb) await _storage.delete(key: 'access_token');
  }

  Future<dynamic> get(String path, {Map<String, dynamic>? query}) async =>
      (await (await _client).get(path, queryParameters: query)).data;

  Future<dynamic> post(
    String path, {
    dynamic data,
    Duration? receiveTimeout,
  }) async => (await (await _client).post(
    path,
    data: data,
    options: Options(receiveTimeout: receiveTimeout),
  )).data;

  Future<dynamic> put(String path, {dynamic data}) async =>
      (await (await _client).put(path, data: data)).data;

  Future<dynamic> patch(String path, {dynamic data}) async =>
      (await (await _client).patch(path, data: data)).data;

  Future<void> delete(String path) async => (await _client).delete(path);

  String messageFrom(Object error) {
    if (error is DioException) {
      final data = error.response?.data;
      if (data is Map && data['detail'] != null) {
        return data['detail'].toString();
      }
      if (error.type == DioExceptionType.connectionTimeout ||
          error.type == DioExceptionType.receiveTimeout) {
        return 'The server took too long to respond. Try again.';
      }
      if (error.response == null) {
        return 'Could not connect to the server. Check your connection.';
      }
    }
    return 'Request failed. Please try again.';
  }
}

List<Map<String, dynamic>> asItems(dynamic value) {
  if (value is List) {
    return value.map((e) => Map<String, dynamic>.from(e)).toList();
  }
  if (value is Map && value['items'] is List) {
    return (value['items'] as List)
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }
  return [];
}
