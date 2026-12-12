import { useMutation } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Minus, Plus } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useCallback, useState } from 'react';
import { BackHandler, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ticketingAPI } from '@/api/endpoints/ticketing';
import { Button } from '@/components/common/Button';
import { Empty } from '@/components/common/Empty';
import { ErrorView } from '@/components/common/Error';
import { IconButton } from '@/components/common/IconButton';
import { ListGroup, ListRow } from '@/components/common/ListGroup';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { DynamicForm, HeaderStepLabel } from '@/components/forms/DynamicForm';
import { VenueLayoutPicker } from '@/components/ticketing/VenueLayoutPicker';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { VenueWalk } from '@/components/venue-3d/VenueWalk';
import { type WalkSpot, walkSpotsOf } from '@/components/venue-3d/walk-spots';
import { Routes } from '@/constants/routes';
import { Colors, Spacing } from '@/constants/theme';
import { useFormBlocksQuery, useGanapDetailQuery } from '@/hooks/queries/useGanapsQuery';
import { useTicketTypesQuery, useVenueLayoutQuery } from '@/hooks/queries/useTicketingQuery';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useScrollEdge } from '@/hooks/useScrollEdge';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { SubmitFormAnswersInput } from '@/types/ganap.types';
import type { BuyerTicketType, CreateTicketOrderInput, TicketOrder, VenueSpot } from '@/types/ticketing.types';
import { formatPeso } from '@/utils/money';
import { getQueryFailure } from '@/utils/query-failure';

/** What one Ticket Type row says under its name. */
function typeDetail(type: BuyerTicketType): string {
  if (!type.onSale) return type.remaining === 0 ? 'Sold out' : 'Not on sale';
  return type.remaining <= 10 ? `${type.remaining} left` : 'Available';
}

/**
 * Buying tickets for a ticketed Ganap: pick a Ticket Type and how many, answer the registration form when the
 * Ganap has one the buyer has not answered, then hold the tickets and go to checkout.
 *
 * A Ganap with a layout also offers its venue as a 3D walk (behind `feature_venue_layouts_3d`): Rent on a Table
 * or Area there closes the walk and picks that spot here, as a tap on the 2D map does.
 *
 * @returns The ticket menu, the 3D walk, the form step, or their loading and error states.
 */
