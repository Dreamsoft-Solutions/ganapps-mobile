import { confirmAction } from '@/store/confirm.store';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactElement } from 'react';
import { useCallback, useState } from 'react';
import { BackHandler, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/common/Button';
import { ErrorView } from '@/components/common/Error';
import { Loading } from '@/components/common/Loading';
import { EventDetailView } from '@/components/ganaps/EventDetailView';
import { GanapReportSheet } from '@/components/ganaps/GanapReportSheet';
import { GanapShareModal } from '@/components/ganaps/GanapShareModal';
import { PersonalGanapManageSheet } from '@/components/ganaps/PersonalGanapManageSheet';
import { Routes } from '@/constants/routes';
import { Spacing } from '@/constants/theme';
import { useBusinessDetailQuery } from '@/hooks/queries/useBusinessesQuery';
import { useCancelPersonalGanapMutation, useCreateAnnouncementMutation } from '@/hooks/mutations/useGanapMutation';
import { useFriendGoingQuery } from '@/hooks/queries/useFriendsQuery';
import { useGanapDetailQuery } from '@/hooks/queries/useGanapsQuery';
import { useEventTime } from '@/hooks/useEventTime';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useGanapAction } from '@/hooks/useGanapAction';
import { useGanaps } from '@/hooks/useGanaps';
import { showToast } from '@/store/toast.store';
import type { FriendGoingRecord, FriendUserSummary } from '@/types/friends.types';
import type { CreateAnnouncementInput, GanapReportReceipt, ReportGanapInput } from '@/types/ganap.types';
import type { GanapAction, GanapActionConfirmation } from '@/utils/ganap-detail';
import { buildGanapShareMessage, getGanapCapacityModel, getGanapScheduleModel } from '@/utils/ganap-detail';
import { getQueryFailure } from '@/utils/query-failure';
import { buildGanapShareUrl } from '@/utils/share-links';

/**
 * Loaded Ganap Details route that owns data fetching, navigation, and mutations.
 *
 * @returns The loading, error, not-found, or loaded Ganap Details state.
 */
