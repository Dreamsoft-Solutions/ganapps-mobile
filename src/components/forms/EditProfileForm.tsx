import { zodResolver } from '@hookform/resolvers/zod';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { Camera, Save } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import {
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChatKeyboardVisible } from '@/components/chat/useChatKeyboardVisible';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/common/Button';
import { Chip } from '@/components/common/Chip';
import { IconButton } from '@/components/common/IconButton';
import { Input } from '@/components/common/Input';
import { Text } from '@/components/common/Text';
import { ProfileCoverBanner } from '@/components/profile/ProfileCover';
import { getInterestOptions } from '@/constants/interests';
import { Routes } from '@/constants/routes';
import { Spacing } from '@/constants/theme';
import { useUpdateProfileMutation } from '@/hooks/mutations/useAuthMutation';
import { showToast } from '@/store/toast.store';
import type { User } from '@/types/user.types';
import { prepareProfileUploadPhoto, profilePhotoFile } from '@/utils/photo-upload';
import { PROFILE_FIELD_LIMITS, type ProfileFormData, profileSchema } from '@/utils/validation';

/** Room reserved under the form for the Save dock before it has measured itself, in dp. */
const INITIAL_DOCK_HEIGHT: number = 96;

/** Props for {@link EditProfileForm}. */
interface EditProfileFormProps {
  user: User;
  /** The scroll view's scroll events, so the screen's `CoverHeader` can collapse over the cover. */
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
}

/**
 * Edit profile in Ganapps Glass: a preview of the Profile cover (the shared banner and the avatar with a
 * change-photo glass button), the name, bio (with its live character count) and interest fields, and Save as
 * the primary capsule pinned to the bottom, riding above the keyboard while it is open. Fills its screen and
 * scrolls under the screen's `CoverHeader`.
 *
 * @param props - Current User values used to initialize the form, and the scroll handler for the header.
 * @returns The scrolling profile form with its pinned Save.
 * @example
 * <EditProfileForm user={user} onScroll={(event): void => setCollapsed(isProfileCoverCollapsed(event))} />
 */
