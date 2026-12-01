import * as Haptics from 'expo-haptics';
import { Star } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/common/Button';
import { Text } from '@/components/common/Text';
import { HeaderStepLabel } from '@/components/forms/DynamicForm';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { Colors, Spacing } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';

/** Props for the post-event star rating step. */
export interface RatingStepProps {
  ganapTitle: string;
  /** Position in a multi-step flow, e.g. "Step 2 of 2". Omitted for a single step. */
  stepLabel?: string;
  isSubmitting: boolean;
  submissionError: Error | null;
  onSubmit: (score: number) => void | Promise<void>;
  onSkip?: () => void;
  /** Leaves the flow without rating. The route owns where that lands. */
  onBack: () => void;
}

const SCORES: readonly number[] = [1, 2, 3, 4, 5];

/**
 * Collects the student's 1–5 star rating for an attended Ganap, in Ganapps Glass: the header carries Back and the
 * step progress, and the stars are a radio group of 48dp targets on solid ground, filled in `primary-text`, with a
 * selection haptic as the value changes and a success haptic on submit.
 *
 * Owns only the in-progress selection; submission, navigation, and error
 * recovery belong to the route.
 *
 * @param props - Event title, submission state, and the route's callbacks
 * @returns The rating step body
 */
export function RatingStep({
  ganapTitle,
  stepLabel,
  isSubmitting,
  submissionError,
  onSubmit,
  onSkip,
  onBack,
}: RatingStepProps): ReactElement {
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  const [score, setScore] = useState<number | null>(null);
  const filled: string = Colors[theme]['primary-text'];

  const choose = (value: number): void => {
    if (value !== score) void Haptics.selectionAsync();
    setScore(value);
  };

  return (
    <View className="flex-1 bg-background">
      <ScreenHeader
        onBack={(): void => {
          if (!isSubmitting) onBack();
        }}
        backHint="Leaves without rating this event"
        right={<HeaderStepLabel label={stepLabel} />}
      />

      <View className="flex-1 justify-center p-xl" style={{ paddingBottom: insets.bottom + Spacing.xl }}>
        <Text className="mb-xs text-center font-allo-bold text-headline-md" accessibilityRole="header">
          How was it?
        </Text>
        <Text className="mb-lg text-center text-body-md text-muted-foreground" numberOfLines={2}>
          {ganapTitle}
        </Text>

        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={`Rate ${ganapTitle}`}
          className="mb-lg flex-row justify-center gap-xs"
        >
          {SCORES.map((value: number): ReactElement => {
            const lit: boolean = score !== null && value <= score;
            return (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityLabel={`${value} ${value === 1 ? 'star' : 'stars'}`}
                accessibilityState={{ checked: score === value, disabled: isSubmitting }}
                disabled={isSubmitting}
                onPress={(): void => choose(value)}
                className="min-h-touch min-w-touch items-center justify-center active:opacity-70"
              >
                <Star
                  size={36}
                  color={lit ? filled : Colors[theme]['muted-foreground']}
                  fill={lit ? filled : 'transparent'}
                />
              </Pressable>
            );
          })}
        </View>

        {submissionError && (
          <Text accessibilityRole="alert" className="mb-sm text-center text-body-md text-destructive">
            {submissionError.message}
          </Text>
        )}

        <View className="gap-sm">
          <Button
            size="lg"
            loading={isSubmitting}
            disabled={score === null || isSubmitting}
            onPress={(): void => {
              if (score === null) return;
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              void onSubmit(score);
            }}
          >
            Submit rating
          </Button>
          {onSkip !== undefined ? (
            <Button variant="ghost" size="md" disabled={isSubmitting} onPress={onSkip}>
              Skip
            </Button>
          ) : null}
        </View>
      </View>
    </View>
  );
}
