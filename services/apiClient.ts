export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

/** The API's 403 message for a deactivated account, on any endpoint. */
export const INACTIVE_ACCOUNT_MESSAGE = 'Account is inactive';

export interface ApiError {
  status: number;
  message: string;
}

export interface ApiCallOptions {
  method?: string;
  data?: unknown;
  headers?: Record<string, string>;
}

export const apiCall = async <T = any>(endpoint: string, options: ApiCallOptions = {}): Promise<T> => {
  const token = localStorage.getItem('authToken');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...options.headers
  };

  const config: RequestInit = {
    method: options.method,
    headers,
    cache: 'no-store',
    ...(options.data ? { body: JSON.stringify(options.data) } : {}),
  };

  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${cleanEndpoint}`;

  let response: Response;

  try {
    response = await fetch(url, config);
  } catch (_e) {
    throw { status: 0, message: 'Unable to connect. Check your internet connection.' } as ApiError;
  }

  if (response.status === 401) {
    // Only trigger the session-expired flow when a token existed (session expired).
    // Unauthenticated calls (no token) should just throw so the caller handles it.
    if (localStorage.getItem('authToken')) {
      localStorage.removeItem('authToken');
      localStorage.removeItem('authUser');
      // Notify AuthContext to show the session expired modal instead of a hard redirect.
      window.dispatchEvent(new CustomEvent('vistaq:session-expired'));
    }
    throw { status: 401, message: 'Session expired. Please log in again.' } as ApiError;
  }

  if (response.status === 204) {
    return null as T;
  }

  let data: unknown = {};
  try {
    data = await response.json();
  } catch (_e) {
    // non-JSON body — leave data as {}
  }

  if (!response.ok) {
    const apiMessage = (data as Record<string, unknown>).message as string || '';
    let message: string;
    switch (response.status) {
      case 403:
        message = apiMessage === INACTIVE_ACCOUNT_MESSAGE ? apiMessage : "You don't have permission to do that.";
        break;
      case 429: message = "Too many attempts. Please try again later."; break;
      case 500: message = "Something went wrong. Please try again."; break;
      default:  message = apiMessage || `Request failed with status ${response.status}`;
    }
    throw { status: response.status, message } as ApiError;
  }

  return data as T;
};
