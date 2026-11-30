import type * as ImagePicker from 'expo-image-picker';
import type {
  ChatImageAsset,
  ChatImageDraft,
  ChatImageQuietRetry,
  ChatImageMimeType,
  ChatMessage,
  ChatMessagesPage,
} from '@/types/chat.types';

/** Maximum input size accepted by the DS-97 multipart image endpoint. */
export const CHAT_IMAGE_MAX_BYTES: number = 5 * 1024 * 1024;

/** Largest decoded image, in pixels, accepted by the chat image endpoint. */
export const CHAT_IMAGE_MAX_PIXELS: number = 20_000_000;

/** Safe validation copy shared by picker prechecks and permanent server rejections. */
export const CHAT_IMAGE_VALIDATION_MESSAGE: string = 'Choose a JPEG, PNG, or WebP image under 5 MiB.';

/** Picker configuration for exactly one existing-library image. */
export const CHAT_IMAGE_PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsMultipleSelection: false,
  selectionLimit: 1,
  allowsEditing: false,
  exif: false,
  base64: false,
};

/** Retryable server error codes for explicit image-send retries. */
export const CHAT_IMAGE_RETRYABLE_ERROR_CODES: ReadonlyArray<string> = [
  'MEDIA_SCANNER_UNAVAILABLE',
  'MEDIA_CAPACITY_EXCEEDED',
  'IMAGE_PERSISTENCE_FAILED',
  'NETWORK_ERROR',
];

/** Permanent image-send error codes that keep the preview but cannot be retried. */
export const CHAT_IMAGE_PERMANENT_ERROR_CODES: ReadonlyArray<string> = [
  'IMAGE_FILE_REQUIRED',
  'IMAGE_TYPE_NOT_ALLOWED',
  'IMAGE_INPUT_TOO_LARGE',
  'IMAGE_MALFORMED',
  'IMAGE_PIXEL_LIMIT_EXCEEDED',
  'IMAGE_CANONICAL_TOO_LARGE',
  'CONTENT_BLOCKED',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'CLIENT_MESSAGE_ID_REUSED',
  'FEATURE_DISABLED',
];

interface ImagePickerAssetLike {
  uri: string;
  width: number;
  height: number;
  type?: 'image' | 'video' | 'livePhoto' | 'pairedVideo' | null;
  fileName?: string | null;
  fileSize?: number;
  mimeType?: string;
}

/** Returns whether a MIME value is one of the three accepted input formats. */
export function isSupportedChatImageMimeType(value: string | undefined): value is ChatImageMimeType {
  return value === 'image/jpeg' || value === 'image/png' || value === 'image/webp';
}

function extensionFromName(fileName: string | null | undefined): string {
  const match: RegExpExecArray | null = fileName ? /\.([a-z0-9]+)$/i.exec(fileName) : null;
  return match?.[1]?.toLowerCase() ?? '';
}

function mimeFromExtension(fileName: string | null | undefined): ChatImageMimeType | null {
  const extension: string = extensionFromName(fileName);
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  return null;
}

function hasKnownDisallowedType(asset: ImagePickerAssetLike): boolean {
  const mimeType: string = asset.mimeType?.toLowerCase() ?? '';
  const extension: string = extensionFromName(asset.fileName);
  const isKnownDisallowedMime: boolean =
    mimeType === 'image/gif' || mimeType === 'image/heic' || mimeType === 'image/heif' || mimeType.startsWith('video/');
  const isKnownDisallowedExtension: boolean = extension === 'gif' || extension === 'heic' || extension === 'heif';
  return Boolean(asset.type && asset.type !== 'image') || isKnownDisallowedMime || isKnownDisallowedExtension;
}

/**
 * Applies only local, known MIME/type and byte-size checks to a picker asset.
 *
 * The server remains responsible for signatures, decoding, dimensions, and animation.
 * In particular, a WebP is eligible until the server validates it.
 *
 * @param asset - Metadata returned by `expo-image-picker`
 * @returns A safe validation message, or `null` when the asset may be sent
 */
export function getChatImagePrecheckError(asset: ImagePickerAssetLike): string | null {
  const normalizedMimeType: string | undefined = asset.mimeType?.toLowerCase();
  if (hasKnownDisallowedType(asset)) return CHAT_IMAGE_VALIDATION_MESSAGE;
  if (normalizedMimeType && !isSupportedChatImageMimeType(normalizedMimeType)) {
    return CHAT_IMAGE_VALIDATION_MESSAGE;
  }
  if (asset.fileSize !== undefined && asset.fileSize > CHAT_IMAGE_MAX_BYTES) {
    return CHAT_IMAGE_VALIDATION_MESSAGE;
  }
  return null;
}

/**
 * Converts picker metadata into the transport-neutral asset retained by the composer.
 *
 * @param asset - Image picker asset accepted by the local precheck
 * @returns Typed local asset for preview and multipart upload
 */
