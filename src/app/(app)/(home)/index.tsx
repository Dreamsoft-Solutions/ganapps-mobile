import Mapbox, {
  Camera,
  FillExtrusionLayer,
  type FillExtrusionLayerStyle,
  LocationPuck,
  type MapState,
  MapView,
  RasterDemSource,
  Terrain,
} from '@rnmapbox/maps';
import { useFocusEffect, useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import type { ComponentRef, ReactElement } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type LayoutChangeEvent, Platform, View } from 'react-native';
import { useAnimatedReaction, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { Button } from '@/components/common/Button';
import { ErrorView } from '@/components/common/Error';
import { Glass } from '@/components/common/Glass';
import { IconButton } from '@/components/common/IconButton';
import { GlassBackdropTarget, NoGlassBackdrop, useGlassBackdropControls } from '@/components/common/GlassBackdrop';
import { Loading } from '@/components/common/Loading';
import { Text } from '@/components/common/Text';
import { HomeFeed } from '@/components/home/HomeFeed';
import { ClusteredGanapMarkers } from '@/components/map/ClusteredGanapMarkers';
import { GanapFeedSheet } from '@/components/map/GanapFeedSheet';
import { LocateMeButton } from '@/components/map/LocateMeButton';
import { LocationPrimingSheet } from '@/components/map/LocationPrimingSheet';
import { MapControlsOverlay } from '@/components/map/MapControlsOverlay';
import { MapSearchBar } from '@/components/map/MapSearchBar';
import { MAX_MAP_PITCH, MapViewControls } from '@/components/map/MapViewControls';
import { ReducedAccuracyNotice } from '@/components/map/ReducedAccuracyNotice';
import { TagChips } from '@/components/map/TagChips';
import { discoveryAPI } from '@/api/endpoints/discovery';
import { Routes } from '@/constants/routes';
import { BorderRadius, Spacing } from '@/constants/theme';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useGanapDiscovery } from '@/hooks/useGanapDiscovery';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { useTabBarInsets } from '@/hooks/useTabBarInsets';
import type { Coords } from '@/services/location.service';
import type { GanapListItem } from '@/types/ganap.types';
import {
  FEED_SHEET_PEEK_HEIGHT,
  resolveClusterZoomTarget,
  selectFeedSheetCloseHandler,
  shouldShowFeedSheet,
} from '@/utils/feed-sheet';
import {
  CLUSTER_EXPANSION_MAX_ZOOM,
  type ClusterZoomTarget,
  createGanapClusterIndex,
  DEFAULT_MAP_VIEWPORT,
  type GanapClusterFeature,
  type GanapClusterIndex,
  getVisibleMapFeatures,
  type MapViewport,
  mapStateToViewport,
} from '@/utils/map-clustering';
import { MAP_OVERLAY_TOP, USER_ZOOM } from '@/utils/map-viewport';

const MAPBOX_TOKEN: string = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN ?? '';

const ILOILO_CITY_CENTER: [number, number] = [122.5621, 10.7202];
const CITY_ZOOM = 12;
const LOCATION_SELECTION_ZOOM: number = 16.5;
const LOCATION_SELECTION_PITCH: number = 40;
const OVERHEAD_PITCH: number = 0;
const MAP_FEATURE_PRESS_GUARD_MS: number = 150;
/** How long new pins take to finish their entrance before the glass captures them. */
const PIN_SETTLE_MS: number = 450;
/** Sheet travel, in dp, between glass re-measures while the sheet carries the map controls. */
const SHEET_REMEASURE_STEP: number = 8;
const FEATURE_PRESS_PROPAGATION_WINDOW_MS: number = 75;
const TERRAIN_SOURCE_ID = 'ganapps-map-terrain-dem';
const TERRAIN_SOURCE_URL = 'mapbox://mapbox.mapbox-terrain-dem-v1';
const BUILDING_SOURCE_ID: string = 'composite';
const BUILDING_SOURCE_LAYER_ID: string = 'building';
const BUILDING_EXTRUSION_LAYER_ID: string = 'ganapps-map-building-height';
const BUILDING_MIN_ZOOM: number = 16;
const BUILDING_MAX_ZOOM: number = 22;
const BUILDING_EXTRUSION_STYLE: FillExtrusionLayerStyle = {
  fillExtrusionColor: '#9ca3af',
  fillExtrusionHeight: ['to-number', ['get', 'height'], 0],
  fillExtrusionBase: ['to-number', ['get', 'min_height'], 0],
  fillExtrusionOpacity: 0.9,
  fillExtrusionVerticalGradient: true,
};

