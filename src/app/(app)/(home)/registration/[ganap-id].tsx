import { confirmAction } from '@/store/confirm.store';
import { showToast } from '@/store/toast.store';
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactElement } from 'react';
import { useCallback, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { ganapsAPI } from '@/api/endpoints/ganaps';
import { Button } from '@/components/common/Button';
import { ErrorView } from '@/components/common/Error';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { DynamicForm } from '@/components/forms/DynamicForm';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { ganapQueryKeys, useGanapDetailQuery } from '@/hooks/queries/useGanapsQuery';
import { useGanapRegistration } from '@/hooks/useGanapRegistration';
import type { GanapDetail, SubmitFormAnswersInput } from '@/types/ganap.types';
import { getQueryFailure } from '@/utils/query-failure';

/**
 * Registration form route for a single Ganap.
 *
 * @returns Loading, error, empty, or the dynamic registration form state.
 */
export default function RegistrationFormRoute(): ReactElement {
  const { 'ganap-id': ganapId } = useLocalSearchParams<{ 'ganap-id': string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const detailQuery = useGanapDetailQuery(ganapId);
  const registration = useGanapRegistration(ganapId);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [isFinalizing, setIsFinalizing] = useState<boolean>(false);
  const isSubmitting: boolean = registration.isSubmitting || isFinalizing;

  const requestBack = useCallback((): void => {
    if (isSubmitting) return;

    if (!isDirty) {
      router.back();
      return;
    }

    void confirmAction({
      title: 'Discard your answers?',
      message: 'Your answers will not be saved.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
    }).then((discard: boolean): void => {
      if (discard) router.back();
    });
  }, [isDirty, isSubmitting, router]);

  useFocusEffect(
    useCallback((): (() => void) => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', (): boolean => {
        requestBack();
        return true;
      });

      return (): void => subscription.remove();
    }, [requestBack]),
  );

  const handleSubmit = useCallback(
    async (input: SubmitFormAnswersInput): Promise<void> => {
      try {
        await registration.submit({ ganapId, input });
      } catch (_error) {
        // The mutation exposes the normalized error and keeps the form values in place for retry.
        return;
      }

      setIsFinalizing(true);
      try {
        await queryClient.fetchQuery({
          queryKey: ganapQueryKeys.detail(ganapId),
          queryFn: (): Promise<GanapDetail> => ganapsAPI.getById(ganapId),
        });
        router.back();
      } catch (_error) {
        showToast('success', 'Registration submitted', 'The event details will update when you pull to refresh.');
        router.back();
      }
    },
    [ganapId, queryClient, registration.submit, router],
  );

  const failure: Error | null = getQueryFailure(detailQuery) ?? registration.failure;
  if (detailQuery.isLoading || registration.isLoading || failure || !detailQuery.data) {
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader title="Registration" onBack={requestBack} backHint="Returns to event details" />
        {detailQuery.isLoading || registration.isLoading ? (
          <Loading />
        ) : (
          <ErrorView
            error={failure ?? new Error('Event not found')}
            onRetry={
              failure
                ? (): void => {
                    void detailQuery.refetch();
                    void registration.refetch();
                  }
                : undefined
            }
          />
        )}
      </View>
    );
  }

  if (!registration.blocks || registration.blocks.length === 0) {
    return (
      <View className="flex-1 items-center justify-center bg-background p-xl">
        <Text className="mb-sm text-center text-headline-sm">Registration form unavailable</Text>
        <Text className="mb-lg text-center text-body-md text-muted-foreground">
          This event is not ready to accept registration answers yet.
        </Text>
        <Button variant="outline" onPress={(): void => void registration.refetch()}>
          Try again
        </Button>
        <Button variant="outline" size="lg" onPress={requestBack}>
          Back to event
        </Button>
      </View>
    );
  }

  return (
    <DynamicForm
      title="Complete registration"
      description="Answer a few questions from the organization before you join this event."
      submitLabel="Submit registration"
      ganapTitle={detailQuery.data.title}
      blocks={registration.blocks}
      isSubmitting={isSubmitting}
      submissionError={registration.submitError}
      onBack={requestBack}
      onDirtyChange={setIsDirty}
      onSubmit={handleSubmit}
    />
  );
}
