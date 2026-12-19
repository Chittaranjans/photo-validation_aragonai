/** Error with an HTTP status and a stable machine-readable code. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Thrown inside the validation pipeline when the image row was deleted while
 * it was being processed. The worker aborts quietly and cleans up any
 * objects it uploaded in the meantime.
 */
export class ImageDeletedError extends Error {
  constructor(imageId: string) {
    super(`Image ${imageId} was deleted during processing`);
    this.name = 'ImageDeletedError';
  }
}