/**
 * Selects a built-in map style with compatible composite building sources.
 *
 * Changing the style on a live map drops rnmapbox's MarkerViews on iOS: they do not
 * come back after the new style loads. `HomeScreen` keys the markers on a style
 * revision, so they are re-created once each style has loaded.
 *
 * @param theme - Resolved application appearance.
 * @returns The style URL without changing camera state.
 */
function resolveMapStyleURL(theme: 'light' | 'dark'): string {
  return theme === 'dark' ? Mapbox.StyleURL.Dark : 'mapbox://styles/mapbox/streets-v12';
}

interface CameraPadding {
  readonly paddingTop: number;
  readonly paddingBottom: number;
  readonly paddingLeft: number;
  readonly paddingRight: number;
}

interface CameraViewSnapshot {
  readonly centerCoordinate: [number, number];
  readonly zoomLevel: number;
  readonly heading: number;
  readonly pitch: number;
  readonly padding: CameraPadding;
}

type SelectionClearReason = 'restore' | 'keep-current' | 'search-target';

interface SelectionClearCameraViewInput {
  readonly reason: SelectionClearReason;
  readonly hasUserGestureDuringSelection: boolean;
  readonly originalView: CameraViewSnapshot | null;
  readonly currentView: CameraViewSnapshot;
}

interface MutableValue<T> {
  current: T;
}

interface MapPressGuardInput {
  readonly isSelectionActive: MutableValue<boolean>;
  readonly lastFeaturePressAt: MutableValue<number | null>;
  readonly featurePressCount: MutableValue<number>;
  readonly mapPressTimeout: MutableValue<ReturnType<typeof setTimeout> | null>;
  readonly clearSelection: () => void;
}

const ZERO_CAMERA_PADDING: CameraPadding = {
  paddingTop: 0,
  paddingBottom: 0,
  paddingLeft: 0,
  paddingRight: 0,
};

function getCameraViewSnapshot(state: MapState, padding: CameraPadding): CameraViewSnapshot {
  return {
    centerCoordinate: [state.properties.center[0], state.properties.center[1]],
    zoomLevel: state.properties.zoom,
    heading: state.properties.heading,
    pitch: state.properties.pitch,
    padding,
  };
}

function getSelectionClearCameraView({
  reason,
  hasUserGestureDuringSelection,
  originalView,
  currentView,
}: SelectionClearCameraViewInput): CameraViewSnapshot {
  if (reason === 'restore' && !hasUserGestureDuringSelection && originalView !== null) return originalView;

  return {
    ...currentView,
    padding: originalView === null ? currentView.padding : originalView.padding,
  };
}

function handleMapPressWithGuard({
  isSelectionActive,
  lastFeaturePressAt,
  featurePressCount,
  mapPressTimeout,
  clearSelection,
}: MapPressGuardInput): void {
  if (!isSelectionActive.current) return;
  if (mapPressTimeout.current !== null) clearTimeout(mapPressTimeout.current);

  const mapPressStartedAt: number = Date.now();
  const featurePressCountAtStart: number = featurePressCount.current;
  const recentFeaturePressBeforeMapTap: boolean =
    lastFeaturePressAt.current !== null &&
    mapPressStartedAt - lastFeaturePressAt.current <= FEATURE_PRESS_PROPAGATION_WINDOW_MS;

  mapPressTimeout.current = setTimeout((): void => {
    mapPressTimeout.current = null;
    const featurePressedAfterMapTap: boolean = featurePressCount.current !== featurePressCountAtStart;
    if (!recentFeaturePressBeforeMapTap && !featurePressedAfterMapTap && isSelectionActive.current) {
      clearSelection();
    }
  }, MAP_FEATURE_PRESS_GUARD_MS);
}

function SelectionTerrain({ isActive }: { readonly isActive: boolean }): ReactElement | null {
  if (!isActive) return null;

  return (
    <>
      <RasterDemSource id={TERRAIN_SOURCE_ID} url={TERRAIN_SOURCE_URL} tileSize={512} maxZoomLevel={14} />
      <Terrain sourceID={TERRAIN_SOURCE_ID} style={{ exaggeration: 2 }} />
    </>
  );
}