export default function GanapDetailScreen(): ReactElement {
  const { 'ganap-id': ganapId, returnTo } = useLocalSearchParams<{ 'ganap-id': string; returnTo?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isMyEventsOrigin: boolean = returnTo === 'my-events';
  const ganapQuery = useGanapDetailQuery(ganapId);
  const { data: ganap, isLoading, isRefetching, refetch } = ganapQuery;
  const failure: Error | null = getQueryFailure(ganapQuery);
  const businessQuery = useBusinessDetailQuery(ganap?.businessId ?? undefined);
  const now = useEventTime(ganap?.endDate);
  const { actionModel, isResolving } = useGanapAction(ganap, now);
  const interactionsEnabled: boolean = useFeatureFlag('feature_user_ganap_interactions', true);
  const friendsGoingQuery = useFriendGoingQuery(useFeatureFlag('feature_friends', true), ganapId);
  const { join, leave, toggleLike, toggleSave, report, isJoining, isLeaving, isTogglingLike, isTogglingSave } =
    useGanaps();
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [isReportOpen, setIsReportOpen] = useState<boolean>(false);
  const [isManageOpen, setIsManageOpen] = useState<boolean>(false);
  const cancelPersonal = useCancelPersonalGanapMutation();
  const announce = useCreateAnnouncementMutation();
  const screenOptions: ReactElement = <Stack.Screen options={{ gestureEnabled: !isMyEventsOrigin }} />;

  const handleBack = useCallback((): void => {
    if (isMyEventsOrigin) {
      if (router.canDismiss()) router.dismiss();
      router.replace(Routes.app.ganaps);
      return;
    }

    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace(Routes.app.home);
  }, [isMyEventsOrigin, router]);

  const myEventsBackControl: ReactElement | null = isMyEventsOrigin ? (
    <View className="px-md" style={{ paddingTop: insets.top + Spacing.sm }}>
      <Button variant="outline" onPress={handleBack} accessibilityHint="Returns to My Events">
        Back to My Events
      </Button>
    </View>
  ) : null;

  const renderFallbackState = (content: ReactElement): ReactElement => (
    <>
      {screenOptions}
      {isMyEventsOrigin ? (
        <View className="flex-1 bg-background">
          {myEventsBackControl}
          {content}
        </View>
      ) : (
        content
      )}
    </>
  );

  useFocusEffect(
    useCallback((): (() => void) => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', (): boolean => {
        if (!isMyEventsOrigin && router.canGoBack()) return false;
        handleBack();
        return true;
      });

      return (): void => subscription.remove();
    }, [handleBack, isMyEventsOrigin, router]),
  );

  if (isLoading) {
    return renderFallbackState(<Loading />);
  }

  if (failure) {
    return renderFallbackState(<ErrorView error={failure} onRetry={(): void => void refetch()} />);
  }

  if (!ganap || !actionModel) {
    return renderFallbackState(<ErrorView error={new Error('Event not found')} />);
  }

  const schedule = getGanapScheduleModel(ganap.startDate, ganap.endDate);
  const capacity = getGanapCapacityModel(ganap);
  const friendsGoing: FriendUserSummary[] = friendsGoingQuery.going
    .filter((record: FriendGoingRecord): boolean => record.ganap.ganapId === ganap.id)
    .map((record: FriendGoingRecord): FriendUserSummary => record.user);

  const handleShare = (): void => {
    try {
      setShareUrl(buildGanapShareUrl(ganap.id));
    } catch {
      showToast('error', 'Unable to create a share link.');
    }
  };

  const handleNativeShare = async (): Promise<void> => {
    if (!shareUrl) return;

    try {
      const message = `${buildGanapShareMessage(ganap, schedule)}\n${shareUrl}`;
      await Share.share({ message, title: ganap.title });
    } catch {
      showToast('error', 'Unable to share this event.');
    }
  };

  const dispatchAction = async (action: GanapAction, confirmation: GanapActionConfirmation | null): Promise<void> => {
    if (action === 'enter-hub') {
      router.push(Routes.eventHub(ganap.id));
      return;
    }

    if (action === 'answer-feedback') {
      router.push(Routes.ganapFeedback(ganap.id, 'form'));
      return;
    }

    if (action === 'complete-registration') {
      router.push(Routes.ganapRegistration(ganap.id));
      return;
    }

    if (action === 'buy-tickets') {
      router.push(Routes.ganapTickets(ganap.id));
      return;
    }

    if (action === 'show-tickets') {
      router.push(Routes.myTickets(ganap.id));
      return;
    }

    if (action === 'manage') {
      setIsManageOpen(true);
      return;
    }

    if (action === 'join') {
      const result = await join(ganap.id);
      if (result.requiresForm === true) {
        router.push(Routes.ganapRegistration(ganap.id));
      }
      return;
    }

    if (action !== 'leave' || !confirmation) return;

    const confirmed: boolean = await confirmAction({
      title: confirmation.title,
      message: confirmation.message,
      confirmLabel: confirmation.confirmLabel,
    });
    if (confirmed) await leave(ganap.id);
  };

  const handlePrimaryAction = (): Promise<void> =>
    dispatchAction(actionModel.primary?.action ?? null, actionModel.primary?.confirmation ?? null);

  const handleSecondaryAction = (): Promise<void> =>
    dispatchAction(actionModel.secondary?.action ?? null, actionModel.secondary?.confirmation ?? null);

  return (
    <>
      {screenOptions}
      <EventDetailView
        interactionsEnabled={interactionsEnabled}
        ganap={ganap}
        business={businessQuery.data}
        capacity={capacity}
        schedule={schedule}
        actionModel={actionModel}
        isPrimaryPending={isJoining || isLeaving || isResolving}
        isLikePending={isTogglingLike}
        isSavePending={isTogglingSave}
        friendsGoing={friendsGoing}
        isFriendsGoingLoading={friendsGoingQuery.isLoading}
        friendsGoingError={friendsGoingQuery.error}
        hasMoreFriendsGoing={Boolean(friendsGoingQuery.hasNextPage)}
        isRefreshing={isRefetching || friendsGoingQuery.isRefetching || businessQuery.isRefetching}
        isCovered={shareUrl !== null}
        onBack={handleBack}
        onRefresh={async (): Promise<void> => {
          await Promise.all([
            refetch(),
            friendsGoingQuery.refetch(),
            ganap.businessId === null ? undefined : businessQuery.refetch(),
          ]);
        }}
        onShare={handleShare}
        onToggleLike={(): Promise<void> => toggleLike({ ganapId: ganap.id, isLiked: ganap.isLiked ?? false })}
        onToggleSave={(): Promise<void> => toggleSave({ ganapId: ganap.id, isSaved: ganap.isSaved ?? false })}
        onPrimaryAction={handlePrimaryAction}
        onSecondaryAction={handleSecondaryAction}
        onReport={(): void => setIsReportOpen(true)}
      />
      <GanapReportSheet
        visible={isReportOpen}
        ganapTitle={ganap.title}
        onClose={(): void => setIsReportOpen(false)}
        onSubmit={(input: ReportGanapInput): Promise<GanapReportReceipt> => report({ ganapId: ganap.id, input })}
      />
      {ganap.isMine === true ? (
        <PersonalGanapManageSheet
          visible={isManageOpen}
          ganapTitle={ganap.title}
          onClose={(): void => setIsManageOpen(false)}
          onEdit={(): void => router.push(Routes.personalGanapForm(ganap.id))}
          onCancelEvent={async (): Promise<void> => {
            const confirmed: boolean = await confirmAction({
              title: 'Cancel this event?',
              message: 'Everyone going is told it is cancelled. This cannot be undone.',
              confirmLabel: 'Cancel event',
              cancelLabel: 'Keep event',
            });
            if (!confirmed) return;
            await cancelPersonal.mutateAsync(ganap.id);
            showToast('success', 'Event cancelled.');
          }}
          onAnnounce={(input: CreateAnnouncementInput): Promise<unknown> =>
            announce.mutateAsync({ ganapId: ganap.id, input })
          }
        />
      ) : null}
      {shareUrl !== null ? (
        <GanapShareModal
          visible
          url={shareUrl}
          ganap={ganap}
          schedule={schedule}
          onClose={(): void => setShareUrl(null)}
          onNativeShare={handleNativeShare}
        />
      ) : null}
    </>
  );
}
