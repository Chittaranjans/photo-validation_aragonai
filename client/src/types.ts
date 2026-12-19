export type ImageStatus = 'PENDING' | 'PROCESSING' | 'ACCEPTED' | 'REJECTED';

export type RejectionCode =
  | 'INVALID_FORMAT'
  | 'TOO_SMALL'
  | 'BLURRY'
  | 'DUPLICATE'
  | 'MULTIPLE_FACES'
  | 'FACE_TOO_SMALL'
  | 'NO_FACE'
  | 'PROCESSING_ERROR';

export interface ImageDebugMetrics {
  blurScore?: number;
  faceCount?: number;
  faceAreaRatio?: number;
  hammingDistance?: number;
}

export interface UploadedImage {
  id: string;
  uploadId: string;
  originalName: string;
  url: string;
  mimeType: string;
  fileSize: number;
  width: number | null;
  height: number | null;
  status: ImageStatus;
  rejectionCode: RejectionCode | null;
  rejectionReason: string | null;
  perceptualHash: string | null;
  metadata: ImageDebugMetrics | null;
  createdAt: string;
  updatedAt: string;
}

export interface UploadCounts {
  total: number;
  pending: number;
  processing: number;
  accepted: number;
  rejected: number;
}

export interface UploadStatusResponse {
  upload: { id: string; createdAt: string };
  counts: UploadCounts;
  groups: {
    processing: UploadedImage[];
    accepted: UploadedImage[];
    rejected: UploadedImage[];
  };
}

export interface UploadAcceptedResponse {
  uploadId: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}
