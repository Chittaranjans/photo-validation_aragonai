import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, deleteImage as apiDeleteImage, getUploadStatus, uploadImages } from '../lib/api';
import { MAX_FILES_PER_UPLOAD, POLL_INTERVAL_MS, UPLOAD_QUERY_PARAM } from '../lib/constants';
import { toHistoryEntry } from '../lib/history';
import { validateClientFile, type ClientImageKind } from '../lib/validation';
import type { UploadedImage, UploadStatusResponse } from '../types';
import type { UploadHistoryController } from './useUploadHistory';

export interface StagedFile {
  id: string;
  file: File;
  kind: ClientImageKind;
  previewUrl: string | null;
}

export interface ClientFileError {
  id: string;
  fileName: string;
  reason: string;
}

export type UploadPhase = 'idle' | 'uploading' | 'tracking';

export interface ImageUploadController {
  phase: UploadPhase;
  staged: StagedFile[];
  clientErrors: ClientFileError[];
  uploadProgress: number | null;
  uploadError: string | null;
  uploadId: string | null;
  result: UploadStatusResponse | null;
  notice: string | null;
  deletingIds: ReadonlySet<string>;
  isComplete: boolean;
  addFiles: (input: FileList | File[]) => Promise<void>;
  removeStaged: (id: string) => void;
  clearStaged: () => void;
  dismissClientError: (id: string) => void;
  startUpload: () => Promise<void>;
  deleteImage: (imageId: string) => Promise<void>;
  openUpload: (uploadId: string) => void;
  reset: () => void;
  dismissNotice: () => void;
}

const NETWORK_NOTICE = 'Connection problem while checking progress. Retrying…';
const STALE_NOTICE = 'That upload is no longer available. Upload photos to start a new check.';

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function readUploadIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get(UPLOAD_QUERY_PARAM);
}

function writeUploadIdToUrl(uploadId: string | null): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (uploadId) url.searchParams.set(UPLOAD_QUERY_PARAM, uploadId);
  else url.searchParams.delete(UPLOAD_QUERY_PARAM);
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

function revokePreview(staged: StagedFile): void {
  if (staged.previewUrl) URL.revokeObjectURL(staged.previewUrl);
}

export function findImageInResult(result: UploadStatusResponse | null, imageId: string | null): UploadedImage | null {
  if (!result || !imageId) return null;
  for (const image of result.groups.processing) if (image.id === imageId) return image;
  for (const image of result.groups.accepted) if (image.id === imageId) return image;
  for (const image of result.groups.rejected) if (image.id === imageId) return image;
  return null;
}

function removeImageFromResult(result: UploadStatusResponse, imageId: string): UploadStatusResponse {
  let removed = false;
  const without = (list: UploadedImage[]) =>
    list.filter((image) => {
      if (image.id !== imageId) return true;
      removed = true;
      return false;
    });
  const groups = {
    processing: without(result.groups.processing),
    accepted: without(result.groups.accepted),
    rejected: without(result.groups.rejected),
  };
  if (!removed) return result;

  const counts = { total: 0, pending: 0, processing: 0, accepted: 0, rejected: 0 };
  for (const image of [...groups.processing, ...groups.accepted, ...groups.rejected]) {
    counts.total += 1;
    if (image.status === 'ACCEPTED') counts.accepted += 1;
    else if (image.status === 'REJECTED') counts.rejected += 1;
    else if (image.status === 'PENDING') counts.pending += 1;
    else counts.processing += 1;
  }
  return { ...result, counts, groups };
}

