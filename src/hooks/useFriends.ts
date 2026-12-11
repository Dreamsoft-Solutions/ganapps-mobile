import { type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import {
  useAcceptFriendRequestMutation,
  useCreateFriendRequestMutation,
  useLookupFriendMutation,
  useRegenerateFriendCodeMutation,
  useRejectFriendRequestMutation,
  useRevokeFriendRequestMutation,
  useUnfriendMutation,
  useUpdateFriendSettingsMutation,
} from '@/hooks/mutations/useFriendsMutation';
import { type UseChatSummariesQueryResult, useChatSummariesQuery } from '@/hooks/queries/useChatQuery';
import {
  type UseFriendGoingQueryResult,
  type UseFriendRequestsQueryResult,
  type UseFriendsQueryResult,
  useFriendGoingQuery,
  useFriendPresenceQuery,
  useFriendRequestsQuery,
  useFriendsCodeQuery,
  useFriendsQuery,
} from '@/hooks/queries/useFriendsQuery';
import type {
  FriendCode,
  FriendGoingRecord,
  FriendPresenceResponse,
  FriendRequestDirection,
  FriendRequestItem,
  FriendUserSummary,
} from '@/types/friends.types';

/** Top-level Friends hub segment. */
export type FriendsHubSegment = 'chats' | 'friends' | 'requests';

/** Options controlling which Friends hub server queries are active. */
export interface UseFriendsOptions {
  segment?: FriendsHubSegment;
  requestDirection?: FriendRequestDirection;
  codeOpen?: boolean;
  addFriendOpen?: boolean;
  goingEnabled?: boolean;
  /** Event title or friend name for the Chats and Friends lists; empty for none. */
  search?: string;
  /** `feature_ganap_chat`: off skips the chat summaries query. Defaults to true. */
  chatsEnabled?: boolean;
  /** `feature_friends`: off skips every friends, requests, presence and code query. Defaults to true. */
  friendsEnabled?: boolean;
}

/** Aggregate Friends hub result with query state and relationship actions. */
export interface UseFriendsResult {
  segment: FriendsHubSegment;
  requestDirection: FriendRequestDirection;
  chatQuery: UseChatSummariesQueryResult;
  friendsQuery: UseFriendsQueryResult;
  requestsQuery: UseFriendRequestsQueryResult;
  goingQuery: UseFriendGoingQueryResult;
  presenceQuery: UseQueryResult<FriendPresenceResponse, Error>;
  codeQuery: UseQueryResult<FriendCode, Error>;
  chatSummaries: UseChatSummariesQueryResult['summaries'];
  friends: FriendUserSummary[];
  requests: FriendRequestItem[];
  outgoingRequests: FriendRequestItem[];
  /** Pending incoming requests on the first page, for the Requests chip. */
  incomingCount: number;
  isLoadingOutgoingRequests: boolean;
  going: FriendGoingRecord[];
  presence: FriendPresenceResponse['items'];
  screenSession: string | null;
  refreshPresence: () => Promise<void>;
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
  lookupMutation: ReturnType<typeof useLookupFriendMutation>;
  createRequestMutation: ReturnType<typeof useCreateFriendRequestMutation>;
  acceptRequestMutation: ReturnType<typeof useAcceptFriendRequestMutation>;
  rejectRequestMutation: ReturnType<typeof useRejectFriendRequestMutation>;
  revokeRequestMutation: ReturnType<typeof useRevokeFriendRequestMutation>;
  regenerateCodeMutation: ReturnType<typeof useRegenerateFriendCodeMutation>;
  unfriendMutation: ReturnType<typeof useUnfriendMutation>;
  updateSettingsMutation: ReturnType<typeof useUpdateFriendSettingsMutation>;
}

const shouldLoadOutgoingRequests = (
  segment: FriendsHubSegment,
  requestDirection: FriendRequestDirection,
  addFriendOpen: boolean,
): boolean => (segment === 'requests' && requestDirection === 'outgoing') || addFriendOpen;

/**
 * Coordinates the Friends hub's server-owned feeds, bounded presence, and social mutations.
 *
 * Segment queries are enabled only for the visible segment. The Friends screen
 * does not create any message-history query and presence uses one opaque seed.
 *
 * @param options - Visible segment and lazy-surface options
 * @returns Aggregated Friends state and typed mutation handles
 */
export function useFriends(options: UseFriendsOptions = {}): UseFriendsResult {
  const segment: FriendsHubSegment = options.segment ?? 'chats';
  const requestDirection: FriendRequestDirection = options.requestDirection ?? 'incoming';
  const codeOpen: boolean = options.codeOpen ?? false;
  const addFriendOpen: boolean = options.addFriendOpen ?? false;
  const [screenSession, setScreenSession] = useState<string | undefined>(undefined);
  const search: string = options.search ?? '';
  const chatsEnabled: boolean = options.chatsEnabled ?? true;
  const friendsEnabled: boolean = options.friendsEnabled ?? true;
  const chatQuery: UseChatSummariesQueryResult = useChatSummariesQuery(chatsEnabled && segment === 'chats', search);
  const friendsQuery: UseFriendsQueryResult = useFriendsQuery(friendsEnabled && segment === 'friends', search);
  const incomingQuery: UseFriendRequestsQueryResult = useFriendRequestsQuery('incoming', friendsEnabled);
  const outgoingQuery: UseFriendRequestsQueryResult = useFriendRequestsQuery(
    'outgoing',
    friendsEnabled && shouldLoadOutgoingRequests(segment, requestDirection, addFriendOpen),
  );
  const requestsQuery: UseFriendRequestsQueryResult = requestDirection === 'incoming' ? incomingQuery : outgoingQuery;
  const presenceQuery: UseQueryResult<FriendPresenceResponse, Error> = useFriendPresenceQuery(
    screenSession,
    friendsEnabled,
  );
  const goingQuery: UseFriendGoingQueryResult = useFriendGoingQuery(friendsEnabled && (options.goingEnabled ?? false));
  const codeQuery: UseQueryResult<FriendCode, Error> = useFriendsCodeQuery(friendsEnabled && codeOpen);
  const lookupMutation = useLookupFriendMutation();
  const createRequestMutation = useCreateFriendRequestMutation();
  const acceptRequestMutation = useAcceptFriendRequestMutation();
  const rejectRequestMutation = useRejectFriendRequestMutation();
  const revokeRequestMutation = useRevokeFriendRequestMutation();
  const regenerateCodeMutation = useRegenerateFriendCodeMutation();
  const unfriendMutation = useUnfriendMutation();
  const updateSettingsMutation = useUpdateFriendSettingsMutation();

  useEffect((): void => {
    const returnedSession: string | undefined = presenceQuery.data?.screenSession;
    if (returnedSession && returnedSession !== screenSession) setScreenSession(returnedSession);
  }, [presenceQuery.data?.screenSession, screenSession]);

  const refreshPresence = useCallback(async (): Promise<void> => {
    const response = await presenceQuery.refetch();
    const returnedSession: string | undefined = response.data?.screenSession;
    if (returnedSession && returnedSession !== screenSession) setScreenSession(returnedSession);
  }, [presenceQuery.refetch, screenSession]);

  const activeQuery = segment === 'chats' ? chatQuery : segment === 'friends' ? friendsQuery : requestsQuery;
  const isLoading: boolean = activeQuery.isLoading || (presenceQuery.isLoading && presenceQuery.data === undefined);
  const error: Error | null = activeQuery.error ?? presenceQuery.error ?? null;
  const refetch = useCallback(async (): Promise<void> => {
    await Promise.all([activeQuery.refetch(), refreshPresence()]);
  }, [activeQuery.refetch, refreshPresence]);

  return {
    segment,
    requestDirection,
    chatQuery,
    friendsQuery,
    requestsQuery,
    goingQuery,
    presenceQuery,
    codeQuery,
    chatSummaries: chatQuery.summaries,
    friends: friendsQuery.friends,
    requests: requestsQuery.requests,
    outgoingRequests: outgoingQuery.requests,
    incomingCount: incomingQuery.requests.filter((request): boolean => request.status === 'PENDING').length,
    isLoadingOutgoingRequests: outgoingQuery.isLoading,
    going: goingQuery.going,
    presence: presenceQuery.data?.items ?? [],
    screenSession: screenSession ?? null,
    refreshPresence,
    isLoading,
    error,
    refetch,
    lookupMutation,
    createRequestMutation,
    acceptRequestMutation,
    rejectRequestMutation,
    revokeRequestMutation,
    regenerateCodeMutation,
    unfriendMutation,
    updateSettingsMutation,
  };
}