export default function GanapTicketsRoute(): ReactElement {
  const { 'ganap-id': ganapId } = useLocalSearchParams<{
    'ganap-id': string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = Colors[useResolvedTheme()];
  const { scrolled, onScroll } = useScrollEdge();
  const detailQuery = useGanapDetailQuery(ganapId);
  const typesQuery = useTicketTypesQuery(ganapId);
  const answered: boolean = detailQuery.data?.myRegistration?.registrationFormSubmittedAt != null;
  const blocksQuery = useFormBlocksQuery(ganapId, 'REGISTRATION', {
    enabled: detailQuery.data !== undefined && !answered,
  });
  const [typeId, setTypeId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState<number>(1);
  const [step, setStep] = useState<'menu' | 'walk' | 'form'>('menu');
  const ticketingOn: boolean = useFeatureFlag('feature_ticketing');
  const layoutsOn: boolean = useFeatureFlag('feature_venue_layouts');
  const walkOn: boolean = useFeatureFlag('feature_venue_layouts_3d');
  const layoutQuery = useVenueLayoutQuery(ganapId, ticketingOn && layoutsOn);
  const order = useMutation<TicketOrder, Error, CreateTicketOrderInput>({
    mutationFn: (input: CreateTicketOrderInput): Promise<TicketOrder> => ticketingAPI.createOrder(ganapId, input),
    onSuccess: (created: TicketOrder): void => router.replace(Routes.ticketOrder(created.id)),
  });

  const types: BuyerTicketType[] = typesQuery.data?.types ?? [];
  const onSaleTypes: BuyerTicketType[] = types.filter((type: BuyerTicketType): boolean => type.onSale);
  // Tables and Areas are picked on the layout; the list keeps general admission (#354).
  const spots: VenueSpot[] = layoutsOn
    ? (layoutQuery.data?.spots ?? []).filter((spot: VenueSpot): boolean => spot.ticketTypeId !== null)
    : [];
  const spotTypeIds: ReadonlySet<string | null> = new Set(spots.map((spot: VenueSpot) => spot.ticketTypeId));
  const listTypes: BuyerTicketType[] = types.filter((type: BuyerTicketType): boolean => !spotTypeIds.has(type.id));
  const selected: BuyerTicketType | undefined =
    types.find((type: BuyerTicketType): boolean => type.id === typeId && type.onSale) ??
    listTypes.find((type: BuyerTicketType): boolean => type.onSale);
  const selectedSpot: VenueSpot | undefined = spots.find(
    (spot: VenueSpot): boolean => spot.ticketTypeId === selected?.id,
  );
  // An Area is sold whole: one order takes all of it.
  const wholeArea: boolean = selectedSpot?.kind === 'AREA';
  const maxQuantity: number = selected ? Math.min(typesQuery.data?.orderLimit ?? 1, selected.remaining) : 1;
  const count: number = wholeArea && selectedSpot ? selectedSpot.capacity : Math.min(quantity, maxQuantity);
  const blocks = answered ? [] : (blocksQuery.data ?? []);
  const needsForm: boolean = blocks.length > 0;
  const stepCount: number = needsForm ? 3 : 2;

  const buy = (answers?: SubmitFormAnswersInput['answers']): void => {
    if (!selected) return;
    order.mutate({ ticketTypeId: selected.id, quantity: count, answers });
  };
  const pickSpot = (spot: VenueSpot): void => {
    setTypeId(spot.ticketTypeId);
    setQuantity(1);
  };

  const walking: boolean = step === 'walk';
  useFocusEffect(
    useCallback((): (() => void) | undefined => {
      if (!walking) return undefined;
      /** Android's back button closes the walk, as the header's does, instead of leaving the ticket screen. */
      const subscription = BackHandler.addEventListener('hardwareBackPress', (): boolean => {
        setStep('menu');
        return true;
      });
      return (): void => subscription.remove();
    }, [walking]),
  );

  if (!ticketingOn) {
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader title="Tickets" onBack={router.back} backHint="Returns to event details" />
        <Empty message="Buying tickets is not available in the app yet." />
      </View>
    );
  }

  if (walking && layoutQuery.data) {
    const layout = { ...layoutQuery.data, spots };
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader
          title="3D view"
          subtitle={detailQuery.data?.title}
          onBack={(): void => setStep('menu')}
          backHint="Returns to the ticket menu"
        />
        <VenueWalk
          layout={layout}
          spots={walkSpotsOf(layout, types)}
          initialFloorId={selectedSpot?.floorId}
          onRent={(rented: WalkSpot): void => {
            const spot: VenueSpot | undefined = spots.find(
              (candidate: VenueSpot): boolean => candidate.elementId === rented.elementId,
            );
            if (spot) pickSpot(spot);
            setStep('menu');
          }}
        />
      </View>
    );
  }

  if (step === 'form' && selected && detailQuery.data) {
    return (
      <DynamicForm
        title="Registration"
        description="The organizer asks these before you pay. Your answers are saved when the payment goes through."
        submitLabel="Continue to payment"
        ganapTitle={detailQuery.data.title}
        stepLabel={`Step 2 of ${stepCount}`}
        blocks={blocks}
        isSubmitting={order.isPending}
        submissionError={order.error}
        onBack={(): void => setStep('menu')}
        onDirtyChange={(): void => undefined}
        onSubmit={async (input: SubmitFormAnswersInput): Promise<void> => buy(input.answers)}
      />
    );
  }

  const failure: Error | null =
    getQueryFailure(detailQuery) ?? getQueryFailure(typesQuery) ?? getQueryFailure(blocksQuery);
  const loading: boolean =
    detailQuery.isLoading ||
    typesQuery.isLoading ||
    (!answered && blocksQuery.isLoading) ||
    (layoutsOn && layoutQuery.isLoading);

  return (
    <View className="flex-1 bg-background">
      <ScreenHeader
        title="Tickets"
        subtitle={detailQuery.data?.title}
        onBack={router.back}
        backHint="Returns to event details"
        scrolled={scrolled}
        right={<HeaderStepLabel label={selected ? `Step 1 of ${stepCount}` : undefined} />}
      />
      {loading ? (
        <Loading />
      ) : failure ? (
        <ErrorView
          error={failure}
          onRetry={(): void => {
            void detailQuery.refetch();
            void typesQuery.refetch();
            void blocksQuery.refetch();
          }}
        />
      ) : onSaleTypes.length === 0 ? (
        <Empty message="No tickets are on sale right now. Check back later." />
      ) : (
        <>
          <ScrollView
            className="flex-1"
            contentContainerStyle={{
              paddingHorizontal: Spacing.md,
              paddingTop: Spacing.sm,
              paddingBottom: 160,
            }}
            onScroll={onScroll}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
          >
            {spots.length > 0 && layoutQuery.data ? (
              <>
                <VenueLayoutPicker
                  layout={{ ...layoutQuery.data, spots }}
                  types={types}
                  selectedTypeId={selected?.id}
                  onSelect={pickSpot}
                  onViewIn3d={walkOn ? (): void => setStep('walk') : undefined}
                />
                <View className="h-lg" />
              </>
            ) : null}
            {listTypes.length > 0 ? (
              <ListGroup
                header={spots.length > 0 ? 'General admission' : 'Ticket'}
                footer={
                  typesQuery.data?.feePayer === 'BUYER'
                    ? 'Prices include the processing fee.'
                    : 'The organizer pays the processing fee.'
                }
              >
                {listTypes.map(
                  (type: BuyerTicketType): ReactElement => (
                    <ListRow
                      key={type.id}
                      title={type.name}
                      detail={typeDetail(type)}
                      value={formatPeso(type.finalPriceMinor)}
                      checked={type.id === selected?.id}
                      onPress={type.onSale ? (): void => setTypeId(type.id) : undefined}
                      accessibilityHint="Selects this ticket"
                    />
                  ),
                )}
              </ListGroup>
            ) : null}
            <View className="h-lg" />
            {wholeArea && selectedSpot ? (
              <ListGroup header="Quantity" footer="An area is sold whole, to one buyer.">
                <ListRow title={`${selectedSpot.capacity} tickets`} detail={selectedSpot.label ?? 'Area'} />
              </ListGroup>
            ) : selected ? (
              <ListGroup header="Quantity" footer={`Up to ${maxQuantity} in one order.`}>
                <ListRow
                  title={count === 1 ? '1 ticket' : `${count} tickets`}
                  control={
                    <View className="flex-row items-center gap-sm">
                      <IconButton
                        variant="glass"
                        size="sm"
                        accessibilityLabel="One fewer ticket"
                        disabled={count <= 1}
                        onPress={(): void => setQuantity(count - 1)}
                      >
                        <Minus size={16} color={colors.foreground} />
                      </IconButton>
                      <IconButton
                        variant="glass"
                        size="sm"
                        accessibilityLabel="One more ticket"
                        disabled={count >= maxQuantity}
                        onPress={(): void => setQuantity(count + 1)}
                      >
                        <Plus size={16} color={colors.foreground} />
                      </IconButton>
                    </View>
                  }
                />
              </ListGroup>
            ) : null}
          </ScrollView>
          <View
            pointerEvents="box-none"
            className="absolute inset-x-0 bottom-0 px-md"
            style={{ paddingBottom: insets.bottom + Spacing['island-inset'] }}
          >
            {order.error && !needsForm ? (
              <View className="mb-sm rounded-lg bg-card px-md py-sm">
                <Text accessibilityRole="alert" className="text-body-md text-destructive">
                  {order.error.message}
                </Text>
              </View>
            ) : null}
            <Button
              size="lg"
              loading={order.isPending}
              disabled={order.isPending || !selected}
              onPress={(): void => (needsForm ? setStep('form') : buy())}
            >
              {needsForm ? 'Continue' : 'Continue to payment'}
            </Button>
          </View>
        </>
      )}
    </View>
  );
}
