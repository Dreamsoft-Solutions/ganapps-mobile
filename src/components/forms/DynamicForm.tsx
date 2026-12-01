import { zodResolver } from '@hookform/resolvers/zod';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { KeyboardAvoidingView, type LayoutChangeEvent, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChatKeyboardVisible } from '@/components/chat/useChatKeyboardVisible';
import { Button } from '@/components/common/Button';
import { Text } from '@/components/common/Text';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { Spacing } from '@/constants/theme';
import { useScrollEdge } from '@/hooks/useScrollEdge';
import type { FormBlock, RegistrationFormData, SubmitFormAnswersInput } from '@/types/ganap.types';
import { buildRegistrationFormDefaults, buildSubmitFormAnswersInput } from '@/utils/registration-form';
import { createRegistrationFormSchema } from '@/utils/validation';
import { DynamicFormQuestion } from './DynamicFormQuestion';

/** Props for the dynamic organizer-form composition, used by both form scopes. */
export interface DynamicFormProps {
  /** Screen heading, e.g. "Complete registration". */
  title: string;
  /** Sentence above the questions explaining why they are being asked. */
  description: string;
  /** Submit button label, e.g. "Submit registration". */
  submitLabel: string;
  ganapTitle: string;
  /** Position in a multi-step flow, e.g. "Step 1 of 2". Omitted for a single step. */
  stepLabel?: string;
  blocks: FormBlock[];
  isSubmitting: boolean;
  submissionError: Error | null;
  onBack: () => void;
  onDirtyChange: (isDirty: boolean) => void;
  onSubmit: (input: SubmitFormAnswersInput) => Promise<void>;
}

/** Room reserved under the questions for the submit dock before it has measured itself, in dp. */
const INITIAL_DOCK_HEIGHT: number = 96;

/**
 * The step progress, such as "Step 1 of 2", on the right of a task header.
 *
 * @param props - The label, or nothing for a single step.
 * @returns The label, or null.
 */
export function HeaderStepLabel({ label }: { label?: string }): ReactElement | null {
  return label ? <Text className="text-label-md text-muted-foreground">{label}</Text> : null;
}

/**
 * Renders an attendee-facing dynamic organizer form in Ganapps Glass: the header with the step progress (its Bar
 * appears once the questions scroll under it), the questions on the carved field look, and the submit capsule
 * pinned to the bottom, riding above the keyboard, with a submission error kept above it.
 *
 * @param props - Screen copy, Ganap context, server blocks, submission state, and route callbacks
 * @returns A keyboard-safe, accessible form
 */
export function DynamicForm({
  title,
  description,
  submitLabel,
  ganapTitle,
  stepLabel,
  blocks,
  isSubmitting,
  submissionError,
  onBack,
  onDirtyChange,
  onSubmit,
}: DynamicFormProps): ReactElement {
  const insets = useSafeAreaInsets();
  const keyboardVisible: boolean = useChatKeyboardVisible();
  const { scrolled, onScroll } = useScrollEdge();
  const [dockHeight, setDockHeight] = useState<number>(INITIAL_DOCK_HEIGHT);
  const orderedBlocks: FormBlock[] = useMemo(
    (): FormBlock[] => [...blocks].sort((left: FormBlock, right: FormBlock): number => left.order - right.order),
    [blocks],
  );
  const schema = useMemo(
    (): ReturnType<typeof createRegistrationFormSchema> => createRegistrationFormSchema(orderedBlocks),
    [orderedBlocks],
  );
  const methods = useForm<RegistrationFormData>({
    resolver: zodResolver(schema),
    defaultValues: buildRegistrationFormDefaults(orderedBlocks),
    mode: 'onBlur',
  });
  const isDirty: boolean = methods.formState.isDirty;

  useEffect((): void => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const handleSubmit = useCallback(
    async (data: RegistrationFormData): Promise<void> => {
      const input: SubmitFormAnswersInput = buildSubmitFormAnswersInput(orderedBlocks, data);
      await onSubmit(input);
    },
    [onSubmit, orderedBlocks],
  );

  return (
    <FormProvider {...methods}>
      <KeyboardAvoidingView
        behavior="padding"
        className="flex-1 bg-background"
        keyboardVerticalOffset={Platform.OS === 'ios' ? Spacing.lg : 0}
      >
        <View className="flex-1">
          <ScreenHeader
            title={title}
            subtitle={ganapTitle}
            onBack={onBack}
            backHint="Returns to event details"
            scrolled={scrolled}
            right={<HeaderStepLabel label={stepLabel} />}
          />

          <ScrollView
            className="flex-1"
            contentContainerStyle={{
              paddingBottom: dockHeight + Spacing.lg,
              paddingHorizontal: Spacing.md,
              paddingTop: Spacing.sm,
            }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={16}
          >
            <Text className="mb-lg text-body-lg text-muted-foreground">{description}</Text>
            <View className="gap-xl">
              {orderedBlocks.map(
                (block: FormBlock): ReactElement => (
                  <DynamicFormQuestion key={block.id} block={block} />
                ),
              )}
            </View>
          </ScrollView>

          <View
            pointerEvents="box-none"
            className="absolute inset-x-0 bottom-0 px-md"
            style={{ paddingBottom: keyboardVisible ? Spacing.sm : insets.bottom + Spacing['island-inset'] }}
            onLayout={(event: LayoutChangeEvent): void => setDockHeight(event.nativeEvent.layout.height)}
          >
            {submissionError && (
              <View className="mb-sm rounded-lg bg-card px-md py-sm">
                <Text accessibilityRole="alert" className="text-body-md text-destructive">
                  {submissionError.message}
                </Text>
              </View>
            )}
            <Button
              loading={isSubmitting}
              disabled={isSubmitting}
              onPress={methods.handleSubmit(handleSubmit)}
              size="lg"
            >
              {submitLabel}
            </Button>
          </View>
        </View>
      </KeyboardAvoidingView>
    </FormProvider>
  );
}
