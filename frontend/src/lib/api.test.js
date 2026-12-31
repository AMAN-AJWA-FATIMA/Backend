import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, restoreSession, setAccessToken } from './api';

function jsonResponse(status, data) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: vi.fn().mockResolvedValue(data),
    text: vi.fn(),
  };
}

describe('React API authentication', () => {
  afterEach(() => {
    setAccessToken(null);
    vi.unstubAllGlobals();
  });

  it('restores a session through the HTTP-only refresh cookie', async () => {
    const user = { id: 7, email: 'student@example.com', role: 'student' };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { access_token: 'restored-access' }),
      )
      .mockResolvedValueOnce(jsonResponse(200, user));

    vi.stubGlobal('fetch', fetchMock);
    setAccessToken(null);

    const result = await restoreSession();

    expect(result).toEqual(user);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [refreshUrl, refreshOptions] = fetchMock.mock.calls[0];
    expect(refreshUrl).toBe('/auth/refresh');
    expect(refreshOptions.method).toBe('POST');
    expect(refreshOptions.credentials).toBe('same-origin');

    const [profileUrl, profileOptions] = fetchMock.mock.calls[1];
    expect(profileUrl).toBe('/auth/me');
    expect(profileOptions.credentials).toBe('same-origin');
    expect(new Headers(profileOptions.headers).get('Authorization')).toBe(
      'Bearer restored-access',
    );
  });

  it('refreshes an expired access token and retries the original request', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(401, { detail: 'Expired access token' }))
      .mockResolvedValueOnce(jsonResponse(200, { access_token: 'refreshed-access' }))
      .mockResolvedValueOnce(jsonResponse(200, { result: 'protected data' }));

    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('expired-access');

    const result = await api('/private');

    expect(result).toEqual({ result: 'protected data' });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const [initialUrl, initialOptions] = fetchMock.mock.calls[0];
    expect(initialUrl).toBe('/private');
    expect(new Headers(initialOptions.headers).get('Authorization')).toBe(
      'Bearer expired-access',
    );

    const [refreshUrl, refreshOptions] = fetchMock.mock.calls[1];
    expect(refreshUrl).toBe('/auth/refresh');
    expect(refreshOptions.method).toBe('POST');
    expect(refreshOptions.credentials).toBe('same-origin');

    const [retryUrl, retryOptions] = fetchMock.mock.calls[2];
    expect(retryUrl).toBe('/private');
    expect(new Headers(retryOptions.headers).get('Authorization')).toBe(
      'Bearer refreshed-access',
    );
  });

  it('preserves the HTTP status when an API request is forbidden', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(403, { detail: 'Insufficient permissions' }),
      ),
    );
    setAccessToken('valid-access');

    await expect(api('/admin/dashboard')).rejects.toMatchObject({
      status: 403,
      message: 'Insufficient permissions',
    });
  });

});
