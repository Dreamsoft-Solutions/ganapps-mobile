import { useRouter } from 'expo-router';
import {
  Ban,
  Box,
  FileText,
  LogOut,
  Mail,
  Monitor,
  Moon,
  type LucideIcon,
  Shield,
  Sun,
  Zap,
} from 'lucide-react-native';
import type { ReactElement } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { ListGroup, ListRow } from '@/components/common/ListGroup';
import { openLegalPage, openSupportEmail, SUPPORT_EMAIL } from '@/components/common/LegalLinks';
import { DeleteAccountForm } from '@/components/forms/DeleteAccountForm';
import { useAuth } from '@/hooks/useAuth';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { Colors } from '@/constants/theme';
import { Routes } from '@/constants/routes';
import { useBlockedUsersQuery } from '@/hooks/queries/useModerationQuery';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { useScrollEdge } from '@/hooks/useScrollEdge';
import { useTabBarInsets } from '@/hooks/useTabBarInsets';
import { type ThemeMode, useThemeStore } from '@/store/theme.store';
import { mix } from '@/utils/color-mix';

interface ThemeOption {
  mode: ThemeMode;
  label: string;
  icon: LucideIcon;
}

const THEME_OPTIONS = [
  { mode: 'light', label: 'Light', icon: Sun },
  { mode: 'dark', label: 'Dark', icon: Moon },
  { mode: 'system', label: 'System', icon: Monitor },
] as const satisfies readonly ThemeOption[];

/**
 * Settings: the inset grouped list of theme, performance mode, policy links, contact, blocked users, then
 * and a last group of Sign out and Delete account.
 *
 * @returns The account settings screen.
 */
export default function SettingsScreen(): ReactElement {
  const mode = useThemeStore((s) => s.mode);
  const setMode = useThemeStore((s) => s.setMode);
  const performanceMode = useThemeStore((s) => s.performanceMode);
  const setPerformanceMode = useThemeStore((s) => s.setPerformanceMode);
  const theme = useResolvedTheme();
  const blockedUsersQuery = useBlockedUsersQuery();
  const router = useRouter();
  const { contentClearance } = useTabBarInsets();
  const { logout, logoutMutation } = useAuth();
  const { scrolled, onScroll } = useScrollEdge();
  const venueWalkOn: boolean = useFeatureFlag('feature_venue_layouts_3d');

  const blockedCount: number = blockedUsersQuery.blockedUsers.length;
  const blockedValue: string | undefined =
    blockedCount > 0 ? `${blockedCount}${blockedUsersQuery.hasNextPage ? '+' : ''}` : undefined;

  return (
    <View className="flex-1 bg-background">
      <ScreenHeader
        title="Settings"
        large
        scrolled={scrolled}
        onBack={(): void => router.back()}
        backHint="Returns to your profile"
      />
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-lg px-md pt-sm"
        contentContainerStyle={{ paddingBottom: contentClearance }}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        <ListGroup header="Theme">
          {THEME_OPTIONS.map(
            (option: ThemeOption): ReactElement => (
              <ListRow
                key={option.mode}
                icon={option.icon}
                title={option.label}
                checked={option.mode === mode}
                onPress={(): void => {
                  void setMode(option.mode);
                }}
              />
            ),
          )}
        </ListGroup>

        <ListGroup
          header="Visual effects"
          footer="Flat glass instead of live glass over the map. Smoother on older phones and easier on the battery."
        >
          <ListRow
            icon={Zap}
            title="Performance mode"
            control={
              <Switch
                value={performanceMode}
                onValueChange={(enabled: boolean): void => {
                  void setPerformanceMode(enabled);
                }}
                accessibilityLabel="Performance mode"
                accessibilityHint="Draws flat glass instead of live glass over the map"
                trackColor={{ false: mix(Colors[theme]['muted-foreground'], 45), true: Colors[theme].primary }}
                thumbColor={performanceMode ? Colors[theme]['primary-foreground'] : Colors[theme]['muted-foreground']}
              />
            }
          />
        </ListGroup>

        {venueWalkOn ? (
          <ListGroup header="Preview" footer="A test venue for trying the 3D walk on this phone.">
            <ListRow
              icon={Box}
              title="3D venue walk"
              chevron
              accessibilityHint="Opens a test venue in 3D"
              onPress={(): void => router.push(Routes.venueWalk)}
            />
          </ListGroup>
        ) : null}

        <ListGroup header="Account and privacy">
          <ListRow
            icon={FileText}
            title="Terms of Service"
            chevron
            accessibilityHint="Opens in your browser"
            onPress={(): void => void openLegalPage(process.env.EXPO_PUBLIC_TERMS_URL)}
          />
          <ListRow
            icon={Shield}
            title="Privacy Policy"
            chevron
            accessibilityHint="Opens in your browser"
            onPress={(): void => void openLegalPage(process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL)}
          />
          <ListRow
            icon={Mail}
            title="Contact us"
            detail={SUPPORT_EMAIL}
            chevron
            accessibilityHint="Opens your email app"
            onPress={(): void => void openSupportEmail()}
          />
          <ListRow
            icon={Ban}
            title="Blocked users"
            value={blockedValue}
            chevron
            accessibilityHint="Shows the people you blocked"
            onPress={(): void => router.push(Routes.profileBlockedUsers)}
          />
        </ListGroup>

        <ListGroup footer="Deleting your account removes your profile, friends and event history.">
          <ListRow
            title={logoutMutation.isPending ? 'Signing out' : 'Sign out'}
            icon={LogOut}
            onPress={
              logoutMutation.isPending
                ? undefined
                : (): void => {
                    void logout();
                  }
            }
          />
          <DeleteAccountForm trigger="row" />
        </ListGroup>
      </ScrollView>
    </View>
  );
}