function BuildingExtrusions({
  isEnabled,
  pitch,
}: {
  readonly isEnabled: boolean;
  readonly pitch: number;
}): ReactElement | null {
  if (!isEnabled || pitch <= OVERHEAD_PITCH) return null;

  return (
    <FillExtrusionLayer
      id={BUILDING_EXTRUSION_LAYER_ID}
      sourceID={BUILDING_SOURCE_ID}
      sourceLayerID={BUILDING_SOURCE_LAYER_ID}
      minZoomLevel={BUILDING_MIN_ZOOM}
      maxZoomLevel={BUILDING_MAX_ZOOM}
      aboveLayerID="building"
      filter={['all', ['==', ['get', 'extrude'], 'true'], ['has', 'height']]}
      style={BUILDING_EXTRUSION_STYLE}
    />
  );
}

/** Props for {@link MapScreen}. */
interface MapScreenProps {
  /** Set when the map is pushed from the feed Home (v2): draws a back button beside the search bar. */
  readonly onBack?: () => void;
  /** Opens with the search field focused, for the feed Home's search button. */
  readonly focusSearch?: boolean;
}

/**
 * The Map tab's root: the feed Home under `feature_public_home` (v2), today's map otherwise.
 *
 * @returns The feed Home or the map.
 */
export default function HomeScreen(): ReactElement {
  return useFeatureFlag('feature_public_home') ? <HomeFeed /> : <MapScreen />;
}

/**
 * The map of Ganaps: the Map tab's root today, and the map the feed Home (v2) opens.
 *
 * Full-screen Mapbox map of discoverable Ganaps across Iloilo City, with a
 * floating search bar, category chips, the Nearby distance filter, and an
 * event list sheet. The sheet shows a selected pin or cluster, or the Nearby
 * list while Nearby is on; closing a Nearby list turns Nearby off.
 *
 * The tab bar island floats over the map, so the sheet rests just above it, and the camera
 * padding and the bottom controls clear both the island and the sheet's peek. The Mapbox logo and
 * attribution sit under the chips, so the bottom controls can rest just above the island.
 *
 * @returns The map home screen
 */
