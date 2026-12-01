import { confirmAction } from '@/store/confirm.store';
import { Sheet } from '@/components/common/Sheet';
import { Share2, X } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { Share, View } from 'react-native';
import { Button } from '@/components/common/Button';
import { Card } from '@/components/common/Card';
import { Empty } from '@/components/common/Empty';
import { ErrorView } from '@/components/common/Error';
import { IconButton } from '@/components/common/IconButton';
import { Loading } from '@/components/common/Loading';
import { ShareQrCode } from '@/components/common/ShareQrCode';
import { Text } from '@/components/common/Text';

import { useRegenerateFriendCodeMutation } from '@/hooks/mutations/useFriendsMutation';
import { useFriendsCodeQuery } from '@/hooks/queries/useFriendsQuery';
import { showToast } from '@/store/toast.store';
import { formatFriendCode, getFriendErrorMessage } from '@/utils/friends';
import { getQueryFailure } from '@/utils/query-failure';
import { buildFriendShareUrl } from '@/utils/share-links';

function tryBuildFriendShareUrl(code: string | null): string | null {
  if (!code) return null;
  try {
    return buildFriendShareUrl(code);
  } catch {
    return null;
  }
}

/** Shares the Friend Code, with its link when the public web URL is configured. */
async function shareFriendCode(code: string): Promise<void> {
  const codeMessage: string = `My Ganapps Friend Code is ${formatFriendCode(code)}.`;
  const shareUrl: string | null = tryBuildFriendShareUrl(code);
  await Share.share({ message: shareUrl ? `${codeMessage}\n${shareUrl}` : codeMessage });
}

/**
 * The User's own Friend Code as a full-screen sheet: the QR card, Share and Regenerate. It loads the code only
 * while open. Opened from the Chats header menu and the Profile tab.
 *
 * @param props - Whether the sheet is open, and the close handler.
 * @returns The My code sheet.
 * @example
 * <MyCodeSheet visible={isCodeOpen} onClose={(): void => setIsCodeOpen(false)} />
 */
export function MyCodeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }): ReactElement {
  const query = useFriendsCodeQuery(visible);
  const regenerate = useRegenerateFriendCodeMutation();
  const code: string | null = query.data?.code ?? null;
  const shareUrl: string | null = tryBuildFriendShareUrl(code);
  const failure: Error | null = getQueryFailure(query);

  const handleRegenerate = async (): Promise<void> => {
    const confirmed: boolean = await confirmAction({
      title: 'Regenerate your Friend Code?',
      message: 'Your current code and link stop working right away.',
      confirmLabel: 'Regenerate',
    });
    if (!confirmed) return;
    try {
      await regenerate.mutateAsync();
      showToast('success', 'New Friend Code ready.');
    } catch (error: unknown) {
      const normalized: Error = error instanceof Error ? error : new Error('Unable to regenerate code.');
      showToast('error', getFriendErrorMessage(normalized, 'Unable to regenerate your Friend Code.'));
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} size="resizable" scroll accessibilityLabel="My code">
      <View className="px-md">
        <View className="mb-md flex-row items-center justify-between">
          <Text className="font-allo-bold text-headline-md" accessibilityRole="header">
            My code
          </Text>
          <IconButton accessibilityLabel="Close My code" onPress={onClose}>
            <X size={20} />
          </IconButton>
        </View>
        <View className="gap-md">
          {query.isLoading ? (
            <Loading message="Loading your Friend Code" />
          ) : failure ? (
            <ErrorView
              error={new Error(getFriendErrorMessage(failure, 'Unable to load your Friend Code.'))}
              onRetry={(): void => void query.refetch()}
            />
          ) : code ? (
            <View className="gap-md">
              {shareUrl ? (
                <ShareQrCode
                  value={shareUrl}
                  title="Scan to add me as a friend"
                  details={[formatFriendCode(code), shareUrl]}
                />
              ) : (
                <>
                  <Card>
                    <Text className="text-center text-label-md uppercase tracking-widest text-muted-foreground">
                      Your Friend Code
                    </Text>
                    <Text
                      className="mt-md text-center font-allo-bold text-headline-lg"
                      accessibilityLabel={`Friend Code ${formatFriendCode(code)}`}
                    >
                      {formatFriendCode(code)}
                    </Text>
                  </Card>
                  <Text accessibilityLiveRegion="polite" className="text-body-md text-muted-foreground">
                    Link sharing is unavailable right now. You can still share your Friend Code.
                  </Text>
                </>
              )}
              <View className="gap-sm">
                <Button variant="outline" onPress={(): void => void shareFriendCode(code)} leftIcon={<Share2 />}>
                  {shareUrl ? 'Share code and link' : 'Share code'}
                </Button>
                <Button
                  variant="secondary"
                  loading={regenerate.isPending}
                  disabled={regenerate.isPending}
                  onPress={(): void => void handleRegenerate()}
                >
                  Regenerate code
                </Button>
              </View>
            </View>
          ) : (
            <Empty message="Your Friend Code is unavailable." />
          )}
        </View>
      </View>
    </Sheet>
  );
}
