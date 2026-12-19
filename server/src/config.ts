import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid ${name}: expected a positive number, got "${raw}"`);
  }
  return value;
}

function floatEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid ${name}: expected a non-negative number, got "${raw}"`);
  }
  return value;
}

function requiredEnv(name: string): string {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') {
    throw new Error(`Missing required environment variable ${name}. Copy .env.example to .env and fill it in.`);
  }
  return raw.trim();
}

export type StorageProviderKind = 'local' | 'supabase';

export interface AppConfig {
  env: string;
  port: number;
  clientOrigins: string[];
  databaseUrl: string;
  storage:
    | { provider: 'local'; rootDir: string; publicBaseUrl: string }
    | { provider: 'supabase'; url: string; serviceRoleKey: string; bucket: string };
  upload: {
    maxFileSizeBytes: number;
    maxFilesPerUpload: number;
  };
  validation: ValidationThresholds;
}

export interface ValidationThresholds {
  minFileSizeBytes: number;
  minDimensionPx: number;
  blurThreshold: number;
  blurAnalysisWidth: number;
  duplicateHammingThreshold: number;
  minFaceAreaRatio: number;
}

function loadStorageConfig(): AppConfig['storage'] {
  const provider = (process.env.STORAGE_PROVIDER ?? 'local').trim().toLowerCase();
  if (provider === 'local') {
    return {
      provider: 'local',
      rootDir: path.resolve(serverRoot, process.env.LOCAL_STORAGE_DIR ?? './storage'),
      publicBaseUrl: (process.env.PUBLIC_BASE_URL ?? `http://localhost:${intEnv('PORT', 4000)}`).replace(/\/+$/, ''),
    };
  }
  if (provider === 'supabase') {
    return {
      provider: 'supabase',
      url: requiredEnv('SUPABASE_URL'),
      serviceRoleKey: requiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
      bucket: process.env.SUPABASE_BUCKET?.trim() || 'uploads',
    };
  }
  throw new Error(`Invalid STORAGE_PROVIDER "${provider}": expected "local" or "supabase"`);
}

export function loadConfig(): AppConfig {
  const port = intEnv('PORT', 4000);
  return {
    env: process.env.NODE_ENV ?? 'development',
    port,
    clientOrigins: (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    databaseUrl: requiredEnv('DATABASE_URL'),
    storage: loadStorageConfig(),
    upload: {
      maxFileSizeBytes: intEnv('MAX_FILE_SIZE_MB', 15) * 1024 * 1024,
      maxFilesPerUpload: intEnv('MAX_FILES_PER_UPLOAD', 20),
    },
    validation: {
      minFileSizeBytes: intEnv('MIN_FILE_SIZE_BYTES', 10 * 1024),
      minDimensionPx: intEnv('MIN_DIMENSION_PX', 512),
      blurThreshold: floatEnv('BLUR_THRESHOLD', 100),
      blurAnalysisWidth: intEnv('BLUR_ANALYSIS_WIDTH', 500),
      duplicateHammingThreshold: intEnv('DUPLICATE_HAMMING_THRESHOLD', 10),
      minFaceAreaRatio: floatEnv('MIN_FACE_AREA_RATIO', 0.04),
    },
  };
}

export function loadFaceModelDir(): string {
  const configured = process.env.FACE_MODEL_DIR?.trim();
  return configured ? path.resolve(serverRoot, configured) : path.join(serverRoot, 'models', 'tiny_face_detector');
}
