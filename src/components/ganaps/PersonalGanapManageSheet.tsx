import { Ban, Megaphone, Pencil, X } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { ListGroup, ListRow } from '@/components/common/ListGroup';
import { Sheet, SheetTextInput } from '@/components/common/Sheet';
import { Text } from '@/components/common/Text';
import { Colors } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { showToast } from '@/store/toast.store';
import type { CreateAnnouncementInput } from '@/types/ganap.types';

/** The most characters an announcement title may have. */
const MAX_TITLE_LENGTH = 120;
/** The most characters an announcement message may have. */
const MAX_CONTENT_LENGTH = 2_000;

interface PersonalGanapManageSheetProps {
  visible: boolean;
  ganapTitle: string;
  onClose: () => void;
  onEdit: () => void;
  /** Asks to confirm, then cancels the Ganap; resolves when done or declined. */
  onCancelEvent: () => Promise<void>;
  onAnnounce: (input: CreateAnnouncementInput) => Promise<unknown>;
}

/**
 * The host's tools for their personal Ganap: edit it, post an announcement to everyone going, or cancel it.
 *
 * @param props - The Ganap's title and the host actions.
 * @returns A sheet with the host actions, or the announcement composer once chosen.
 * @example
 * <PersonalGanapManageSheet visible ganapTitle="Ana's birthday" onClose={close} onEdit={edit}
 *   onCancelEvent={cancel} onAnnounce={(input) => announce({ ganapId, input })} />
 */
export function PersonalGanapManageSheet({
  visible,
  ganapTitle,
  onClose,
  onEdit,
  onCancelEvent,
  onAnnounce,
}: PersonalGanapManageSheetProps): ReactElement | null {
  const theme = useResolvedTheme();
  const [composing, setComposing] = useState<boolean>(false);
  const [title, setTitle] = useState<string>('');
  const [content, setContent] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  if (!visible) return null;

  const close = (): void => {
    if (isSubmitting) return;
    setComposing(false);
    setError(null);
    onClose();
  };

  const send = async (): Promise<void> => {
    const message: string = content.trim();
    if (!message || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const heading: string = title.trim();
      await onAnnounce(heading ? { title: heading, content: message } : { content: message });
      showToast('success', 'Announcement sent to everyone going.');
      setTitle('');
      setContent('');
      setComposing(false);
      onClose();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Unable to send the announcement.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const muted: string = Colors[theme]['muted-foreground'];
  const field = 'rounded-lg border border-input bg-background px-md py-sm text-body-md text-foreground';

  return (
    <Sheet
      visible={visible}
      onClose={close}
      locked={isSubmitting}
      scroll
      accessibilityLabel={composing ? 'Post an announcement' : 'Manage event'}
    >
      <View className="px-md">
        <View className="mb-xs flex-row items-center justify-between">
          <Text className="flex-1 font-allo-bold text-headline-sm" accessibilityRole="header">
            {composing ? 'Post an announcement' : 'Manage event'}
          </Text>
          <IconButton accessibilityLabel="Close" onPress={close} disabled={isSubmitting}>
            <X size={20} color={Colors[theme].foreground} />
          </IconButton>
        </View>
        <Text className="mb-md text-body-md text-muted-foreground" numberOfLines={2}>
          {ganapTitle}
        </Text>

        {composing ? (
          <>
            <Text nativeID="announcement-title-label" className="mb-xs font-allo-semibold text-label-md">
              Title (optional)
            </Text>
            <SheetTextInput
              accessibilityLabel="Title (optional)"
              aria-labelledby="announcement-title-label"
              editable={!isSubmitting}
              maxLength={MAX_TITLE_LENGTH}
              value={title}
              onChangeText={setTitle}
              placeholder="Parking"
              placeholderTextColor={muted}
              className={`mb-md min-h-touch ${field}`}
            />
            <Text nativeID="announcement-content-label" className="mb-xs font-allo-semibold text-label-md">
              Message
            </Text>
            <SheetTextInput
              accessibilityLabel="Message"
              aria-labelledby="announcement-content-label"
              multiline
              editable={!isSubmitting}
              maxLength={MAX_CONTENT_LENGTH}
              value={content}
              onChangeText={setContent}
              placeholder="Use the back gate; the front is closed."
              placeholderTextColor={muted}
              textAlignVertical="top"
              className={`min-h-24 ${field}`}
            />
            <Text className="mb-md mt-xs text-body-md text-muted-foreground">
              Everyone going sees it in the Event Hub.
            </Text>
            {error ? (
              <View className="mb-md rounded-lg border border-destructive bg-background p-sm">
                <Text accessibilityLiveRegion="polite" className="text-body-md text-destructive">
                  {error}
                </Text>
              </View>
            ) : null}
            <Button disabled={!content.trim() || isSubmitting} loading={isSubmitting} onPress={send}>
              Send announcement
            </Button>
            <View className="mt-sm">
              <Button variant="outline" disabled={isSubmitting} onPress={(): void => setComposing(false)}>
                Back
              </Button>
            </View>
          </>
        ) : (
          <ListGroup>
            <ListRow
              title="Edit details"
              detail="Title, time and place"
              icon={Pencil}
              chevron
              onPress={(): void => {
                onClose();
                onEdit();
              }}
            />
            <ListRow
              title="Post an announcement"
              detail="Tell everyone going"
              icon={Megaphone}
              chevron
              onPress={(): void => setComposing(true)}
            />
            <ListRow
              title="Cancel event"
              detail="Everyone going is told"
              icon={Ban}
              destructive
              onPress={(): void => {
                onClose();
                void onCancelEvent();
              }}
            />
          </ListGroup>
        )}
      </View>
    </Sheet>
  );
}