export function EditProfileForm({ user, onScroll }: EditProfileFormProps): ReactElement {
  const insets = useSafeAreaInsets();
  const keyboardVisible: boolean = useChatKeyboardVisible();
  const [dockHeight, setDockHeight] = useState<number>(INITIAL_DOCK_HEIGHT);
  const scrollRef = useRef<ScrollView>(null);
  const router = useRouter();
  const updateProfileMutation = useUpdateProfileMutation();
  const [localAvatar, setLocalAvatar] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [isPreparingAvatar, setIsPreparingAvatar] = useState<boolean>(false);
  const methods = useForm<ProfileFormData>({
    resolver: zodResolver(profileSchema),
    defaultValues: getProfileDefaults(user),
  });
  const selectedInterests: string[] = methods.watch('interests');
  const interestOptions = getInterestOptions(selectedInterests);

  useEffect((): void => {
    methods.reset(getProfileDefaults(user));
    setLocalAvatar(null);
  }, [methods, user]);

  const pickAvatar = useCallback(async (): Promise<void> => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]) {
        setIsPreparingAvatar(true);
        setLocalAvatar(await prepareProfileUploadPhoto(result.assets[0]));
      }
    } catch {
      showToast('error', 'Could not use this photo. Choose another photo or try again.');
    } finally {
      setIsPreparingAvatar(false);
    }
  }, []);

  const toggleInterest = useCallback(
    (interestId: string): void => {
      const current = new Set(selectedInterests);
      if (current.has(interestId)) {
        current.delete(interestId);
      } else {
        current.add(interestId);
      }
      methods.setValue('interests', Array.from(current), { shouldValidate: true });
    },
    [methods, selectedInterests],
  );

  const onSubmit = useCallback(
    async (data: ProfileFormData): Promise<void> => {
      if (isPreparingAvatar) return;
      const profileData = {
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        bio: data.bio.trim(),
        interests: data.interests,
      };

      if (!localAvatar) {
        await updateProfileMutation.mutateAsync(profileData);
      } else {
        const formData = new FormData();
        formData.append('firstName', profileData.firstName);
        formData.append('lastName', profileData.lastName);
        formData.append('bio', profileData.bio);
        formData.append('interests', JSON.stringify(profileData.interests));

        formData.append('file', profilePhotoFile(localAvatar) as unknown as Blob);

        await updateProfileMutation.mutateAsync(formData);
      }

      showToast('success', 'Profile saved');
      router.replace(Routes.app.profile);
    },
    [isPreparingAvatar, localAvatar, router, updateProfileMutation],
  );

  const saveError: Error | null = updateProfileMutation.error;
  useEffect((): void => {
    if (saveError) requestAnimationFrame((): void => scrollRef.current?.scrollToEnd({ animated: true }));
  }, [saveError]);

  const displayName: string = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || user.username;

  return (
    <FormProvider {...methods}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? Spacing.lg : 0}
      >
        <View className="flex-1">
          <ScrollView
            ref={scrollRef}
            className="flex-1"
            contentContainerStyle={{ paddingBottom: dockHeight + Spacing.lg }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={16}
          >
            <ProfileCoverBanner />
            <View className="-mt-14 items-center px-md">
              <View>
                <Pressable
                  onPress={pickAvatar}
                  disabled={isPreparingAvatar}
                  accessibilityRole="button"
                  accessibilityLabel="Change photo"
                  className="rounded-full bg-background p-1"
                >
                  <Avatar src={localAvatar?.uri ?? user.displayPicture} name={displayName} size="lg" />
                </Pressable>
                <View className="absolute -bottom-1 -right-2">
                  <IconButton
                    variant="glass"
                    accessibilityLabel="Change photo"
                    accessibilityHint="Opens your photo library"
                    disabled={isPreparingAvatar}
                    onPress={pickAvatar}
                  >
                    <Camera size={20} />
                  </IconButton>
                </View>
              </View>
              <Text className="mt-sm text-body-md text-muted-foreground">Tap to change your photo</Text>
            </View>

            <View className="px-md pt-lg">
              <Input
                name="firstName"
                label="First name"
                placeholder="Maria"
                autoCapitalize="words"
                maxLength={PROFILE_FIELD_LIMITS.nameMaxLength}
                helperText={`Up to ${PROFILE_FIELD_LIMITS.nameMaxLength} characters.`}
              />
              <Input
                name="lastName"
                label="Last name"
                placeholder="Santos"
                autoCapitalize="words"
                maxLength={PROFILE_FIELD_LIMITS.nameMaxLength}
                helperText={`Up to ${PROFILE_FIELD_LIMITS.nameMaxLength} characters.`}
              />
              <Input
                name="bio"
                label="Bio"
                placeholder="Tell people a little about yourself"
                multiline
                numberOfLines={4}
                maxLength={PROFILE_FIELD_LIMITS.bioMaxLength}
                showCount
              />

              <Text className="mb-sm text-label-md text-foreground">Your interests</Text>
              <View className="flex-row flex-wrap gap-2">
                {interestOptions.map((item) => (
                  <Chip
                    key={item.id}
                    label={item.label}
                    selected={selectedInterests.includes(item.id)}
                    onPress={(): void => toggleInterest(item.id)}
                  />
                ))}
              </View>

              {saveError ? (
                <Text accessibilityLiveRegion="polite" className="mt-md text-body-md text-destructive">
                  {saveError.message}
                </Text>
              ) : null}
            </View>
          </ScrollView>

          <View
            pointerEvents="box-none"
            className="absolute inset-x-0 bottom-0 px-md"
            style={{ paddingBottom: keyboardVisible ? Spacing.sm : insets.bottom + Spacing['island-inset'] }}
            onLayout={(event: LayoutChangeEvent): void => setDockHeight(event.nativeEvent.layout.height)}
          >
            <Button
              onPress={methods.handleSubmit(onSubmit)}
              loading={isPreparingAvatar || updateProfileMutation.isPending}
              size="lg"
              leftIcon={<Save />}
            >
              Save changes
            </Button>
          </View>
        </View>
      </KeyboardAvoidingView>
    </FormProvider>
  );
}

/**
 * Creates form defaults from the current User response.
 *
 * @param user - Current User profile.
 * @returns Values accepted by the profile form schema.
 */
function getProfileDefaults(user: User): ProfileFormData {
  return {
    firstName: user.firstName ?? '',
    lastName: user.lastName ?? '',
    bio: user.bio ?? '',
    interests: user.interests ?? [],
  };
}
