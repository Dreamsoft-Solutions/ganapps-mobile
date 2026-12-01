import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, BadgeCheck, Globe, Mail, MapPin } from 'lucide-react-native';
import { type ReactElement, useCallback, useState } from 'react';
import {
  BackHandler,
  Linking,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { Avatar } from '@/components/common/Avatar';
import { ErrorView } from '@/components/common/Error';
import { IconButton } from '@/components/common/IconButton';
import { ListGroup, ListRow } from '@/components/common/ListGroup';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { CoverHeader } from '@/components/navigation/CoverHeader';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { isProfileCoverCollapsed, ProfileCoverBanner } from '@/components/profile/ProfileCover';
import { Routes } from '@/constants/routes';
import { Colors } from '@/constants/theme';
import { useBusinessDetailQuery } from '@/hooks/queries/useBusinessesQuery';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { useTabBarInsets } from '@/hooks/useTabBarInsets';
import { useAuthStore } from '@/store/auth.store';
import { showToast } from '@/store/toast.store';
import { businessEmailUrl, businessWebsiteUrl } from '@/utils/business-profile';
import { resolveImageUrl } from '@/utils/image-url';
import { getQueryFailure } from '@/utils/query-failure';

/**
 * The organization page, reached from an event's Hosted by card, in Ganapps Glass: the Business cover (or the
 * shared banner when it has none) runs under the status bar with Back on glass, the logo sits over its edge
 * as on the Profile cover, then the name and verified check, About, and the contact rows. Loading and error
 * states use the plain header.
 *
 * @returns Organization profile with independent loading, retry, pull to refresh and back navigation
 */
export default function BusinessProfileScreen(): ReactElement {
  const { 'business-id': businessId, returnTo } = useLocalSearchParams<{ 'business-id': string; returnTo?: string }>();
  const isMyEventsOrigin: boolean = returnTo === 'my-events';
  const query = useBusinessDetailQuery(businessId);
  const token: string | null = useAuthStore((state): string | null => state.token);
  const router = useRouter();
  const theme = useResolvedTheme();
  const { contentClearance } = useTabBarInsets();
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const refetch = query.refetch;
  useFocusEffect(
    useCallback((): void => {
      if (token && businessId) void refetch();
    }, [token, businessId, refetch]),
  );
  const handleBack = useCallback((): void => {
    if (isMyEventsOrigin) {
      if (router.canDismiss()) router.dismiss();
      router.replace(Routes.app.ganaps);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace(Routes.app.home);
  }, [isMyEventsOrigin, router]);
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
  const backHint: string = isMyEventsOrigin ? 'Returns to My Events' : 'Returns to the previous screen';
  const header: ReactElement = (
    <>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: !isMyEventsOrigin }} />
      <ScreenHeader title="Organization" backHint={backHint} onBack={handleBack} />
    </>
  );
  const business = query.data;
  const website: string | null = businessWebsiteUrl(business?.websiteUrl);
  const email: string | null = businessEmailUrl(business?.publicContactEmail);

  async function openLink(url: string): Promise<void> {
    try {
      await Linking.openURL(url);
    } catch {
      showToast('error', 'Unable to open this link. Please try again.');
    }
  }
  if (query.isLoading)
    return (
      <View className="flex-1 bg-background">
        {header}
        <Loading />
      </View>
    );
  const failure: Error | null = getQueryFailure(query);
  if (failure || !business)
    return (
      <View className="flex-1 bg-background">
        {header}
        <ErrorView
          error={failure ?? new Error('Organization not found')}
          onRetry={(): void => {
            if (token && businessId) void refetch();
          }}
        />
      </View>
    );
  const verified: boolean = business.verificationStatus === 'ACTIVE';
  const address: string = business.address?.trim() ?? '';
  const websiteHost: string | null = website ? new URL(website).host : null;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerShown: false, gestureEnabled: !isMyEventsOrigin }} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: contentClearance }}
        showsVerticalScrollIndicator={false}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>): void =>
          setCollapsed(isProfileCoverCollapsed(event))
        }
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={(): void => {
              if (token) void refetch();
            }}
            colors={[Colors[theme]['primary-text']]}
            tintColor={Colors[theme]['primary-text']}
            progressBackgroundColor={Colors[theme].card}
          />
        }
      >
        <ProfileCoverBanner imageUri={resolveImageUrl(business.coverImage)} imageLabel={`${business.name} cover`} />

        <View className="-mt-14 w-full max-w-3xl items-center self-center px-md">
          <View className="rounded-full bg-background p-1">
            <Avatar src={resolveImageUrl(business.displayPicture)} name={business.name} size="lg" />
          </View>
          <View className="mt-sm flex-row items-center justify-center gap-xs self-stretch">
            <Text
              className="shrink text-center font-allo-bold text-headline-lg"
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              accessibilityRole="header"
              accessibilityLabel={verified ? `${business.name}, verified` : business.name}
            >
              {business.name}
            </Text>
            {verified && <BadgeCheck size={22} className="text-primary-text" />}
          </View>
        </View>

        <View className="w-full max-w-3xl gap-lg self-center px-md pt-lg">
          <View className="gap-xs">
            <Text className="px-md text-label-md text-muted-foreground" accessibilityRole="header">
              About
            </Text>
            <View className="rounded-xl bg-card p-md">
              <Text className="text-body-lg">
                {business.bio?.trim() || 'This organization has not added a description yet.'}
              </Text>
            </View>
          </View>

          {address || website || email ? (
            <ListGroup header="Contact">
              {address ? <ListRow icon={MapPin} title="Organization location" detail={address} /> : null}
              {website ? (
                <ListRow
                  icon={Globe}
                  title="Visit website"
                  detail={websiteHost ?? undefined}
                  chevron
                  accessibilityHint="Opens the organization's website in your browser"
                  onPress={(): void => void openLink(website)}
                />
              ) : null}
              {email ? (
                <ListRow
                  icon={Mail}
                  title="Email organization"
                  detail={business.publicContactEmail ?? undefined}
                  chevron
                  accessibilityHint="Opens your email app with the organization's published contact address"
                  onPress={(): void => void openLink(email)}
                />
              ) : null}
            </ListGroup>
          ) : null}
        </View>
      </ScrollView>
      <CoverHeader
        title={business.name}
        collapsed={collapsed}
        leading={
          <IconButton variant="glass" accessibilityLabel="Go back" accessibilityHint={backHint} onPress={handleBack}>
            <ArrowLeft size={20} />
          </IconButton>
        }
      />
    </View>
  );
}
