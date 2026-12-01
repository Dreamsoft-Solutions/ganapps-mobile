import { showToast } from '@/store/toast.store';
import { Sheet } from '@/components/common/Sheet';
import * as Sharing from 'expo-sharing';
import { QrCode, Share2, X } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { ShareQrCode, type ShareQrCodeHandle } from '@/components/common/ShareQrCode';
import { Text } from '@/components/common/Text';
import { Colors } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import type { GanapDetail } from '@/types/ganap.types';
import type { GanapScheduleModel } from '@/utils/ganap-detail';

/** Data and actions for the Ganap QR and native share surface. */
export interface GanapShareModalProps {
  /** Whether the share surface is visible. */
  visible: boolean;
  /** Canonical public HTTPS URL encoded into the Ganap QR. */
  url: string;
  /** Event information shown on the share card. */
  ganap: GanapDetail;
  /** Formatted schedule shown on the share card. */
  schedule: GanapScheduleModel;
  /** Closes the share surface. */
  onClose: () => void;
  /** Opens the platform's native share sheet. */
  onNativeShare: () => void | Promise<void>;
}

/**
 * Shows a savable QR card and the native share action for a Ganap.
 *
 * @param props - Ganap link, card details, visibility, and dismissal and share handlers.
 * @returns A full-screen share modal.
 */
export function GanapShareModal({
  visible,
  url,
  ganap,
  schedule,
  onClose,
  onNativeShare,
}: GanapShareModalProps): ReactElement {
  const theme = useResolvedTheme();
  const shareQrCodeRef = useRef<ShareQrCodeHandle | null>(null);
  const [isSharingImage, setIsSharingImage] = useState<boolean>(false);
  const details: string[] = [`${schedule.dateLabel} · ${schedule.timeLabel}`, ganap.address?.trim() ?? ''].filter(
    (detail: string): boolean => detail.length > 0,
  );

  const handleShareImage = async (): Promise<void> => {
    setIsSharingImage(true);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        showToast('error', 'Sharing unavailable', 'QR image sharing is not available on this device.');
        return;
      }

      const shareQrCode = shareQrCodeRef.current;
      if (!shareQrCode) throw new Error('The QR image is not ready to share.');

      const uri: string = await shareQrCode.captureImage();
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        UTI: 'public.png',
        dialogTitle: 'Share QR image',
      });
    } catch {
      showToast('error', 'Unable to share QR image', 'Please try again.');
    } finally {
      setIsSharingImage(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} size="resizable" scroll accessibilityLabel="Share this event">
      <View>
        <View className="flex-row items-center justify-between px-md pb-xs">
          <Text className="font-allo-bold text-headline-md" accessibilityRole="header">
            Share this event
          </Text>
          <IconButton accessibilityLabel="Close sharing" accessibilityHint="Returns to event details" onPress={onClose}>
            <X size={20} color={Colors[theme].foreground} />
          </IconButton>
        </View>
        <View className="gap-md p-md">
          <ShareQrCode ref={shareQrCodeRef} value={url} title={ganap.title} details={details} />
          <Button
            leftIcon={<QrCode />}
            loading={isSharingImage}
            disabled={isSharingImage}
            onPress={handleShareImage}
            accessibilityHint="Shares the QR code image using another app"
          >
            Share QR image
          </Button>
          <Button
            leftIcon={<Share2 />}
            onPress={onNativeShare}
            accessibilityHint="Shares event details and its public link using another app"
          >
            Share event link
          </Button>
        </View>
      </View>
    </Sheet>
  );
}
