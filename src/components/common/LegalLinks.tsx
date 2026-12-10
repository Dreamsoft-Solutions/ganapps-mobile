import type { ReactElement } from 'react';
import { Linking, View } from 'react-native';
import { showToast } from '@/store/toast.store';
import { Button } from './Button';

interface LegalLinksProps {
  includeDeletion?: boolean;
  /** Shows only the Terms and Privacy links, side by side, for screens with no room for the stack. */
  inline?: boolean;
}

/** Where Contact us writes to. */
export const SUPPORT_EMAIL = 'contact@ganapps.com';

/**
 * Opens a policy page in the browser, or shows an error toast when the URL is missing or not https.
 * @param url - The page's address, usually from an `EXPO_PUBLIC_*_URL` variable.
 * @returns Resolves once the browser opened or the toast showed.
 * @example
 * void openLegalPage(process.env.EXPO_PUBLIC_TERMS_URL);
 */
export async function openLegalPage(url: string | undefined): Promise<void> {
  try {
    if (!url || new URL(url).protocol !== 'https:') throw new Error('Missing legal URL');
    await Linking.openURL(url);
  } catch {
    showToast('error', 'Unable to open this page. Please try again later.');
  }
}

/**
 * Opens the email app addressed to {@link SUPPORT_EMAIL}, or shows the address in a toast when it cannot.
 * @returns Resolves once the email app opened or the toast showed.
 */
export async function openSupportEmail(): Promise<void> {
  try {
    await Linking.openURL(`mailto:${SUPPORT_EMAIL}`);
  } catch {
    showToast('error', `Unable to open your email app. Email us at ${SUPPORT_EMAIL}.`);
  }
}

/**
 * Opens public policy pages, the support email, and the account deletion request resource.
 * @param props - Whether to include account deletion alongside the policy links, or to show only the two policy links in a row.
 * @returns Accessible policy and contact controls shared by authentication and settings.
 */
export function LegalLinks({ includeDeletion = false, inline = false }: LegalLinksProps): ReactElement {
  if (inline) {
    return (
      <View className="flex-row flex-wrap justify-center gap-md">
        <Button variant="link" onPress={(): Promise<void> => openLegalPage(process.env.EXPO_PUBLIC_TERMS_URL)}>
          Terms of Service
        </Button>
        <Button variant="link" onPress={(): Promise<void> => openLegalPage(process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL)}>
          Privacy Policy
        </Button>
      </View>
    );
  }

  return (
    <View className="gap-xs">
      <Button variant="link" onPress={(): Promise<void> => openLegalPage(process.env.EXPO_PUBLIC_TERMS_URL)}>
        Terms of Service
      </Button>
      <Button variant="link" onPress={(): Promise<void> => openLegalPage(process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL)}>
        Privacy Policy
      </Button>
      <Button variant="link" accessibilityHint="Opens your email app" onPress={openSupportEmail}>
        {`Contact us: ${SUPPORT_EMAIL}`}
      </Button>
      {includeDeletion && (
        <Button
          variant="outline"
          accessibilityHint="Opens the website to request deletion of your account and associated data"
          onPress={(): Promise<void> => openLegalPage(process.env.EXPO_PUBLIC_ACCOUNT_DELETION_URL)}
        >
          Delete account
        </Button>
      )}
    </View>
  );
}