export function toChatImageAsset(asset: ImagePicker.ImagePickerAsset): ChatImageAsset {
  const mimeType: string =
    asset.mimeType?.toLowerCase() ?? mimeFromExtension(asset.fileName) ?? 'application/octet-stream';
  const extension: string = extensionFromName(asset.fileName);
  const fallbackExtension: string = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const name: string = asset.fileName || `chat-image.${extension || fallbackExtension}`;
  return {
    uri: asset.uri,
    name,
    mimeType,
    fileSize: asset.fileSize,
    width: asset.width,
    height: asset.height,
  };
}

/**
 * Reads a safe retry-after value from a normalized image error.
 *
 * @param error - Error returned by the mobile API layer
 * @returns Positive delay in seconds, or `null` when no gate applies
 */
export function getChatImageRetryAfterSeconds(error: Error): number | null {
  const candidate: unknown = (error as Error & { retryAfterSeconds?: unknown }).retryAfterSeconds;
  return typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 0 ? Math.ceil(candidate) : null;
}

/** Returns the normalized server error code when one is present. */
export function getChatImageErrorCode(error: Error): string | undefined {
  const candidate: unknown = (error as Error & { errorCode?: unknown }).errorCode;
  return typeof candidate === 'string' ? candidate : undefined;
}

/**
 * Converts a thrown image-send value to a safe Error for composer state.
 *
 * @param error - Value thrown by a picker or image mutation
 * @returns The original Error, or generic image-send failure copy
 */
export function normalizeChatImageError(error: unknown): Error {
  return error instanceof Error ? error : new Error('Image could not be sent.');
}

/**
 * Returns whether the current image draft can start a send attempt.
 *
 * @param draft - Selected or retryable image draft
 * @param canSend - Server-owned send capability
 * @param accessLost - Whether chat access has been lost
 * @param inFlightIds - Client message IDs already being submitted
 * @returns Whether the draft may be submitted now
 */
export function canSubmitChatImageDraft(
  draft: ChatImageDraft,
  canSend: boolean,
  accessLost: boolean,
  inFlightIds: Set<string>,
): boolean {
  return (
    canSend &&
    !accessLost &&
    draft.status !== 'checking' &&
    draft.status !== 'permanent-failure' &&
    !inFlightIds.has(draft.clientMessageId)
  );
}

/**
 * Marks the active image draft as retryable or permanent after a send failure.
 *
 * @param current - Draft currently shown in the composer
 * @param submitted - Draft that failed
 * @param error - Normalized API failure
 * @returns Updated draft, or the current draft when it has since changed
 */
export function updateChatImageDraftAfterFailure(
  current: ChatImageDraft | null,
  submitted: ChatImageDraft,
  error: Error,
): ChatImageDraft | null {
  if (!current || current.clientMessageId !== submitted.clientMessageId) return current;
  const retryable: boolean = isRetryableChatImageError(error);
  const retryAfterSeconds: number | null = retryable ? getChatImageRetryAfterSeconds(error) : null;
  return {
    ...current,
    status: retryable ? 'retryable-failure' : 'permanent-failure',
    error,
    retryAfterUntil: retryAfterSeconds ? Date.now() + retryAfterSeconds * 1000 : undefined,
  };
}

/**
 * Returns whether a conversation's loaded messages hold the message an image draft creates.
 *
 * The server stores an image message under the draft's client message ID, so a match means the
 * photo arrived even when its send response was lost.
 *
 * @param clientMessageId - Client message ID of the composer's image draft
 * @param messages - Messages loaded for the conversation
 * @returns Whether the draft's message is among them
 */
export function isChatImageMessageInConversation(
  clientMessageId: string,
  messages: ReadonlyArray<Pick<ChatMessage, 'id'>>,
): boolean {
  return messages.some((message: Pick<ChatMessage, 'id'>): boolean => message.id === clientMessageId);
}

/**
 * Returns whether refetched conversation pages hold the message an image draft creates.
 *
 * @param clientMessageId - Client message ID of the composer's image draft
 * @param pages - Pages from a thread refetch, when it returned any
 * @returns Whether the draft's message is in those pages
 */
export function isChatImageMessageInPages(
  clientMessageId: string,
  pages: ReadonlyArray<ChatMessagesPage> | undefined,
): boolean {
  return (
    pages?.some((page: ChatMessagesPage): boolean => isChatImageMessageInConversation(clientMessageId, page.items)) ??
    false
  );
}

/**
 * Identifies an image send rejected because its client ID belongs to another request.
 *
 * @param error - Normalized image-send failure
 * @returns Whether the composer must reconcile and ask for a new image attempt
 */
export function isChatImageMessageIdReused(error: Error): boolean {
  return getChatImageErrorCode(error) === 'CLIENT_MESSAGE_ID_REUSED';
}

/**
 * Identifies the private-media load failures that can indicate an expired signed URL.
 *
 * @param error - Native image-loader error text
 * @returns Whether the error looks like an authorization or expiry response
 */
