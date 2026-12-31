let accessToken = null;
let refreshPromise = null;

export function setAccessToken(token) {
  accessToken = token || null;
}

export function getAccessToken() {
  return accessToken;
}

async function readResponse(response) {
  if (response.status === 204) return null;

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      typeof data === 'object' && data !== null
        ? data.detail || data.message || 'Request failed'
        : data || 'Request failed';

    const error = new Error(
      typeof message === 'string' ? message : JSON.stringify(message),
    );
    error.status = response.status;
    throw error;
  }

  return data;
}

async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = fetch('/auth/refresh', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(readResponse)
      .then((data) => {
        setAccessToken(data?.access_token);
        return Boolean(data?.access_token);
      })
      .catch(() => {
        setAccessToken(null);
        return false;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

export async function api(path, options = {}, authenticated = true) {
  const makeRequest = () => {
    const headers = new Headers(options.headers || {});
    headers.set('Accept', 'application/json');

    if (
      options.body &&
      !(options.body instanceof FormData) &&
      !headers.has('Content-Type')
    ) {
      headers.set('Content-Type', 'application/json');
    }

    if (authenticated && accessToken) {
      headers.set('Authorization', `Bearer ${accessToken}`);
    }

    return fetch(path, {
      ...options,
      headers,
      credentials: 'same-origin',
    });
  };

  let response = await makeRequest();

  if (response.status === 401 && authenticated) {
    const refreshed = await refreshAccessToken();

    if (refreshed) {
      response = await makeRequest();
    }
  }

  return readResponse(response);
}

export async function restoreSession() {
  const refreshed = await refreshAccessToken();

  if (!refreshed) return null;

  try {
    return await api('/auth/me');
  } catch {
    setAccessToken(null);
    return null;
  }
}
