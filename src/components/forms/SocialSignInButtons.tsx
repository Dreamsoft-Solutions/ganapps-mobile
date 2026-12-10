import AntDesign from '@expo/vector-icons/AntDesign';
import type { ReactElement } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Colors } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { UseSocialSignInResult } from '@/hooks/useSocialSignIn';

/** Brand glyph size, matched to the 18dp the Button gives its own icons on `auth` and `lg`. */
const BRAND_ICON_SIZE = 18;

/**
 * Google brand icon used in the social sign-in button.
 *
 * @returns The Google brand glyph rendered on native and web.
 */
function GoogleIcon(): ReactElement {
  return (
    <AntDesign
      name="google"
      size={BRAND_ICON_SIZE}
      color={Colors[useResolvedTheme()].primary}
      accessibilityLabel="Google logo"
      accessibilityRole="image"
    />
  );
}

/**
 * Apple logo for the Apple sign-in button, in the label's colour as Apple's white-style button draws it.
 *
 * @returns The Apple logo glyph.
 */
function AppleIcon(): ReactElement {
  return (
    <AntDesign
      name="apple"
      size={BRAND_ICON_SIZE}
      color={Colors[useResolvedTheme()].foreground}
      accessibilityLabel="Apple logo"
      accessibilityRole="image"
    />
  );
}

/** Props for {@link SocialSignInButtons}. */
export interface SocialSignInButtonsProps {
  /** The result of `useSocialSignIn`, which owns the flows and their state. */
  social: UseSocialSignInResult;
  /** Button height: `auth` beside the sign-in form's fields, `lg` on Welcome. Defaults to `'auth'`. */
  size?: 'auth' | 'lg';
}

/**
 * The Apple and Google sign-in buttons side by side, labelled with the provider name and its logo, each
 * shown only when its provider is available. A lone provider takes the whole row with its full
 * "Continue with ..." title. Screen readers always hear
 * "Continue with Apple" and "Continue with Google". The caller renders `social.error`.
 *
 * Apple's native button only draws its own titles ("Continue with Apple"), so Apple is a Glass button
 * like Google, matching Apple's white button style (logo and label in the foreground colour).
 *
 * @param props - The social sign-in state and actions, and the button height
 * @returns The row of buttons, or null when no provider is available
 * @example
 * const social = useSocialSignIn(useAuth());
 * <View className="gap-3"><SocialSignInButtons social={social} size="lg" /></View>
 */
export function SocialSignInButtons({ social, size = 'auth' }: SocialSignInButtonsProps): ReactElement | null {
  if (!social.showApple && !social.showGoogle) return null;
  const shared: boolean = social.showApple && social.showGoogle;

  return (
    <View className="flex-row gap-sm">
      {social.showApple && (
        <View className="flex-1">
          <Button
            variant="outline"
            onPress={social.signInWithApple}
            size={size}
            leftIcon={<AppleIcon />}
            loading={social.applePending}
            disabled={social.applePending}
            accessibilityLabel="Continue with Apple"
          >
            {shared ? 'Apple' : 'Continue with Apple'}
          </Button>
        </View>
      )}

      {social.showGoogle && (
        <View className="flex-1">
          <Button
            variant="outline"
            onPress={social.signInWithGoogle}
            size={size}
            leftIcon={<GoogleIcon />}
            loading={social.googlePending}
            disabled={social.googlePending}
            accessibilityLabel="Continue with Google"
          >
            {shared ? 'Google' : 'Continue with Google'}
          </Button>
        </View>
      )}
    </View>
  );
}
