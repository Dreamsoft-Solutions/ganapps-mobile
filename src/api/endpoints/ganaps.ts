import type {
  CheckInInput,
  CheckInResult,
  CreateAnnouncementInput,
  FormBlock,
  FormBlockScope,
  GanapAnnouncement,
  GanapAnnouncementParams,
  GanapDetail,
  GanapListItem,
  GanapListParams,
  GanapRating,
  GanapReportReceipt,
  JoinGanapResult,
  PersonalGanapInput,
  RateGanapInput,
  ReportGanapInput,
  SubmitFeedbackInput,
  SubmitFeedbackResponse,
  SubmitFormAnswersInput,
} from '@/types/ganap.types';
import axiosInstance from '../axios-instance';
import type { CursorPage, PaginatedResponse } from '../types/api-response';
import type { SessionBoundRequestConfig } from '../types/session-bound-request';

function sessionBoundConfig(expectedUserId?: string): SessionBoundRequestConfig | undefined {
  return expectedUserId ? { expectedAuthUserId: expectedUserId } : undefined;
}

/**
 * Public Ganap discovery and action endpoints.
 *
 * All paths are version-free; the axios instance already prefixes `/api/v1`.
 */
export const ganapsAPI = {
  /**
   * Fetches a page of published Ganaps.
   *
   * @param params - Cursor, page size, and optional search or tag filters
   * @returns The page of list items with its pagination cursor
   */
  list: (params?: GanapListParams): Promise<CursorPage<GanapListItem>> =>
    axiosInstance.get<CursorPage<GanapListItem>>('/ganaps', { params }).then((res) => res.data),

  /**
   * Fetches one Ganap's full detail.
   *
   * @param ganapId - Id of the Ganap
   * @returns The Ganap, including the caller's registration when authenticated
   */
  getById: (ganapId: string): Promise<GanapDetail> =>
    axiosInstance.get<GanapDetail>(`/ganaps/${ganapId}`).then((res) => res.data),

  /**
   * Fetches form blocks for a Ganap and scope.
   *
   * @param ganapId - Id of the Ganap
   * @param scope - Form scope to request
   * @returns The server-defined form blocks
   */
  listFormBlocks: (ganapId: string, scope: FormBlockScope): Promise<FormBlock[]> =>
    axiosInstance.get<FormBlock[]>(`/ganaps/${ganapId}/form-blocks`, { params: { scope } }).then((res) => res.data),

  /**
   * Submits the current user's form answers for a Ganap.
   *
   * @param ganapId - Id of the Ganap
   * @param input - Form-answer request body
   * @returns The updated server-decided registration
   */
  submitFormAnswers: (ganapId: string, input: SubmitFormAnswersInput): Promise<JoinGanapResult> =>
    axiosInstance.post<JoinGanapResult>(`/ganaps/${ganapId}/form-answers`, input).then((res) => res.data),

  /**
   * Submits the current user's rating and post-attendance form answers atomically.
   *
   * @param ganapId - Id of the Ganap
   * @param input - Combined feedback request body
   * @returns The submitted rating and form timestamp
   */
  submitFeedback: (ganapId: string, input: SubmitFeedbackInput): Promise<SubmitFeedbackResponse> =>
    axiosInstance.post<SubmitFeedbackResponse>(`/ganaps/${ganapId}/feedback`, input).then((res) => res.data),

  /**
   * Registers the current user for a Ganap. Sends no body.
   *
   * @param ganapId - Id of the Ganap to join
   * @returns The created registration, whose status the server decides
   */
  join: (ganapId: string): Promise<JoinGanapResult> =>
    axiosInstance.post<JoinGanapResult>(`/ganaps/${ganapId}/join`).then((res) => res.data),

  /**
   * Cancels the current user's registration.
   *
   * @param ganapId - Id of the Ganap to leave
   * @returns Nothing
   */
  leave: (ganapId: string): Promise<void> =>
    axiosInstance.post<void>(`/ganaps/${ganapId}/leave`).then((res) => res.data),

  /**
   * Likes a Ganap. Requires an existing registration server-side.
   *
   * @param ganapId - Id of the Ganap to like
   * @param expectedUserId - Expected authenticated User for an outbox replay
   * @returns Nothing
   */
  like: (ganapId: string, expectedUserId?: string): Promise<void> =>
    axiosInstance
      .post<void>(`/ganaps/${ganapId}/like`, undefined, sessionBoundConfig(expectedUserId))
      .then((res) => res.data),

  /**
   * Removes the current user's like.
   *
   * @param ganapId - Id of the Ganap to unlike
   * @param expectedUserId - Expected authenticated User for an outbox replay
   * @returns Nothing
   */
  unlike: (ganapId: string, expectedUserId?: string): Promise<void> =>
    axiosInstance.delete<void>(`/ganaps/${ganapId}/like`, sessionBoundConfig(expectedUserId)).then((res) => res.data),

  /**
   * Saves a Ganap for later. Requires an existing registration server-side.
   *
   * @param ganapId - Id of the Ganap to save
   * @param expectedUserId - Expected authenticated User for an outbox replay
   * @returns Nothing
   */
  save: (ganapId: string, expectedUserId?: string): Promise<void> =>
    axiosInstance
      .post<void>(`/ganaps/${ganapId}/save`, undefined, sessionBoundConfig(expectedUserId))
      .then((res) => res.data),

  /**
   * Removes the current user's save.
   *
   * @param ganapId - Id of the Ganap to unsave
   * @param expectedUserId - Expected authenticated User for an outbox replay
   * @returns Nothing
   */
  unsave: (ganapId: string, expectedUserId?: string): Promise<void> =>
    axiosInstance.delete<void>(`/ganaps/${ganapId}/save`, sessionBoundConfig(expectedUserId)).then((res) => res.data),

  /**
   * Fetches one offset page of attendee-facing announcements for a Ganap.
   *
   * @param ganapId - Id of the Ganap
   * @param params - Offset-pagination `skip`/`take` query params
   * @returns The paginated announcement payload, newest first
   */
  listUserAnnouncements: (
    ganapId: string,
    params: GanapAnnouncementParams,
  ): Promise<PaginatedResponse<GanapAnnouncement>> =>
    axiosInstance
      .get<PaginatedResponse<GanapAnnouncement>>(`/ganaps/${ganapId}/announcements/user`, { params })
      .then((res) => res.data),

  /**
   * Records the current user's attendance from a scanned organizer QR.
   *
   * @param ganapId - Id of the Ganap being attended
   * @param input - Scanned QR hash and the client-side scan time
   * @param expectedUserId - Expected authenticated User for an outbox replay
   * @returns The registration, now `ATTENDED`
   */
  checkIn: (ganapId: string, input: CheckInInput, expectedUserId?: string): Promise<CheckInResult> =>
    axiosInstance
      .post<CheckInResult>(`/ganaps/${ganapId}/check-in`, input, sessionBoundConfig(expectedUserId))
      .then((res) => res.data),

  /**
   * Rates a Ganap the current user attended.
   *
   * @param ganapId - Id of the Ganap being rated
   * @param input - The 1–5 star score
   * @returns The created rating row
   */
  rateGanap: (ganapId: string, input: RateGanapInput): Promise<GanapRating> =>
    axiosInstance.post<GanapRating>(`/ganaps/${ganapId}/rate`, input).then((res) => res.data),

  /**
   * Reports a Ganap for review by the Ganapps team.
   *
   * @param ganapId - Id of the Ganap being reported
   * @param input - The report reason and optional details
   * @returns The server's privacy-limited receipt
   */
  reportGanap: (ganapId: string, input: ReportGanapInput): Promise<GanapReportReceipt> =>
    axiosInstance.post<GanapReportReceipt>(`/ganaps/${ganapId}/report`, input).then((res) => res.data),

  /**
   * Posts a personal Ganap: unlisted, reached only by its link or join QR, with the poster going.
   *
   * @param input - Title, place and time
   * @returns The new Ganap's detail
   * @example
   * await ganapsAPI.createPersonal({ title: "Ana's birthday", address: '12 Mabini St, Iloilo City',
   *   locationLat: 10.72, locationLong: 122.56, startDate: '2026-12-20T10:00:00.000Z', endDate: '2026-12-20T14:00:00.000Z' });
   */
  createPersonal: (input: PersonalGanapInput): Promise<GanapDetail> =>
    axiosInstance.post<GanapDetail>('/ganaps/personal', input).then((res) => res.data),

  /**
   * Changes the caller's own personal Ganap.
   *
   * @param ganapId - The personal Ganap
   * @param input - The fields to change
   * @returns The updated detail
   */
  updatePersonal: (ganapId: string, input: Partial<PersonalGanapInput>): Promise<GanapDetail> =>
    axiosInstance.patch<GanapDetail>(`/ganaps/personal/${ganapId}`, input).then((res) => res.data),

  /**
   * Cancels the caller's own personal Ganap; everyone who joined is told.
   *
   * @param ganapId - The personal Ganap
   */
  cancelPersonal: (ganapId: string): Promise<void> =>
    axiosInstance.post<void>(`/ganaps/personal/${ganapId}/cancel`).then((): void => undefined),

  /**
   * Posts an announcement to everyone who joined; the owner of a personal Ganap may do this.
   *
   * @param ganapId - The Ganap
   * @param input - Optional title and the message
   * @returns The announcement as attendees will see it
   */
  createAnnouncement: (ganapId: string, input: CreateAnnouncementInput): Promise<GanapAnnouncement> =>
    axiosInstance.post<GanapAnnouncement>(`/ganaps/${ganapId}/announcements`, input).then((res) => res.data),
};
