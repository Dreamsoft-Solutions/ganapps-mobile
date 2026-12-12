import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MapPin } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Button } from '@/components/common/Button';
import { ErrorView } from '@/components/common/Error';
import { Input } from '@/components/common/Input';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { DateTimeField } from '@/components/ganaps/DateTimeField';
import { type PickedPlace, PlacePicker } from '@/components/ganaps/PlacePicker';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { ErrorCodes } from '@/constants/errors';
import { Routes } from '@/constants/routes';
import { Spacing } from '@/constants/theme';
import { useCreatePersonalGanapMutation, useUpdatePersonalGanapMutation } from '@/hooks/mutations/useGanapMutation';
import { useGanapDetailQuery } from '@/hooks/queries/useGanapsQuery';
import { useTabBarInsets } from '@/hooks/useTabBarInsets';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { showToast } from '@/store/toast.store';
import type { GanapDetail, PersonalGanapInput } from '@/types/ganap.types';
import type { ParsedApiError } from '@/utils/error-handling';
import { getQueryFailure } from '@/utils/query-failure';
import { type PersonalGanapFormData, personalGanapSchema } from '@/utils/validation';

/** Where the map starts when nothing is picked yet: Iloilo City, as on the Home map. */
const DEFAULT_PLACE: PickedPlace = { locationLat: 10.7202, locationLong: 122.5621 };
/** A new event's default length. */
const DEFAULT_LENGTH_MS = 3 * 60 * 60 * 1000;

/** Tomorrow at 6 PM local time: a sensible first guess for a get-together. */
function defaultStart(): Date {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(18, 0, 0, 0);
  return start;
}

/**
 * Turns a failed save into a sentence for the form.
 *
 * @param error - The normalized API error
 * @returns What went wrong and, for the limit, what to do about it
 */
function saveErrorMessage(error: Error): string {
  const parsed = error as ParsedApiError;
  if (parsed.errorCode === ErrorCodes.PERSONAL_GANAP_LIMIT_REACHED) {
    return `${parsed.message}. Cancel one, or wait until one ends, to post another.`;
  }
  return parsed.message || 'Unable to save the event.';
}

interface PersonalEventFormProps {
  ganap?: GanapDetail;
}

/**
 * The short form for a personal event: name, start and end, and the place. Posting it makes an unlisted event
 * that people reach only by its link or QR; editing changes the host's own event.
 *
 * @param props - The event being edited; omitted to post a new one.
 * @returns The form.
 */
