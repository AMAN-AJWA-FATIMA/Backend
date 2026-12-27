import 'package:dio/dio.dart';
import 'package:dio/browser.dart';

void configureWebCredentials(Dio client) {
  client.httpClientAdapter = BrowserHttpClientAdapter()..withCredentials = true;
}