export function MapScreen({ onBack, focusSearch = false }: MapScreenProps): ReactElement {
  const theme = useResolvedTheme();
  const mapHeight = useSharedValue<number>(0);
  const sheetPosition = useSharedValue<number>(-1);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { dockTop } = useTabBarInsets();
  const sheetBottomInset: number = dockTop + Spacing.xs;
  const mapOverlayBottom: number = FEED_SHEET_PEEK_HEIGHT + sheetBottomInset;
  /** The Mapbox logo and attribution sit under the chips; iOS already offsets ornaments by the top safe area. */
  const ornamentTop: number = (Platform.OS === 'ios' ? 0 : insets.top) + MAP_OVERLAY_TOP;
  const discovery = useGanapDiscovery();
  const { search, setSearch, tag, setTag, tags, map, feed, nearby, ranked } = discovery;
  const { items, isLoading, isError, failure, refetch } = map;
  const userCoords = nearby.coords;
  const isNearbyActive: boolean = nearby.isActive;
  const hasSearchText: boolean = search.trim().length > 0;
  const hasActiveFilters: boolean =
    tag !== null || discovery.filters.search !== undefined || discovery.filters.radius !== undefined;
  const isSearchSettled: boolean = search.trim() === (discovery.filters.search ?? '');
  const hasPendingSearch: boolean = hasSearchText && (!isSearchSettled || map.isFetching);
  const hasSearchError: boolean = hasSearchText && isSearchSettled && isError;
  const shouldShowMapError: boolean = failure !== null && !hasSearchText;
  /**
   * Whether a radius actually reached the server, which is not the same as the
   * chip being on: the position can still be resolving. The title follows what
   * was queried rather than what the chip says.
   */
  const isNearbyApplied: boolean = discovery.filters.radius !== undefined;

  const cameraRef = useRef<ComponentRef<typeof Camera>>(null);
  const hasCentredOnUser = useRef<boolean>(false);
  const wasNearbyActive = useRef<boolean>(false);
  const mapZoomRef = useRef<number>(CITY_ZOOM);
  const isClusterZoomPendingRef = useRef<boolean>(false);
  const cameraViewRef = useRef<CameraViewSnapshot>({
    centerCoordinate: ILOILO_CITY_CENTER,
    zoomLevel: CITY_ZOOM,
    heading: 0,
    pitch: OVERHEAD_PITCH,
    padding: ZERO_CAMERA_PADDING,
  });
  const selectionReturnViewRef = useRef<CameraViewSnapshot | null>(null);
  const isSelectionActiveRef = useRef<boolean>(false);
  const hasUserGestureDuringSelectionRef = useRef<boolean>(false);
  const lastFeaturePressAtRef = useRef<number | null>(null);
  const featurePressCountRef = useRef<number>(0);
  const mapPressTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [viewport, setViewport] = useState<MapViewport>(DEFAULT_MAP_VIEWPORT);
  const [cameraPitch, setCameraPitch] = useState<number>(OVERHEAD_PITCH);
  const [buildingsVisible, setBuildingsVisible] = useState<boolean>(true);
  const [isMapReady, setIsMapReady] = useState<boolean>(false);
  const [mapStyleRevision, setMapStyleRevision] = useState<number>(0);
  const [selectedGanap, setSelectedGanap] = useState<GanapListItem | null>(null);
  const [selectedCluster, setSelectedCluster] = useState<GanapClusterFeature | null>(null);
  const [selectedClusterIndex, setSelectedClusterIndex] = useState<GanapClusterIndex | null>(null);

  const clusterIndex = useMemo(() => createGanapClusterIndex(items), [items]);
  const [isMapFocused, setIsMapFocused] = useState<boolean>(true);
  useFocusEffect(
    useCallback((): (() => void) => {
      setIsMapFocused(true);
      return (): void => setIsMapFocused(false);
    }, []),
  );
  const visibleFeatures = useMemo(() => getVisibleMapFeatures(clusterIndex, viewport), [clusterIndex, viewport]);

  const activeCluster: GanapClusterFeature | null = selectedClusterIndex === clusterIndex ? selectedCluster : null;
  const hasActiveSelection: boolean = selectedGanap !== null || activeCluster !== null;
  const isFeedSheetVisible: boolean = shouldShowFeedSheet({ hasSelection: hasActiveSelection, isNearbyActive });

  useEffect(() => {
    if (MAPBOX_TOKEN) {
      void Mapbox.setAccessToken(MAPBOX_TOKEN);
    }
  }, []);

  const centreOnUser = useCallback(
    (coords: Coords): void => {
      const padding: CameraPadding = {
        paddingTop: insets.top + MAP_OVERLAY_TOP,
        paddingBottom: mapOverlayBottom,
        paddingLeft: 0,
        paddingRight: 0,
      };
      if (isSelectionActiveRef.current) hasUserGestureDuringSelectionRef.current = true;
      cameraViewRef.current = {
        ...cameraViewRef.current,
        centerCoordinate: [coords.longitude, coords.latitude],
        zoomLevel: USER_ZOOM,
        padding,
      };
      cameraRef.current?.setCamera({
        centerCoordinate: [coords.longitude, coords.latitude],
        zoomLevel: USER_ZOOM,
        animationDuration: 500,
        padding,
      });
    },
    [insets.top, mapOverlayBottom],
  );

  useEffect((): void => {
    if (!isMapReady || !userCoords || hasCentredOnUser.current) return; // see ADR 0003
    hasCentredOnUser.current = true;
    centreOnUser(userCoords);
  }, [centreOnUser, isMapReady, userCoords]);

  useEffect((): void => {
    const turnedOn = isNearbyActive && !wasNearbyActive.current;
    wasNearbyActive.current = isNearbyActive;
    if (!turnedOn || !userCoords) return;
    centreOnUser(userCoords);
  }, [centreOnUser, isNearbyActive, userCoords]);

  const handleLocateMe = useCallback((): void => {
    void (async (): Promise<void> => {
      const fresh = await nearby.refresh();
      if (fresh) {
        centreOnUser(fresh);
        return;
      }
      if (!userCoords) nearby.toggle();
    })();
  }, [centreOnUser, nearby.refresh, nearby.toggle, userCoords]);

  const backdrop = useGlassBackdropControls();
  const liveGlass: boolean = backdrop?.enabled ?? false;
  const captureBackdrop = useCallback((): void => {
    backdrop?.capture();
  }, [backdrop]);

  const handleMapReady = useCallback((): void => {
    setIsMapReady(true);
  }, []);

  const handleMapStyleLoaded = useCallback((): void => {
    setMapStyleRevision((revision: number): number => revision + 1);
  }, []);

  const handleMapIdle = useCallback(
    (state: MapState): void => {
      captureBackdrop();
      setCameraPitch(Math.round(state.properties.pitch));
      const zoom: number = state.properties.zoom;
      mapZoomRef.current = zoom;
      cameraViewRef.current = getCameraViewSnapshot(state, cameraViewRef.current.padding);
      isClusterZoomPendingRef.current = false;
      setViewport(
        mapStateToViewport({
          bounds: state.properties.bounds,
          zoom,
        }),
      );
    },
    [captureBackdrop],
  );

  const remeasureBackdrop = useCallback((): void => {
    backdrop?.remeasure();
  }, [backdrop]);

  useAnimatedReaction(
    (): number => Math.round(sheetPosition.value / SHEET_REMEASURE_STEP),
    (step: number, previous: number | null): void => {
      if (step !== previous) scheduleOnRN(remeasureBackdrop);
    },
  );

  useEffect((): (() => void) => {
    const timer = setTimeout(captureBackdrop, PIN_SETTLE_MS);
    return (): void => clearTimeout(timer);
  }, [captureBackdrop, visibleFeatures]);

  const handleCameraChanged = useCallback(
    (state: MapState): void => {
      captureBackdrop();
      if (state.gestures.isGestureActive) setCameraPitch(Math.round(state.properties.pitch));
      const nextViewport: MapViewport = mapStateToViewport({
        bounds: state.properties.bounds,
        zoom: state.properties.zoom,
      });
      setViewport((current: MapViewport): MapViewport => (current.zoom === nextViewport.zoom ? current : nextViewport));
      mapZoomRef.current = state.properties.zoom;
      cameraViewRef.current = getCameraViewSnapshot(state, cameraViewRef.current.padding);
      if (isSelectionActiveRef.current && state.gestures.isGestureActive) {
        hasUserGestureDuringSelectionRef.current = true;
      }
    },
    [captureBackdrop],
  );

  const beginSelection = useCallback((): void => {
    if (mapPressTimeoutRef.current !== null) {
      clearTimeout(mapPressTimeoutRef.current);
      mapPressTimeoutRef.current = null;
    }
    lastFeaturePressAtRef.current = Date.now();
    featurePressCountRef.current += 1;
    if (isSelectionActiveRef.current) return;

    selectionReturnViewRef.current = {
      ...cameraViewRef.current,
      centerCoordinate: [...cameraViewRef.current.centerCoordinate],
    };
    isSelectionActiveRef.current = true;
    hasUserGestureDuringSelectionRef.current = false;
  }, []);

  const requestClusterZoom = useCallback(
    (target: ClusterZoomTarget, pitch: number = LOCATION_SELECTION_PITCH): void => {
      const camera = cameraRef.current;
      if (camera === null || isClusterZoomPendingRef.current) return;

      const zoom: number = Math.min(target.zoom, CLUSTER_EXPANSION_MAX_ZOOM);
      if (zoom <= mapZoomRef.current) return;

      isClusterZoomPendingRef.current = true;
      setCameraPitch(pitch);
      const padding: CameraPadding = {
        paddingTop: insets.top + MAP_OVERLAY_TOP,
        paddingBottom: mapOverlayBottom,
        paddingLeft: 0,
        paddingRight: 0,
      };
      cameraViewRef.current = {
        ...cameraViewRef.current,
        centerCoordinate: [...target.coordinate],
        zoomLevel: zoom,
        pitch,
        padding,
      };
      camera.setCamera({
        centerCoordinate: target.coordinate,
        zoomLevel: zoom,
        pitch,
        animationDuration: 300,
        padding,
      });
    },
    [insets.top, mapOverlayBottom],
  );

  const handleGanapPress = useCallback(
    (ganap: GanapListItem): void => {
      beginSelection();
      setSelectedCluster(null);
      setSelectedClusterIndex(null);
      setSelectedGanap(ganap);
      setCameraPitch(LOCATION_SELECTION_PITCH);
      const zoom: number = Math.max(mapZoomRef.current, LOCATION_SELECTION_ZOOM);
      const padding: CameraPadding = {
        paddingTop: insets.top + MAP_OVERLAY_TOP,
        paddingBottom: mapOverlayBottom,
        paddingLeft: 0,
        paddingRight: 0,
      };
      cameraViewRef.current = {
        ...cameraViewRef.current,
        centerCoordinate: [ganap.locationLong, ganap.locationLat],
        zoomLevel: zoom,
        pitch: LOCATION_SELECTION_PITCH,
        padding,
      };
      cameraRef.current?.setCamera({
        centerCoordinate: [ganap.locationLong, ganap.locationLat],
        zoomLevel: zoom,
        pitch: LOCATION_SELECTION_PITCH,
        animationDuration: 500,
        padding,
      });
    },
    [beginSelection, insets.top, mapOverlayBottom],
  );

  const handleClusterPress = useCallback(
    (cluster: GanapClusterFeature): void => {
      if (isClusterZoomPendingRef.current) return;
      beginSelection();
      setSelectedCluster(cluster);
      setSelectedClusterIndex(clusterIndex);
      const target: ClusterZoomTarget | null = resolveClusterZoomTarget(clusterIndex, cluster);
      if (target !== null) requestClusterZoom(target);
    },
    [beginSelection, clusterIndex, requestClusterZoom],
  );

  const handleClearSelection = useCallback((reason: SelectionClearReason = 'restore'): void => {
    if (mapPressTimeoutRef.current !== null) {
      clearTimeout(mapPressTimeoutRef.current);
      mapPressTimeoutRef.current = null;
    }
    const wasSelectionActive: boolean = isSelectionActiveRef.current;
    const originalView: CameraViewSnapshot | null = selectionReturnViewRef.current;
    const targetView: CameraViewSnapshot = getSelectionClearCameraView({
      reason,
      hasUserGestureDuringSelection: hasUserGestureDuringSelectionRef.current,
      originalView,
      currentView: cameraViewRef.current,
    });
    setSelectedGanap(null);
    setSelectedCluster(null);
    setSelectedClusterIndex(null);
    isSelectionActiveRef.current = false;
    hasUserGestureDuringSelectionRef.current = false;
    selectionReturnViewRef.current = null;

    if (!wasSelectionActive || reason === 'search-target') return;

    setCameraPitch(OVERHEAD_PITCH);
    cameraViewRef.current = { ...targetView, pitch: OVERHEAD_PITCH };
    mapZoomRef.current = targetView.zoomLevel;
    cameraRef.current?.setCamera({
      centerCoordinate: targetView.centerCoordinate,
      zoomLevel: targetView.zoomLevel,
      heading: targetView.heading,
      pitch: OVERHEAD_PITCH,
      animationDuration: 500,
      padding: targetView.padding,
    });
  }, []);

  const handleFeedSheetClose = useMemo(
    (): (() => void) =>
      selectFeedSheetCloseHandler({
        hasSelection: hasActiveSelection,
        isNearbyActive,
        clearSelection: (): void => handleClearSelection(),
        turnOffNearby: nearby.toggle,
      }),
    [handleClearSelection, hasActiveSelection, isNearbyActive, nearby.toggle],
  );

  const handleMapPress = useCallback((): void => {
    handleMapPressWithGuard({
      isSelectionActive: isSelectionActiveRef,
      lastFeaturePressAt: lastFeaturePressAtRef,
      featurePressCount: featurePressCountRef,
      mapPressTimeout: mapPressTimeoutRef,
      clearSelection: handleClearSelection,
    });
  }, [handleClearSelection]);

  useEffect((): (() => void) => {
    return (): void => {
      if (mapPressTimeoutRef.current !== null) clearTimeout(mapPressTimeoutRef.current);
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: clear selections when a new map index replaces them.
  useEffect((): void => {
    if (isSelectionActiveRef.current) handleClearSelection('keep-current');
  }, [clusterIndex, handleClearSelection]);

  const walkToken: string | null = ranked.walkToken;
  const handleOpenGanap = useCallback(
    (ganap: GanapListItem): void => {
      // Opens from the signed-in walk feed its ranking; a guest has no token, so nothing is sent.
      if (walkToken !== null) void discoveryAPI.recordOpen(ganap.id, walkToken).catch((): void => undefined);
      router.push(Routes.ganapDetail(ganap.id));
    },
    [router, walkToken],
  );

  const handleClusterZoomIn = useCallback(
    (target: ClusterZoomTarget): void => {
      requestClusterZoom(target, OVERHEAD_PITCH);
    },
    [requestClusterZoom],
  );

  const handleSelectSearchSuggestion = useCallback(
    (ganap: GanapListItem): void => {
      handleClearSelection('search-target');
      setCameraPitch(OVERHEAD_PITCH);
      const padding: CameraPadding = {
        paddingTop: insets.top + MAP_OVERLAY_TOP,
        paddingBottom: mapOverlayBottom,
        paddingLeft: 0,
        paddingRight: 0,
      };
      cameraViewRef.current = {
        ...cameraViewRef.current,
        centerCoordinate: [ganap.locationLong, ganap.locationLat],
        zoomLevel: USER_ZOOM,
        pitch: OVERHEAD_PITCH,
        padding,
      };
      cameraRef.current?.setCamera({
        centerCoordinate: [ganap.locationLong, ganap.locationLat],
        zoomLevel: USER_ZOOM,
        pitch: OVERHEAD_PITCH,
        animationDuration: 500,
        padding,
      });
    },
    [handleClearSelection, insets.top, mapOverlayBottom],
  );

  const handlePitchChange = useCallback((requestedPitch: number): void => {
    if (!Number.isFinite(requestedPitch)) return;
    const pitch: number = Math.max(OVERHEAD_PITCH, Math.min(MAX_MAP_PITCH, Math.round(requestedPitch)));
    if (isSelectionActiveRef.current) hasUserGestureDuringSelectionRef.current = true;
    const view: CameraViewSnapshot = { ...cameraViewRef.current, pitch };
    cameraViewRef.current = view;
    setCameraPitch(pitch);
    cameraRef.current?.setCamera({ ...view, animationDuration: 0 });
  }, []);

  const handleOverhead = useCallback((): void => {
    if (isSelectionActiveRef.current) hasUserGestureDuringSelectionRef.current = true;
    const view: CameraViewSnapshot = { ...cameraViewRef.current, pitch: OVERHEAD_PITCH, heading: 0 };
    cameraViewRef.current = view;
    setCameraPitch(OVERHEAD_PITCH);
    cameraRef.current?.setCamera({ ...view, animationDuration: 0 });
  }, []);

  if (!MAPBOX_TOKEN) {
    return (
      <View className="flex-1 items-center justify-center bg-background p-md">
        <Text className="text-headline-md text-foreground mb-sm">Mapbox token missing</Text>
        <Text className="text-body-md text-muted-foreground text-center">
          Add EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN to your .env file to load the map.
        </Text>
      </View>
    );
  }

  if (isLoading) {
    return <Loading message="Finding events" />;
  }

  if (shouldShowMapError) {
    return <ErrorView error={failure} onRetry={refetch} />;
  }

  return (
    <View
      className="flex-1"
      onLayout={(event: LayoutChangeEvent): void => {
        mapHeight.value = event.nativeEvent.layout.height;
      }}
    >
      <GlassBackdropTarget style={{ flex: 1 }}>
        <MapView
          key={liveGlass ? 'map-texture-view' : 'map-surface-view'}
          style={{ flex: 1 }}
          surfaceView={!liveGlass}
          styleURL={resolveMapStyleURL(theme)}
          scaleBarEnabled={false}
          attributionEnabled
          attributionPosition={{ top: ornamentTop, right: Spacing.xs }}
          logoEnabled
          logoPosition={{ top: ornamentTop, left: Spacing.xs }}
          onMapIdle={handleMapIdle}
          onCameraChanged={handleCameraChanged}
          onPress={handleMapPress}
          onDidFinishLoadingMap={handleMapReady}
          onDidFinishLoadingStyle={handleMapStyleLoaded}
          onDidFinishRenderingMapFully={captureBackdrop}
        >
          <Camera ref={cameraRef} centerCoordinate={ILOILO_CITY_CENTER} zoomLevel={CITY_ZOOM} animationMode="none" />
          <SelectionTerrain isActive={hasActiveSelection} />
          <BuildingExtrusions isEnabled={buildingsVisible} pitch={cameraPitch} />
          {userCoords !== null && <LocationPuck puckBearing="heading" puckBearingEnabled />}
          <ClusteredGanapMarkers
            key={`markers-${mapStyleRevision}`}
            features={visibleFeatures}
            onGanapPress={handleGanapPress}
            onClusterPress={handleClusterPress}
            clusterIndex={clusterIndex}
            isAnimating={isMapFocused}
          />
        </MapView>
      </GlassBackdropTarget>

      <View className="absolute left-0 right-0" style={{ top: insets.top + 12 }} pointerEvents="box-none">
        <View className="mx-4 flex-row items-start gap-sm">
          {onBack ? (
            <View className="pt-xs">
              <IconButton variant="glass" accessibilityLabel="Back to Home" onPress={onBack}>
                <ArrowLeft size={20} />
              </IconButton>
            </View>
          ) : null}
          <View className="flex-1">
            <MapSearchBar
              value={search}
              onChangeText={setSearch}
              suggestions={items}
              isLoadingSuggestions={hasPendingSearch}
              isErrorSuggestions={hasSearchError}
              onSelectSuggestion={handleSelectSearchSuggestion}
              autoFocus={focusSearch}
            />
          </View>
        </View>
        <TagChips
          tags={tags}
          selectedTag={tag}
          onSelectTag={setTag}
          isNearbyActive={nearby.isActive}
          isNearbyDisabled={nearby.isDisabled}
          onToggleNearby={nearby.toggle}
        />
        <ReducedAccuracyNotice
          visible={nearby.isAccuracyNoticeVisible}
          onOpenSettings={(): void => {
            void nearby.openSettings();
          }}
          onDismiss={nearby.dismissAccuracyNotice}
        />
        {nearby.isDisabled && (
          <Glass variant="solid" radius={BorderRadius.xl} className="mx-md mt-xs gap-1 p-md">
            <Text className="text-label-md text-foreground">Location is off</Text>
            <Text className="text-body-md text-muted-foreground">
              Turn on location for Ganapps in Settings to filter events near you. Everything else on the map still
              works.
            </Text>
            <View className="flex-row">
              <Button
                variant="link"
                onPress={(): void => {
                  void nearby.openSettings();
                }}
              >
                Open settings
              </Button>
            </View>
          </Glass>
        )}
        {nearby.errorMessage !== null && (
          <Glass variant="solid" radius={BorderRadius.xl} className="mx-md mt-xs p-md">
            <Text className="text-body-md text-muted-foreground">{nearby.errorMessage}</Text>
          </Glass>
        )}
      </View>

      <MapControlsOverlay
        side="left"
        isSheetVisible={isFeedSheetVisible}
        mapHeight={mapHeight}
        sheetPosition={sheetPosition}
        topOverlayHeight={insets.top + MAP_OVERLAY_TOP}
        bottomReserve={sheetBottomInset}
      >
        <MapViewControls
          pitch={cameraPitch}
          buildingsVisible={buildingsVisible}
          onPitchChange={handlePitchChange}
          onOverhead={handleOverhead}
          onBuildingsChange={setBuildingsVisible}
        />
      </MapControlsOverlay>

      <MapControlsOverlay
        side="right"
        isSheetVisible={isFeedSheetVisible}
        mapHeight={mapHeight}
        sheetPosition={sheetPosition}
        topOverlayHeight={insets.top + MAP_OVERLAY_TOP}
        bottomReserve={sheetBottomInset}
      >
        <LocateMeButton onPress={handleLocateMe} />
      </MapControlsOverlay>

      <NoGlassBackdrop>
        <LocationPrimingSheet
          visible={nearby.isPrimingVisible}
          onConfirm={(): void => {
            void nearby.confirmPriming();
          }}
          onDismiss={nearby.dismissPriming}
        />

        {isFeedSheetVisible && (
          <GanapFeedSheet
            feed={feed}
            hasActiveFilters={hasActiveFilters}
            isNearbyApplied={isNearbyApplied}
            topOverlayHeight={insets.top + MAP_OVERLAY_TOP}
            islandReserve={sheetBottomInset}
            animatedPosition={sheetPosition}
            selectedGanap={selectedGanap}
            selectedCluster={activeCluster}
            clusterIndex={clusterIndex}
            onSelectGanap={handleOpenGanap}
            onClearSelection={handleClearSelection}
            onClose={handleFeedSheetClose}
            onZoomToCluster={handleClusterZoomIn}
          />
        )}
      </NoGlassBackdrop>
    </View>
  );
}
