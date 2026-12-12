import Mapbox, { Camera, MapView, type MapState } from '@rnmapbox/maps';
import { LocateFixed, MapPin } from 'lucide-react-native';
import type { ReactElement } from 'react';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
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

/**
 * A map with a fixed pin in the middle: the person drags the map until the pin sits on the place. A button
 * jumps to their current location after asking for it.
 *
 * @param props - The current place and a change handler.
 * @returns The map, or a short note when maps are unavailable.
 * @example
 * <PlacePicker value={{ locationLat: 10.72, locationLong: 122.56 }} onChange={setPlace} />
 */
export function PlacePicker({ value, onChange }: PlacePickerProps): ReactElement {
  const theme = useResolvedTheme();
  const camera = useRef<Camera>(null);
  const [ready, setReady] = useState<boolean>(false);
  const [failed, setFailed] = useState<boolean>(false);
  const [locating, setLocating] = useState<boolean>(false);
  const [initial] = useState<[number, number]>([value.locationLong, value.locationLat]);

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
      <View className="h-56 overflow-hidden rounded-xl bg-muted">
        {ready ? (
          <MapView
            style={{ flex: 1 }}
            styleURL={theme === 'dark' ? Mapbox.StyleURL.Dark : Mapbox.StyleURL.Street}
            pitchEnabled={false}
            rotateEnabled={false}
            compassEnabled={false}
            scaleBarEnabled={false}
            onMapLoadingError={(): void => setFailed(true)}
            onMapIdle={(state: MapState): void => {
              const [longitude, latitude] = state.properties.center;
              onChange({ locationLat: round5(latitude), locationLong: round5(longitude) });
            }}
          >
            <Camera ref={camera} centerCoordinate={initial} zoomLevel={15} animationMode="none" />
          </MapView>
        ) : null}
        <View pointerEvents="none" style={StyleSheet.absoluteFill} className="items-center justify-center">
          <View className="mb-10 h-10 w-10 items-center justify-center rounded-full border-2 border-glass-ice bg-primary shadow">
            <MapPin size={20} className="text-primary-foreground" />
          </View>
        </View>
        <View style={{ position: 'absolute', right: 12, bottom: 12 }}>
          <IconButton
            size="sm"
            variant="glass"
            accessibilityLabel="Use my location"
            disabled={locating}
            onPress={(): void => {
              void locate();
            }}
          >
            <LocateFixed size={16} color={Colors[theme].foreground} />
          </IconButton>
        </View>
      </View>
      <Text className="ml-md mt-1 text-label-sm text-muted-foreground">Move the map so the pin sits on the place.</Text>
    </View>
  );
}
