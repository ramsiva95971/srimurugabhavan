const API_BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined) ?? '/api/v1';

export const TOKEN_STORAGE_KEY = 'restaurantos_auth';

export interface StoredAuth {
  accessToken: string;
  refreshToken: string;
  owner: { id: string; email: string; fullName: string };
  restaurant: { id: string; name: string; tamilName: string | null };
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredAuth(): StoredAuth | null {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredAuth;
  } catch {
    return null;
  }
}

export function setStoredAuth(auth: StoredAuth | null): void {
  if (!auth) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } else {
    localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(auth));
  }
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  const current = getStoredAuth();
  if (!current?.refreshToken) {
    return null;
  }

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });

      if (!res.ok) {
        setStoredAuth(null);
        return null;
      }

      const json = (await res.json()) as {
        success: boolean;
        data: {
          accessToken: string;
          refreshToken: string;
          owner: StoredAuth['owner'];
          restaurant: StoredAuth['restaurant'];
        };
      };

      const updated: StoredAuth = {
        accessToken: json.data.accessToken,
        refreshToken: json.data.refreshToken,
        owner: json.data.owner,
        restaurant: json.data.restaurant,
      };
      setStoredAuth(updated);
      return updated.accessToken;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export interface ApiEnvelope<T, M = unknown> {
  success: boolean;
  data: T;
  meta?: M;
  requestId: string;
}

export async function apiRequest<T, M = unknown>(
  path: string,
  options: RequestInit & { idempotencyKey?: string; skipAuth?: boolean } = {},
): Promise<ApiEnvelope<T, M>> {
  const { idempotencyKey, skipAuth, headers, ...rest } = options;
  const auth = getStoredAuth();

  const buildHeaders = (token?: string): Record<string, string> => {
    const h: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(headers as Record<string, string> | undefined),
    };
    if (!skipAuth && token) {
      h['Authorization'] = `Bearer ${token}`;
    }
    if (idempotencyKey) {
      h['Idempotency-Key'] = idempotencyKey;
    }
    return h;
  };

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers: buildHeaders(auth?.accessToken),
    });
  } catch {
    window.dispatchEvent(
      new CustomEvent('restaurantos:network-status', { detail: { reachable: false } }),
    );
    throw new ApiClientError(
      'Unable to reach the server. Please check your connection — no changes were saved.',
      0,
      'SERVER_UNREACHABLE',
    );
  }

  if (response.status === 502 || response.status === 503 || response.status === 504) {
    window.dispatchEvent(
      new CustomEvent('restaurantos:network-status', { detail: { reachable: false } }),
    );
    throw new ApiClientError(
      'RestaurantOS server is currently unreachable. No changes were saved.',
      response.status,
      'SERVER_UNREACHABLE',
    );
  }

  window.dispatchEvent(
    new CustomEvent('restaurantos:network-status', { detail: { reachable: true } }),
  );

  if (response.status === 401 && !skipAuth && auth?.refreshToken) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      response = await fetch(`${API_BASE_URL}${path}`, {
        ...rest,
        headers: buildHeaders(newToken),
      });
    } else {
      window.dispatchEvent(new CustomEvent('restaurantos:auth-expired'));
    }
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const errObj = payload?.error as
      | { code?: string; message?: string; details?: unknown }
      | undefined;
    throw new ApiClientError(
      errObj?.message ?? `Request failed with status ${response.status}`,
      response.status,
      errObj?.code ?? 'API_ERROR',
      errObj?.details,
    );
  }

  return payload as ApiEnvelope<T, M>;
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

export interface ApiValidationResult {
  fieldErrors: Record<string, string>;
  summaryMessage: string | null;
}

/**
 * Extracts safe, human-readable field-level validation errors from an ApiClientError.
 * Never exposes stack traces or internal server details.
 */
export function getApiValidationDetails(err: unknown): ApiValidationResult {
  if (!(err instanceof ApiClientError) || !Array.isArray(err.details)) {
    return { fieldErrors: {}, summaryMessage: null };
  }

  const fieldErrors: Record<string, string> = {};
  const messages: string[] = [];

  for (const item of err.details) {
    if (!item || typeof item !== 'object') continue;
    const rawPath = 'path' in item && typeof item.path === 'string' ? item.path.trim() : '';
    const rawMsg = 'message' in item && typeof item.message === 'string' ? item.message.trim() : '';
    if (!rawMsg) continue;

    if (rawPath) {
      if (!fieldErrors[rawPath]) {
        fieldErrors[rawPath] = rawMsg;
      }
      const leaf = rawPath.split('.').pop();
      if (leaf && !fieldErrors[leaf]) {
        fieldErrors[leaf] = rawMsg;
      }
    }
    messages.push(rawMsg);
  }

  return {
    fieldErrors,
    summaryMessage: messages[0] ?? null,
  };
}

export function getApiErrorMessage(err: unknown, fallback: string): string {
  const { summaryMessage } = getApiValidationDetails(err);
  if (summaryMessage) return summaryMessage;
  if (err instanceof ApiClientError && err.message) return err.message;
  return fallback;
}
