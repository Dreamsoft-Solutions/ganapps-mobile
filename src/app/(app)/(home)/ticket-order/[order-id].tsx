import { useQueryClient } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import * as MediaLibrary from 'expo-media-library';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CircleAlert, CircleCheck } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/common/Button';
import { Empty } from '@/components/common/Empty';
import { ErrorView } from '@/components/common/Error';
import { ListGroup, ListRow } from '@/components/common/ListGroup';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { Routes } from '@/constants/routes';
import { Colors, Spacing } from '@/constants/theme';
import { ganapQueryKeys, useGanapDetailQuery } from '@/hooks/queries/useGanapsQuery';
import { ticketingQueryKeys, useTicketOrderQuery } from '@/hooks/queries/useTicketingQuery';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useScrollEdge } from '@/hooks/useScrollEdge';
import { showToast } from '@/store/toast.store';
import type { TicketOrder } from '@/types/ticketing.types';
import { formatPeso } from '@/utils/money';
import { getQueryFailure } from '@/utils/query-failure';

/** Whole seconds left until a moment, never below zero. */
function secondsUntil(iso: string, now: number): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 1000));
}

/** Seconds as m:ss. */
function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Saves a QR Ph data URI to the photo library so the buyer can pay from a banking app on the same phone. */
async function saveQr(dataUri: string, orderId: string): Promise<void> {
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) {
    showToast('error', 'Photo access needed', 'Allow Ganapps to add the QR code to your photos, then try again.');
    return;
  }
  const extension: string = dataUri.startsWith('data:image/jpeg') ? 'jpg' : 'png';
  const file = new File(Paths.cache, `qrph-${orderId}.${extension}`);
  if (file.exists) file.delete();
  file.create();
  await file.write(dataUri.slice(dataUri.indexOf(',') + 1), { encoding: 'base64' });
  await MediaLibrary.Asset.create(file.uri);
  showToast('success', 'QR code saved', 'Open your banking or e-wallet app and pay with the saved QR code.');
}

/**
 * Checkout for one Order: the QR Ph code with a countdown to the end of the hold, then the payment confirmation.
 * The Order counts as paid only when the server says so; the screen checks every few seconds.
 *
 * @returns The checkout, the confirmation, or the ended or failed state with a way to try again.
 */