export function useImageUpload(history: UploadHistoryController): ImageUploadController {
  const { upsert: upsertHistoryEntry, remove: removeHistoryEntry } = history;
  const [staged, setStaged] = useState<StagedFile[]>([]);
  const stagedRef = useRef<StagedFile[]>([]);
  const uploadingRef = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [clientErrors, setClientErrors] = useState<ClientFileError[]>([]);
  const [uploadId, setUploadId] = useState<string | null>(readUploadIdFromUrl);
  const [result, setResult] = useState<UploadStatusResponse | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deletingIds, setDeletingIds] = useState<ReadonlySet<string>>(() => new Set());

  const updateStaged = useCallback((next: StagedFile[]) => {
    stagedRef.current = next;
    setStaged(next);
  }, []);

  const addFiles = useCallback(
    async (input: FileList | File[]) => {
      if (uploadingRef.current) return;
      const files = Array.from(input);
      if (files.length === 0) return;

      const verdicts = await Promise.all(
        files.map(async (file) => ({ file, verdict: await validateClientFile(file) })),
      );
      if (uploadingRef.current) return;

      const existing = stagedRef.current;
      let room = Math.max(0, MAX_FILES_PER_UPLOAD - existing.length);
      const accepted: StagedFile[] = [];
      const errors: ClientFileError[] = [];

      for (const { file, verdict } of verdicts) {
        if (!verdict.ok) {
          errors.push({ id: makeId(), fileName: file.name, reason: verdict.reason });
          continue;
        }
        if (room <= 0) {
          errors.push({
            id: makeId(),
            fileName: file.name,
            reason: `Upload limit is ${MAX_FILES_PER_UPLOAD} photos per batch.`,
          });
          continue;
        }
        room -= 1;
        accepted.push({
          id: makeId(),
          file,
          kind: verdict.kind,
          previewUrl: verdict.kind === 'heic' ? null : URL.createObjectURL(file),
        });
      }

      if (accepted.length > 0) {
        updateStaged([...stagedRef.current, ...accepted]);
        setUploadError(null);
        setNotice(null);
      }
      if (errors.length > 0) setClientErrors((previous) => [...previous, ...errors]);
    },
    [updateStaged],
  );

  const removeStaged = useCallback(
    (id: string) => {
      if (uploadingRef.current) return;
      const target = stagedRef.current.find((item) => item.id === id);
      if (!target) return;
      revokePreview(target);
      updateStaged(stagedRef.current.filter((item) => item.id !== id));
    },
    [updateStaged],
  );

  const clearStaged = useCallback(() => {
    if (uploadingRef.current) return;
    stagedRef.current.forEach(revokePreview);
    updateStaged([]);
    setClientErrors([]);
    setUploadError(null);
  }, [updateStaged]);

  const dismissClientError = useCallback((id: string) => {
    setClientErrors((previous) => previous.filter((error) => error.id !== id));
  }, []);

  const reset = useCallback(() => {
    if (uploadingRef.current) return;
    stagedRef.current.forEach(revokePreview);
    updateStaged([]);
    setClientErrors([]);
    setUploadError(null);
    setUploadProgress(null);
    writeUploadIdToUrl(null);
    setUploadId(null);
    setResult(null);
    setNotice(null);
  }, [updateStaged]);

  const openUpload = useCallback(
    (nextUploadId: string) => {
      if (uploadingRef.current || nextUploadId.length === 0) return;
      stagedRef.current.forEach(revokePreview);
      updateStaged([]);
      setClientErrors([]);
      setUploadError(null);
      setUploadProgress(null);
      setNotice(null);
      setResult(null);
      writeUploadIdToUrl(nextUploadId);
      setUploadId(nextUploadId);
    },
    [updateStaged],
  );

  const startUpload = useCallback(async () => {
    const files = stagedRef.current.map((item) => item.file);
    if (files.length === 0 || uploadingRef.current) return;

    uploadingRef.current = true;
    setUploading(true);
    setUploadError(null);
    setNotice(null);
    setUploadProgress(0);
    writeUploadIdToUrl(null);
    setUploadId(null);
    setResult(null);

    try {
      const { uploadId: newUploadId } = await uploadImages(files, (percent) => setUploadProgress(percent));
      const uploaded = stagedRef.current;
      updateStaged([]);
      setClientErrors([]);
      setUploadProgress(null);
      uploaded.forEach(revokePreview);
      writeUploadIdToUrl(newUploadId);
      setUploadId(newUploadId);
    } catch (error) {
      setUploadError(
        error instanceof ApiError ? error.message : 'Upload failed. Please try again.',
      );
      setUploadProgress(null);
    } finally {
      uploadingRef.current = false;
      setUploading(false);
    }
  }, [updateStaged]);

  const deleteImage = useCallback(async (imageId: string) => {
    setDeletingIds((previous) => new Set(previous).add(imageId));
    const finish = () =>
      setDeletingIds((previous) => {
        const next = new Set(previous);
        next.delete(imageId);
        return next;
      });

    try {
      await apiDeleteImage(imageId);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) {
        setNotice(
          error instanceof ApiError ? error.message : 'Could not delete that photo. Please try again.',
        );
        finish();
        return;
      }
    }

    setResult((previous) => (previous ? removeImageFromResult(previous, imageId) : previous));
    finish();
  }, []);

  const dismissNotice = useCallback(() => setNotice(null), []);

  useEffect(() => {
    if (!uploadId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const next = await getUploadStatus(uploadId);
        if (cancelled) return;
        setResult(next);
        setNotice((previous) => (previous === NETWORK_NOTICE ? null : previous));
        if (next.counts.pending + next.counts.processing > 0) {
          timer = setTimeout(() => void poll(), POLL_INTERVAL_MS);
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 404) {
          removeHistoryEntry(uploadId);
          writeUploadIdToUrl(null);
          setUploadId(null);
          setResult(null);
          setNotice(STALE_NOTICE);
          return;
        }
        setNotice(NETWORK_NOTICE);
        timer = setTimeout(() => void poll(), POLL_INTERVAL_MS);
      }
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [uploadId, removeHistoryEntry]);

  useEffect(() => {
    if (!result) return;
    upsertHistoryEntry(toHistoryEntry(result));
  }, [result, upsertHistoryEntry]);

  const isComplete =
    result !== null && result.counts.pending + result.counts.processing === 0;
  const phase: UploadPhase = uploading ? 'uploading' : uploadId ? 'tracking' : 'idle';

  return {
    phase,
    staged,
    clientErrors,
    uploadProgress,
    uploadError,
    uploadId,
    result,
    notice,
    deletingIds,
    isComplete,
    addFiles,
    removeStaged,
    clearStaged,
    dismissClientError,
    startUpload,
    deleteImage,
    openUpload,
    reset,
    dismissNotice,
  };
}
