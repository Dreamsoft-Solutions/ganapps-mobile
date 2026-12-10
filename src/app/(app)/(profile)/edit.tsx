import { useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { type ReactElement, useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { View } from 'react-native';
import { ErrorView } from '@/components/common/Error';
import { IconButton } from '@/components/common/IconButton';
import { Loading } from '@/components/common/Loading';
import { EditProfileForm } from '@/components/forms/EditProfileForm';
import { CoverHeader } from '@/components/navigation/CoverHeader';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { isProfileCoverCollapsed } from '@/components/profile/ProfileCover';
import { useAuthQuery } from '@/hooks/queries/useAuthQuery';
import { getQueryFailure } from '@/utils/query-failure';

/**
 * Edit profile: the form under a preview of the Profile cover, with Back floating on glass and the title
 * appearing on the Bar once the cover scrolls away. Loading and error states use the plain header.
 *
 * @returns The current User profile form or its loading/error state.
 */
export default function EditProfileScreen(): ReactElement {
  const profileQuery = useAuthQuery();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const failure: Error | null = getQueryFailure(profileQuery);

  if (!profileQuery.data || failure) {
    let fallback: ReactElement;
    if (profileQuery.isLoading) fallback = <Loading message="Loading your profile" />;
    else if (failure) fallback = <ErrorView error={failure} onRetry={(): void => void profileQuery.refetch()} />;
    else fallback = <ErrorView error={new Error('Profile not found')} />;
    return (
      <View className="flex-1 bg-background">
        <ScreenHeader title="Edit profile" onBack={(): void => router.back()} backHint="Returns to your profile" />
        {fallback}
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <EditProfileForm
        user={profileQuery.data}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>): void =>
          setCollapsed(isProfileCoverCollapsed(event))
        }
      />
      <CoverHeader
        title="Edit profile"
        collapsed={collapsed}
        leading={
          <IconButton
            variant="glass"
            accessibilityLabel="Go back"
            accessibilityHint="Returns to your profile"
            onPress={(): void => router.back()}
          >
            <ArrowLeft size={20} />
          </IconButton>
        }
      />
    </View>
  );
}
