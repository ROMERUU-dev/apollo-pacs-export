import { apiConfig } from './config';
import { isApolloAuthenticationResponse } from '../auth';
import { apiErrorMessage, statusMessage } from './errorMessages';

export const FRESH_AUTHENTICATION_MESSAGE = 'Por seguridad, vuelve a escribir tu contraseña para entrar a Caja.';

/** The backend asks for a recent password entry (e.g. Cash) with `detail.code = "fresh_auth_required"`. */
export function isFreshAuthenticationRequired(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const detail = (payload as Record<string, unknown>).detail;
  return Boolean(detail && typeof detail === 'object' && (detail as Record<string, unknown>).code === 'fresh_auth_required');
}

export function isFreshAuthenticationError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401 && isFreshAuthenticationRequired(error.details);
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type RequestOptions = Omit<RequestInit, 'body'> & {
  /** Body nativo de Fetch: FormData, Blob, URLSearchParams, string, etc. */
  body?: BodyInit | null;
  /** Valor que debe serializarse como JSON. No puede combinarse con body. */
  json?: unknown;
  /** Tiempo máximo de espera en milisegundos antes de abortar la petición. */
  timeoutMs?: number;
};

async function readResponsePayload(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;

  const text = await response.text();
  if (!text) return undefined;

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) return text;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function getErrorMessage(payload: unknown, response: Response): string {
  return apiErrorMessage(payload) ?? statusMessage(response.status);
}

/**
 * Transporte HTTP genérico para la futura API de Apollo.
 * Los endpoints se agregarán cuando exista un contrato aprobado.
 */
export interface ApiResponse<T> {
  data: T | undefined;
  response: Response;
}

export async function apiRequestWithResponse<T>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiResponse<T>> {
  if (!path.startsWith('/')) {
    throw new Error('Belstrel PACS API paths must start with "/".');
  }

  const { body, json, headers: initialHeaders, timeoutMs, signal, ...requestInit } = options;
  if (body !== undefined && body !== null && json !== undefined) {
    throw new Error('Use either "body" or "json" in a Belstrel PACS API request, not both.');
  }

  const headers = new Headers(initialHeaders);
  if (json !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let didTimeout = false;
  const controller = timeoutMs ? new AbortController() : undefined;
  const timeoutId = controller
    ? globalThis.setTimeout(() => {
      didTimeout = true;
      controller.abort();
    }, timeoutMs)
    : undefined;

  if (signal && controller) {
    if (signal.aborted) {
      controller.abort();
    }
    signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  let response: Response;
  try {
    response = await fetch(`${apiConfig.baseUrl}${path}`, {
      ...requestInit,
      credentials: requestInit.credentials ?? 'include',
      headers,
      body: json === undefined ? body : JSON.stringify(json),
      signal: controller?.signal ?? signal,
    });
  } catch (error) {
    if (didTimeout && error instanceof DOMException && error.name === 'AbortError') {
      throw new Error(`Belstrel PACS API request timed out after ${timeoutMs}ms.`);
    }

    throw error;
  } finally {
    if (timeoutId !== undefined) {
      globalThis.clearTimeout(timeoutId);
    }
  }

  if (response.status === 401 && !response.redirected) {
    const payload = await readResponsePayload(response);
    if (isFreshAuthenticationRequired(payload)) {
      throw new ApiError(FRESH_AUTHENTICATION_MESSAGE, 401, payload);
    }
  }

  if (isApolloAuthenticationResponse(response)) {
    throw new ApiError('Belstrel PACS session requires authentication.', 401);
  }

  const payload = await readResponsePayload(response);

  if (!response.ok) {
    const detail = getErrorMessage(payload, response);
    throw new ApiError(
      detail,
      response.status,
      payload,
    );
  }

  return { data: payload as T, response };
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T | undefined> {
  const result = await apiRequestWithResponse<T>(path, options);
  return result.data;
}

/** Patients the API returned with a 409 potential_duplicate, or undefined for any other error. */
export function potentialDuplicateCandidates<T = import('./operations').Patient>(error: unknown): T[] | undefined {
  if (!(error instanceof ApiError) || error.status !== 409) return undefined;
  const detail = (error.details as { detail?: unknown } | undefined)?.detail as { code?: unknown; candidates?: unknown } | undefined;
  if (!detail || detail.code !== 'potential_duplicate' || !Array.isArray(detail.candidates)) return undefined;
  return detail.candidates as T[];
}
