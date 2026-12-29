export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

/** The API's 403 message for a deactivated account, on any endpoint. */
export const INACTIVE_ACCOUNT_MESSAGE = 'Account is inactive';

const SERVER_ERROR_MESSAGE = 'Something went wrong. Please try again.';

export interface ApiError {
  status: number;
  message: string;
  /** The backend's ID for the failed call, which finds it in the request log. Only on 500 and above. */
  reference?: string;
}

/** What a failed call threw. Anything else that was thrown has no reference. */
export type Failure = Partial<ApiError> | null | undefined;

/** Ends `text` with the reference of each failed call, so the user can report it. No full stop after it: people copy it. */
export const withReference = (text: string, ...errors: unknown[]): string => {
  const references = [...new Set((errors as Failure[]).flatMap(e => e?.reference ?? []))].join(', ');
  return references ? `${text.replace(/[^.!?]$/, '$&.')} Reference: ${references}` : text;
};

/** What to do after a failed call, for screens with their own words. Only blames the connection when the server gave no error. */
export const retryHint = (...errors: unknown[]): string =>
  (errors as Failure[]).some(e => (e?.status ?? 0) >= 500) ? SERVER_ERROR_MESSAGE : 'Check your connection and try again.';

/** The error for a response of 500 or above. The gateway's own ID is the only one when the call never reached the API. */
export const serverError = ({ status, headers }: Response, message = SERVER_ERROR_MESSAGE): ApiError => {
  const reference = headers.get('x-correlation-id') || headers.get('apigw-requestid') || undefined;
  const error: ApiError = { status, message, reference };
  return { ...error, message: withReference(message, error) };
};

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
    // The API hides the cause of a 500. On the others it gives the reason, such as maintenance.
    if (response.status >= 500) throw serverError(response, response.status === 500 ? undefined : apiMessage || undefined);
    let message: string;
    switch (response.status) {
      case 403:
        message = apiMessage === INACTIVE_ACCOUNT_MESSAGE ? apiMessage : "You don't have permission to do that.";
        break;
      case 429: message = "Too many attempts. Please try again later."; break;
      default:  message = apiMessage || `Request failed with status ${response.status}`;
    }
    throw { status: response.status, message } as ApiError;
  }

  return data as T;
};