function PersonalEventForm({ ganap }: PersonalEventFormProps): ReactElement {
  const router = useRouter();
  const { contentClearance } = useTabBarInsets();
  const create = useCreatePersonalGanapMutation();
  const update = useUpdatePersonalGanapMutation();
  const editing: boolean = ganap !== undefined;
  const methods = useForm<PersonalGanapFormData>({
    resolver: zodResolver(personalGanapSchema),
    defaultValues: {
      title: ganap?.title ?? '',
      address: ganap?.address ?? '',
      description: ganap?.description ?? '',
    },
  });
  const [openedAt] = useState<Date>((): Date => new Date());
  const [initialStart] = useState<Date>((): Date => (ganap ? new Date(ganap.startDate) : defaultStart()));
  const [start, setStart] = useState<Date>(initialStart);
  const [end, setEnd] = useState<Date>(
    (): Date => (ganap?.endDate ? new Date(ganap.endDate) : new Date(initialStart.getTime() + DEFAULT_LENGTH_MS)),
  );
  const [place, setPlace] = useState<PickedPlace>(
    ganap ? { locationLat: ganap.locationLat, locationLong: ganap.locationLong } : DEFAULT_PLACE,
  );
  const [timeError, setTimeError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const isSaving: boolean = create.isPending || update.isPending;
  const startChanged: boolean = start.getTime() !== initialStart.getTime();

  const changeStart = (next: Date): void => {
    const length: number = end.getTime() - start.getTime();
    setStart(next);
    setEnd(new Date(next.getTime() + (length > 0 ? length : DEFAULT_LENGTH_MS)));
    setTimeError(null);
  };

  const save = async (values: PersonalGanapFormData): Promise<void> => {
    if ((!editing || startChanged) && start.getTime() <= Date.now()) {
      setTimeError('Pick a start time that has not passed yet.');
      return;
    }
    if (end.getTime() <= start.getTime()) {
      setTimeError('The end has to come after the start.');
      return;
    }
    setSaveError(null);
    const input: PersonalGanapInput = {
      title: values.title,
      address: values.address,
      description: values.description,
      ...place,
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    };
    try {
      if (ganap) {
        // An unchanged start may already have passed; the server only checks a start that is sent.
        await update.mutateAsync({
          ganapId: ganap.id,
          input: startChanged ? input : { ...input, startDate: undefined },
        });
        showToast('success', 'Changes saved.');
        router.back();
        return;
      }
      const created: GanapDetail = await create.mutateAsync(input);
      router.replace(Routes.ganapDetail(created.id));
    } catch (caught: unknown) {
      setSaveError(saveErrorMessage(caught instanceof Error ? caught : new Error('Unable to save the event.')));
    }
  };

  return (
    <View className="flex-1 bg-background">
      <ScreenHeader
        title={editing ? 'Edit event' : 'New personal event'}
        onBack={(): void => router.back()}
        backHint="Leaves without saving"
      />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: Spacing.md, paddingBottom: contentClearance + Spacing.md }}
        >
          <FormProvider {...methods}>
            {editing ? null : (
              <Text className="mb-lg text-body-md text-muted-foreground">
                Only people you send the link or QR to can find it. It shows as a personal event, not verified by
                Ganapps.
              </Text>
            )}
            <Input name="title" label="Name" placeholder="Ana's birthday" maxLength={120} autoCapitalize="sentences" />
            <DateTimeField
              testID="personal-event-start"
              label="Starts"
              value={start}
              onChange={changeStart}
              minimumDate={openedAt}
              error={timeError ?? undefined}
            />
            <DateTimeField
              testID="personal-event-end"
              label="Ends"
              value={end}
              onChange={(next: Date): void => {
                setEnd(next);
                setTimeError(null);
              }}
              minimumDate={start}
            />
            <Input
              name="address"
              label="Where"
              placeholder="12 Mabini St, Iloilo City"
              iconLeft={<MapPin />}
              maxLength={255}
              autoCapitalize="words"
            />
            <PlacePicker value={place} onChange={setPlace} />
            <Input
              name="description"
              label="Details (optional)"
              placeholder="Bring a dish to share."
              multiline
              maxLength={5000}
              autoCapitalize="sentences"
            />
          </FormProvider>
          {saveError ? (
            <View className="mb-md rounded-lg border border-destructive bg-background p-sm">
              <Text accessibilityLiveRegion="polite" className="text-body-md text-destructive">
                {saveError}
              </Text>
            </View>
          ) : null}
          <Button
            size="lg"
            loading={isSaving}
            disabled={isSaving}
            onPress={(): void => void methods.handleSubmit(save)()}
          >
            {editing ? 'Save changes' : 'Post event'}
          </Button>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/**
 * Posts a personal event, or edits one when opened with its id. Closed while `feature_personal_ganaps` is off.
 *
 * @returns The form, or why it cannot be shown.
 */
export default function PersonalEventScreen(): ReactElement {
  const { 'ganap-id': ganapId } = useLocalSearchParams<{ 'ganap-id'?: string }>();
  const enabled: boolean = useFeatureFlag('feature_personal_ganaps');
  const detail = useGanapDetailQuery(ganapId ?? '');
  const failure: Error | null = getQueryFailure(detail);

  if (!enabled) return <ErrorView error={new Error('The Personal events feature is currently disabled.')} />;
  if (ganapId === undefined) return <PersonalEventForm />;
  if (detail.isLoading) return <Loading />;
  if (failure) return <ErrorView error={failure} onRetry={(): void => void detail.refetch()} />;
  if (!detail.data || detail.data.isMine !== true) {
    return <ErrorView error={new Error('Only the host can edit this event.')} />;
  }
  return <PersonalEventForm ganap={detail.data} />;
}