export default function TicketOrderRoute(): ReactElement {
  const { 'order-id': orderId } = useLocalSearchParams<{ 'order-id': string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = Colors[useResolvedTheme()];
  const queryClient = useQueryClient();
  const { scrolled, onScroll } = useScrollEdge();
  const orderQuery = useTicketOrderQuery(orderId);
  const order: TicketOrder | undefined = orderQuery.data;
  const detailQuery = useGanapDetailQuery(order?.ganapId ?? '');
  const [now, setNow] = useState<number>((): number => Date.now());
  const [saving, setSaving] = useState<boolean>(false);
  const status = order?.status;
  const ticketingOn: boolean = useFeatureFlag('feature_ticketing');

  useEffect((): (() => void) | undefined => {
    if (status !== 'AWAITING_PAYMENT') return undefined;
    const timer = setInterval((): void => setNow(Date.now()), 1000);
    return (): void => clearInterval(timer);
  }, [status]);

  useEffect((): void => {
    // The payment registered the buyer: the event's own screen should say Going when they return.
    if (status === 'PAID' && order) {
      void queryClient.invalidateQueries({ queryKey: ganapQueryKeys.detail(order.ganapId) });
      void queryClient.invalidateQueries({ queryKey: ticketingQueryKeys.types(order.ganapId) });
      void queryClient.invalidateQueries({ queryKey: ticketingQueryKeys.mine() });
    }
  }, [status, order, queryClient]);

  const failure: Error | null = getQueryFailure(orderQuery);
  const header = (
    <ScreenHeader
      title={status === 'PAID' ? 'Payment received' : status === 'AWAITING_PAYMENT' ? 'Pay with QR Ph' : 'Checkout'}
      subtitle={detailQuery.data?.title}
      onBack={router.back}
      backHint="Returns to event details"
      scrolled={scrolled}
    />
  );

  if (!ticketingOn) {
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader title="Checkout" onBack={router.back} backHint="Returns to event details" />
        <Empty message="Buying tickets is not available in the app yet." />
      </View>
    );
  }

  if (!order) {
    return (
      <View className="flex-1 bg-background">
        {header}
        {failure ? <ErrorView error={failure} onRetry={(): void => void orderQuery.refetch()} /> : <Loading />}
      </View>
    );
  }

  const left: number = secondsUntil(order.holdExpiresAt, now);
  const ended: boolean = status === 'EXPIRED' || status === 'FAILED' || (status === 'AWAITING_PAYMENT' && left === 0);
  const tickets: string = order.quantity === 1 ? '1 ticket' : `${order.quantity} tickets`;
  const tryAgain = (): void => router.replace(Routes.ganapTickets(order.ganapId));

  return (
    <View className="flex-1 bg-background">
      {header}
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, paddingBottom: 160 }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
      >
        {status === 'PAID' ? (
          <View className="mb-lg items-center gap-sm py-lg">
            <CircleCheck size={48} color={colors['primary-text']} />
            <Text className="text-center text-headline-sm" accessibilityRole="header">
              You have {tickets}
            </Text>
            <Text className="text-center text-body-md text-muted-foreground">
              {detailQuery.data ? `See you at ${detailQuery.data.title}.` : 'See you there.'}
            </Text>
          </View>
        ) : ended ? (
          <View className="mb-lg items-center gap-sm py-lg">
            <CircleAlert size={48} color={colors.destructive} />
            <Text className="text-center text-headline-sm" accessibilityRole="header">
              {status === 'FAILED' ? 'The payment did not go through' : 'Your hold ended'}
            </Text>
            <Text className="text-center text-body-md text-muted-foreground">
              {status === 'FAILED'
                ? 'Nothing was charged for these tickets. You can try again.'
                : 'The tickets were released before a payment came in. If you paid just now, wait a moment; otherwise try again.'}
            </Text>
          </View>
        ) : order.payWith?.method === 'qrph' ? (
          <View className="mb-lg items-center gap-md">
            <View
              className="rounded-xl p-md"
              style={{ backgroundColor: Colors.light.background }}
              accessible
              accessibilityRole="image"
              accessibilityLabel="QR Ph code for this payment"
            >
              <Image
                source={{ uri: order.payWith.qrCodeImage }}
                style={{ width: 240, height: 240 }}
                contentFit="contain"
              />
            </View>
            <Text className="text-center text-body-md text-muted-foreground">
              Scan this with your banking or e-wallet app, or save it and pay from the app on this phone.
            </Text>
            <Text className="text-label-lg" accessibilityLiveRegion="polite">
              Tickets held for {clock(left)}
            </Text>
          </View>
        ) : (
          <Text className="mb-lg text-center text-body-md text-muted-foreground">
            Finish paying on the payment page. Tickets held for {clock(left)}.
          </Text>
        )}

        <ListGroup
          header="Order"
          footer={status === 'PAID' && order.feePayer === 'BUYER' && order.feeMinor > 0 ? order.feeNote : undefined}
        >
          <ListRow title={tickets} value={formatPeso(order.unitPriceMinor * order.quantity)} />
          {order.feePayer === 'BUYER' ? <ListRow title="Processing fee" value={formatPeso(order.feeMinor)} /> : null}
          <ListRow title={status === 'PAID' ? 'Paid' : 'Total'} value={formatPeso(order.totalMinor)} />
        </ListGroup>
      </ScrollView>

      <View
        pointerEvents="box-none"
        className="absolute inset-x-0 bottom-0 gap-sm px-md"
        style={{ paddingBottom: insets.bottom + Spacing['island-inset'] }}
      >
        {status === 'PAID' ? (
          <Button size="lg" onPress={(): void => router.replace(Routes.myTickets(order.ganapId))}>
            View tickets
          </Button>
        ) : ended ? (
          <Button size="lg" onPress={tryAgain}>
            Try again
          </Button>
        ) : order.payWith?.method === 'qrph' ? (
          <Button
            size="lg"
            loading={saving}
            disabled={saving}
            onPress={(): void => {
              if (order.payWith?.method !== 'qrph') return;
              setSaving(true);
              saveQr(order.payWith.qrCodeImage, order.id)
                .catch((): void => {
                  showToast('error', 'Unable to save the QR code', 'Please try again.');
                })
                .finally((): void => setSaving(false));
            }}
          >
            Save QR code
          </Button>
        ) : order.payWith?.method === 'redirect' ? (
          <Button
            size="lg"
            onPress={(): void => void Linking.openURL(order.payWith?.method === 'redirect' ? order.payWith.url : '')}
          >
            Open payment page
          </Button>
        ) : null}
      </View>
    </View>
  );
}
