import Mapbox, { Camera, MapView, type MapState } from '@rnmapbox/maps';
import { ArrowLeft, LocateFixed, MapPin } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/common/Button';
import { Glass } from '@/components/common/Glass';
import { IconButton } from '@/components/common/IconButton';
import { Text } from '@/components/common/Text';
import { Colors } from '@/constants/theme';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { getCurrentCoords, requestPermission } from '@/services/location.service';
import { showToast } from '@/store/toast.store';

const MAPBOX_TOKEN: string = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN ?? '';

/** A place as the server stores it. */
export interface PickedPlace {
  locationLat: number;
  locationLong: number;
}

interface PlacePickerProps {
  value: PickedPlace;
  onChange: (place: PickedPlace) => void;
}

/** Five decimal places is about a metre: enough for a gate, no more than the map can show. */
function round5(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

/** The pin drawn over the middle of a map; the map moves under it. */
function CenterPin(): ReactElement {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} className="items-center justify-center">
      <View className="h-10 w-10 items-center justify-center rounded-full border-2 border-glass-ice bg-primary shadow">
        <MapPin size={20} className="text-primary-foreground" />
      </View>
    </View>
  );
}

/**
 * A still map of the picked place in the form. Tapping it opens a full-screen map with a fixed pin in the middle:
 * the person drags the map until the pin sits on the place, or jumps to where they are, then taps Done. The
 * full-screen map has no scrolling page around it, so every drag moves the map.
 *
 * @param props - The current place and a change handler.
 * @returns The preview and, while open, the full-screen picker; a short note when maps are unavailable.
 * @example
 * <PlacePicker value={{ locationLat: 10.72, locationLong: 122.56 }} onChange={setPlace} />
 */
export function PlacePicker({ value, onChange }: PlacePickerProps): ReactElement {
  const theme = useResolvedTheme();
  const insets = useSafeAreaInsets();
  const camera = useRef<Camera>(null);
  const [ready, setReady] = useState<boolean>(false);
  const [failed, setFailed] = useState<boolean>(false);
  const [open, setOpen] = useState<boolean>(false);
  const [draft, setDraft] = useState<PickedPlace>(value);
  const [locating, setLocating] = useState<boolean>(false);
  const styleURL: string = theme === 'dark' ? Mapbox.StyleURL.Dark : Mapbox.StyleURL.Street;
  const center: [number, number] = [value.locationLong, value.locationLat];

  useEffect((): void => {
    if (!MAPBOX_TOKEN) return;
    void Mapbox.setAccessToken(MAPBOX_TOKEN)
      .then((): void => setReady(true))
      .catch((): void => setFailed(true));
  }, []);

  const locate = async (): Promise<void> => {
    setLocating(true);
    try {
      const permission = await requestPermission();
      if (!permission.granted) {
        showToast('error', 'Allow location to use where you are, or move the map yourself.');
        return;
      }
      const here = await getCurrentCoords();
      camera.current?.setCamera({
        centerCoordinate: [here.longitude, here.latitude],
        zoomLevel: 16,
        animationDuration: 400,
      });
    } catch {
      showToast('error', 'Unable to find where you are. Move the map yourself.');
    } finally {
      setLocating(false);
    }
  };

  if (!MAPBOX_TOKEN || failed) {
    return (
      <Text className="mb-4 ml-md text-body-md text-muted-foreground">
        The map is unavailable, so the address is what people will go by.
      </Text>
    );
  }

  return (
    <View className="mb-4">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Set the pin on the map"
        accessibilityHint="Opens a full-screen map to place the pin"
        onPress={(): void => {
          setDraft(value);
          setOpen(true);
        }}
        className="h-40 overflow-hidden rounded-xl bg-muted active:opacity-80"
      >
        {ready ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <MapView
              key={`${value.locationLat},${value.locationLong}`}
              style={{ flex: 1 }}
              styleURL={styleURL}
              scrollEnabled={false}
              zoomEnabled={false}
              pitchEnabled={false}
              rotateEnabled={false}
              compassEnabled={false}
              scaleBarEnabled={false}
              onMapLoadingError={(): void => setFailed(true)}
            >
              <Camera centerCoordinate={center} zoomLevel={15} animationMode="none" />
            </MapView>
          </View>
        ) : null}
        <CenterPin />
      </Pressable>
      <Text className="ml-md mt-1 text-label-sm text-muted-foreground">Tap the map to move the pin.</Text>

      <Modal visible={open} animationType="slide" statusBarTranslucent onRequestClose={(): void => setOpen(false)}>
        <View className="flex-1 bg-background">
          {ready ? (
            <MapView
              style={{ flex: 1 }}
              styleURL={styleURL}
              pitchEnabled={false}
              rotateEnabled={false}
              compassEnabled={false}
              scaleBarEnabled={false}
              logoPosition={{ top: insets.top + 72, left: 16 }}
              attributionPosition={{ top: insets.top + 72, right: 16 }}
              onMapIdle={(state: MapState): void => {
                const [longitude, latitude] = state.properties.center;
                setDraft({ locationLat: round5(latitude), locationLong: round5(longitude) });
              }}
            >
              <Camera ref={camera} centerCoordinate={center} zoomLevel={16} animationMode="none" />
            </MapView>
          ) : null}
          <CenterPin />
          <View
            style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16 }}
            className="flex-row items-center gap-sm"
          >
            <IconButton variant="glass" accessibilityLabel="Close the map" onPress={(): void => setOpen(false)}>
              <ArrowLeft size={20} color={Colors[theme].foreground} />
            </IconButton>
            <Glass variant="strong" className="min-h-touch flex-1 justify-center px-md">
              <Text className="font-allo-semibold text-body-md" numberOfLines={1}>
                Move the map to the place
              </Text>
            </Glass>
          </View>
          <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 16 }}>
            <View className="mb-sm items-end">
              <IconButton
                variant="glass"
                accessibilityLabel="Use my location"
                disabled={locating}
                onPress={(): void => {
                  void locate();
                }}
              >
                <LocateFixed size={18} color={Colors[theme].foreground} />
              </IconButton>
            </View>
            <Button
              size="lg"
              onPress={(): void => {
                onChange(draft);
                setOpen(false);
              }}
            >
              Done
            </Button>
          </View>
        </View>
      </Modal>
    </View>
  );
}
