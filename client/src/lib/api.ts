import type { ApiErrorBody, UploadAcceptedResponse, UploadStatusResponse } from '../types';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api').replace(/\/+$/, '');

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function parseError(status: number, rawBody: string): ApiError {
  try {
    const body = JSON.parse(rawBody) as Partial<ApiErrorBody>;
    if (body.error?.message) {
      return new ApiError(status, body.error.code ?? 'ERROR', body.error.message);
    }
  } catch {
    // Fall through to a status-based message when the body is not JSON.
  }
  return new ApiError(status, 'ERROR', `Request failed with status ${status}. Please try again.`);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your connection and try again.');
  }
  if (!response.ok) {
    throw parseError(response.status, await response.text().catch(() => ''));
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function uploadImages(files: File[], onProgress: (percent: number) => void): Promise<UploadAcceptedResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/uploads`);
    xhr.responseType = 'text';

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError(0, 'NETWORK_ERROR', 'Upload failed — the server could not be reached. Check your connection and try again.'));
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as UploadAcceptedResponse);
        } catch {
          reject(new ApiError(xhr.status, 'INVALID_RESPONSE', 'The server returned an unexpected response.'));
        }
        return;
      }
      reject(parseError(xhr.status, xhr.responseText));
    };

    const form = new FormData();
    for (const file of files) form.append('files', file, file.name);
    xhr.send(form);
  });
}

export function getUploadStatus(uploadId: string): Promise<UploadStatusResponse> {
  return request<UploadStatusResponse>(`/uploads/${encodeURIComponent(uploadId)}`, { cache: 'no-store' });
}

export function deleteImage(imageId: string): Promise<void> {
  return request<void>(`/images/${encodeURIComponent(imageId)}`, { method: 'DELETE' });
}