export function isChatImageAuthorizationError(error: string): boolean {
  const normalized: string = error.toLowerCase();
  return (
    /\b401\b/.test(normalized) ||
    /\b403\b/.test(normalized) ||
    normalized.includes('unauthor') ||
    normalized.includes('forbidden') ||
    normalized.includes('expired') ||
    normalized.includes('signature')
  );
}

/**
 * Identifies errors safe to retry with the same client message id.
 *
 * @param error - Normalized image-send error
 * @returns Whether the composer should retain an explicit retry action
 */
export function isRetryableChatImageError(error: Error): boolean {
  const errorCode: string | undefined = getChatImageErrorCode(error);
  if (errorCode && CHAT_IMAGE_RETRYABLE_ERROR_CODES.includes(errorCode)) return true;
  if (errorCode && CHAT_IMAGE_PERMANENT_ERROR_CODES.includes(errorCode)) return false;
  const status: unknown = (error as Error & { status?: unknown }).status;
  return status === undefined || (typeof status === 'number' && status >= 500);
}

/** Longest a quiet resend waits for its conversation refetch before uploading anyway. */
export const CHAT_IMAGE_RESEND_CHECK_TIMEOUT_MS: number = 5000;

/** Longest a quiet resend waits, once the app is active, for sending to be allowed again. */
export const CHAT_IMAGE_SEND_PERMISSION_WAIT_MS: number = 10_000;

/**
 * Resolves with a promise's value, or with `null` if it rejects or the time limit passes first.
 *
 * TanStack Query pauses a query while the device is offline, so a refetch can wait until the
 * connection returns; a quiet resend checks the conversation without waiting that long.
 *
 * @param promise - Work to wait for, such as a conversation refetch
 * @param timeoutMs - Longest wait in milliseconds
 * @returns The value, or `null` when the work failed or took too long
 */
export function resolveWithin<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  return new Promise<T | null>((resolve: (value: T | null) => void): void => {
    const timer: ReturnType<typeof setTimeout> = setTimeout((): void => resolve(null), timeoutMs);
    promise.then(
      (value: T): void => {
        clearTimeout(timer);
        resolve(value);
      },
      (): void => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

/** Busy answers a held photo waits out quietly, doubling the server's retry-after each time (2, 4, 8, 16 s). */
export const CHAT_IMAGE_QUIET_BUSY_RETRIES: number = 4;

/**
 * Plans the next quiet resend of a photo whose send failed, or returns `null` to show the failure.
 *
 * The upload is an ordinary request, so iOS drops it when it suspends the app, and a failure while
 * the app was away says nothing about the user's connection: the photo waits until the app is
 * active and is resent then. The server processes one photo per user at a time, so a resend can
 * find it still busy with the earlier upload (`MEDIA_CAPACITY_EXCEEDED`); the photo then keeps
 * waiting, doubling the server's retry-after, for up to {@link CHAT_IMAGE_QUIET_BUSY_RETRIES}
 * answers. Any other failure of a resend is shown, so a photo that cannot reach the server gets
 * exactly one automatic retry.
 *
 * @param previous - Quiet retry the failed attempt came from, or `null` for a send the user started
 * @param draft - Draft whose send failed
 * @param error - Normalized image-send failure
 * @param appWasAway - Whether the app left the foreground during the send or is not active now
 * @param now - Current time in epoch milliseconds
 * @returns The next quiet retry, or `null` when the composer should show the failure
 */
export function planChatImageQuietRetry(
  previous: ChatImageQuietRetry | null,
  draft: ChatImageDraft,
  error: Error,
  appWasAway: boolean,
  now: number,
): ChatImageQuietRetry | null {
  const retryAfterSeconds: number | null = getChatImageRetryAfterSeconds(error);
  if (appWasAway && isRetryableChatImageError(error) && retryAfterSeconds === null) {
    return { draft, error, busyRetries: previous?.busyRetries ?? 0, retryAt: now };
  }
  if (!previous || getChatImageErrorCode(error) !== 'MEDIA_CAPACITY_EXCEEDED' || retryAfterSeconds === null)
    return null;
  const busyRetries: number = previous.busyRetries + 1;
  if (busyRetries > CHAT_IMAGE_QUIET_BUSY_RETRIES) return null;
  return { draft, error, busyRetries, retryAt: now + retryAfterSeconds * 1000 * 2 ** (busyRetries - 1) };
}

/**
 * Maps image-send failures to non-disclosing composer copy.
 *
 * @param error - Normalized image-send error
 * @returns User-facing copy that never includes private media details
 */
export function getChatImageErrorMessage(error: Error): string {
  const errorCode: string | undefined = getChatImageErrorCode(error);
  if (errorCode === 'MEDIA_CAPACITY_EXCEEDED') {
    const retryAfterSeconds: number | null = getChatImageRetryAfterSeconds(error);
    return retryAfterSeconds === null
      ? 'Images are busy. Try again shortly.'
      : `Images are busy. Try again in ${retryAfterSeconds} seconds.`;
  }
  if (isRetryableChatImageError(error)) return "Image couldn't be sent. Check your connection and try again.";
  return "This image can't be sent. Choose a different image.";
}
