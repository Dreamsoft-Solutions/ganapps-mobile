import { usePreventScreenCapture } from 'expo-screen-capture';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CircleAlert, CircleCheck } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ticketingAPI } from '@/api/endpoints/ticketing';
import { Button } from '@/components/common/Button';
import { Empty } from '@/components/common/Empty';
import { ListGroup, ListRow } from '@/components/common/ListGroup';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { Routes } from '@/constants/routes';
import { Colors, Spacing } from '@/constants/theme';
import { useMyTicketsQuery } from '@/hooks/queries/useTicketingQuery';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { useAuthStore } from '@/store/auth.store';
import type { HeldTicket, TicketCredential } from '@/types/ticketing.types';
import type { ParsedApiError } from '@/utils/error-handling';
import { formatDateTime } from '@/utils/formatting';
import { type TicketPass, secureStorage } from '@/utils/secure-storage';
import { ticketCodeStep, ticketDoorQr } from '@/utils/ticket-code';

type PassState =
  | { status: 'loading' }
  | { status: 'ready'; pass: TicketPass }
  /** The ticket left this account: sent to a friend, or not found. */
  | { status: 'gone' }
  /** No signal and never opened on this phone. */
  | { status: 'unavailable' };

/**
 * The ticket's pass: the copy in secure storage first, so it shows without signal, then a fresh credential when
 * the server answers. The secret never goes through the query cache.
 */
function useTicketPass(
  ticketId: string,
  liveTicket: HeldTicket | undefined,
  listed: boolean,
  holder: string,
): PassState {
  const [state, setState] = useState<PassState>({ status: 'loading' });

  useEffect((): (() => void) => {
    let active = true;
    const run = async (): Promise<void> => {
      const stored: TicketPass | null = await secureStorage.getTicketPass(ticketId).catch((): null => null);
      if (active && stored) setState({ status: 'ready', pass: stored });
      if (listed && !liveTicket) {
        await secureStorage.removeTicketPass(ticketId);
        if (active) setState({ status: 'gone' });
        return;
      }
      const ticket: HeldTicket | undefined = liveTicket ?? stored?.ticket;
      if (!ticket) {
        if (active && !stored) setState({ status: 'unavailable' });
        return;
      }
      try {
        const credential: TicketCredential = await ticketingAPI.getCredential(ticketId);
        const pass: TicketPass = { ticket, credential, holder: holder || stored?.holder || '' };
        await secureStorage.setTicketPass(pass);
        if (active) setState({ status: 'ready', pass });
      } catch (error: unknown) {
        if ((error as ParsedApiError).status === 404) {
          await secureStorage.removeTicketPass(ticketId);
          if (active) setState({ status: 'gone' });
        } else if (active && !stored) setState({ status: 'unavailable' });
      }
    };
    void run();
    return (): void => {
      active = false;
    };
  }, [ticketId, liveTicket, listed, holder]);

  return state;
}

/** The QR value for the current 30-second step, redrawn on each step boundary. */
function useDoorQr(credential: TicketCredential | undefined): string | null {
  const [qr, setQr] = useState<string | null>(null);

  useEffect((): (() => void) | undefined => {
    if (!credential) return undefined;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const draw = (): void => {
      const step: number = ticketCodeStep(credential, Date.now());
      void ticketDoorQr(credential, step).then((value: string): void => {
        if (active) setQr(value);
      });
      timer = setTimeout(draw, (step + 1) * credential.periodSeconds * 1000 - Date.now() + 50);
    };
    draw();
    return (): void => {
      active = false;
      clearTimeout(timer);
    };
  }, [credential]);

  return qr;
}

/** The used or no-longer-valid state shown in place of the QR. */
function TicketState({ used, ticket }: { used: boolean; ticket: HeldTicket }): ReactElement {
  const colors = Colors[useResolvedTheme()];
  const Icon = used ? CircleCheck : CircleAlert;
  return (
    <View className="items-center gap-sm py-lg">
      <Icon size={48} color={used ? colors['primary-text'] : colors.destructive} />
      <Text className="text-center text-headline-sm" accessibilityRole="header">
        {used ? 'Used at the door' : 'No longer valid'}
      </Text>
      <Text className="text-center text-body-md text-muted-foreground">
        {used && ticket.usedAt
          ? `Scanned ${formatDateTime(ticket.usedAt)}.`
          : 'This ticket was refunded or cancelled, so it will not open the door.'}
      </Text>
    </View>
  );
}

/**
 * One ticket: the Ganap, the Ticket Type, the holder and a QR whose code changes every 30 seconds. The code is
 * made on the phone, so it works without signal. Screenshots and screen recording are blocked here.
 *
 * @returns The ticket with its door QR, its used or void state, or a way back when it left this account.
 */
export default function ETicketRoute(): ReactElement {
  const { 'ticket-id': ticketId } = useLocalSearchParams<{ 'ticket-id': string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  usePreventScreenCapture();
  const ticketingOn: boolean = useFeatureFlag('feature_ticketing');
  const friendsOn: boolean = useFeatureFlag('feature_friends');
  const user = useAuthStore((state) => state.user);
  const ticketsQuery = useMyTicketsQuery();
  const liveTicket: HeldTicket | undefined = ticketsQuery.data?.find(
    (ticket: HeldTicket): boolean => ticket.id === ticketId,
  );
  const accountName: string = user ? `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || user.username : '';
  const passState: PassState = useTicketPass(ticketId, liveTicket, ticketsQuery.isSuccess, accountName);
  const pass: TicketPass | undefined = passState.status === 'ready' ? passState.pass : undefined;
  const qr: string | null = useDoorQr(pass?.credential);

  const header = (title: string, subtitle?: string): ReactElement => (
    <ScreenHeader title={title} subtitle={subtitle} onBack={router.back} backHint="Returns to your tickets" />
  );

  if (!ticketingOn) {
    return (
      <View className="flex-1 bg-background">
        {header('Ticket')}
        <Empty message="Tickets are not available in the app yet." />
      </View>
    );
  }
  if (passState.status === 'loading') {
    return (
      <View className="flex-1 bg-background">
        {header('Ticket')}
        <Loading />
      </View>
    );
  }
  if (passState.status === 'gone') {
    return (
      <View className="flex-1 bg-background">
        {header('Ticket')}
        <Empty message="This ticket is no longer in your account." />
      </View>
    );
  }
  if (!pass) {
    return (
      <View className="flex-1 bg-background">
        {header('Ticket')}
        <Empty message="Connect to the internet once to load this ticket. After that it works without signal." />
      </View>
    );
  }

  const ticket: HeldTicket = liveTicket ?? pass.ticket;
  const used: boolean = ticket.usedAt !== null;
  const invalid: boolean = ticket.voidedAt !== null;
  const holder: string = accountName || pass.holder;
  // The buyer keeps one ticket for each Ganap, so only an extra one can go to a friend.
  const hasAnother: boolean =
    ticketsQuery.data?.some((held: HeldTicket): boolean => held.ganapId === ticket.ganapId && held.id !== ticket.id) ??
    false;
  const canSend: boolean = friendsOn && ticket.canSend && hasAnother && !used && !invalid && liveTicket !== undefined;

  return (
    <View className="flex-1 bg-background">
      {header('Ticket', ticket.ganapTitle)}
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, paddingBottom: 160 }}
        showsVerticalScrollIndicator={false}
      >
        {used || invalid ? (
          <TicketState used={used} ticket={ticket} />
        ) : (
          <View className="items-center gap-md">
            <View
              className="rounded-xl p-md"
              style={{ backgroundColor: Colors.light.card }}
              accessible
              accessibilityRole="image"
              accessibilityLabel="Door QR code. It changes every 30 seconds."
            >
              {qr ? <QRCode value={qr} size={240} quietZone={8} /> : <View style={{ width: 256, height: 256 }} />}
            </View>
            <Text className="text-center text-body-md text-muted-foreground">
              Show this at the door. The code changes every 30 seconds, so a screenshot will not work.
            </Text>
          </View>
        )}
        <View style={{ height: Spacing.lg }} />
        <ListGroup>
          <ListRow title="Event" value={ticket.ganapTitle} />
          <ListRow title="Starts" value={formatDateTime(ticket.startDate)} />
          <ListRow title="Ticket" value={ticket.ticketTypeName} />
          {holder ? <ListRow title="Holder" value={holder} /> : null}
        </ListGroup>
      </ScrollView>
      {canSend ? (
        <View
          pointerEvents="box-none"
          className="absolute inset-x-0 bottom-0 px-md"
          style={{ paddingBottom: insets.bottom + Spacing['island-inset'] }}
        >
          <Button size="lg" variant="secondary" onPress={(): void => router.push(Routes.sendTicket(ticket.id))}>
            Send to a friend
          </Button>
        </View>
      ) : null}
    </View>
  );
}
