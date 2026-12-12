import { useAssets } from 'expo-asset';
import type { ReactElement } from 'react';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { Loading } from '@/components/common/Loading';
import type { WalkReport } from './frame-stats';
import type { WalkFloor } from './walk-session';
import type { WalkCardAnchor } from './WalkSpotCard';
import { parseWebViewerMessage, type WebViewerMessage, type WebViewerOptions } from './web-viewer-messages';

/** The web viewer page, built by `scripts/build-venue-web-viewer.mjs`. Metro bundles it as an asset. */
const VIEWER_PAGE: number = require('../../../assets/venue-3d/viewer.html');

interface VenueWalkWebViewProps {
  /** The floor to walk and how its spots are selling. */
  walk: WalkFloor;
  /** What the page is told once at start; a change reloads it. */
  options: Omit<WebViewerOptions, 'walk'>;
  /** Where the picked spot's card points, written from the page's frames. */
  anchor: WalkCardAnchor;
  onReport?: (report: WalkReport) => void;
  /** A tap picked a rentable spot (its element id), or missed them all (`null`). */
  onSelect: (elementId: string | null) => void;
  onFailed: (message: string) => void;
}

/**
 * The fallback for a phone with no WebGPU adapter: the web viewer in a WebView, drawing the same floor with the
 * same walk session. The page brings its own joystick, drag-to-look and tap-to-pick; the card stays the app's.
 *
 * @param props - The floor, the viewer options, the card anchor and the report, pick and failure handlers.
 * @returns The WebView, or a spinner while the page is copied out of the app bundle.
 */
export function VenueWalkWebView({
  walk,
  options,
  anchor,
  onReport,
  onSelect,
  onFailed,
}: VenueWalkWebViewProps): ReactElement {
  const [assets, assetError] = useAssets([VIEWER_PAGE]);
  const uri: string | null = assets?.[0]?.localUri ?? null;
  const webRef = useRef<WebView>(null);
  const walkRef = useRef<WalkFloor>(walk);
  const optionsKey: string = JSON.stringify(options);

  const assetFailure: string | undefined = assetError?.message;
  useEffect((): void => {
    if (assetFailure !== undefined) onFailed(assetFailure);
  }, [assetFailure, onFailed]);

  const sendFloor = (): void => {
    webRef.current?.injectJavaScript(`window.__venueSetFloor?.(${JSON.stringify(walkRef.current)}); true;`);
  };
  useEffect((): void => {
    walkRef.current = walk;
    sendFloor();
  }, [walk]);

  useEffect((): (() => void) => {
    return (): void => anchor.shown.set(false);
  }, [anchor]);

  if (uri === null) return <Loading />;

  const handleMessage = (event: WebViewMessageEvent): void => {
    const message: WebViewerMessage | null = parseWebViewerMessage(event.nativeEvent.data);
    if (message === null) return;
    switch (message.type) {
      case 'anchor':
        /** Shared values, not state: the card follows on the UI thread and React renders nothing per frame. */
        anchor.x.set(message.x);
        anchor.y.set(message.y);
        anchor.shown.set(message.shown);
        return;
      case 'report':
        onReport?.(message.report);
        return;
      case 'select':
        onSelect(message.elementId);
        return;
      case 'hello':
        webRef.current?.injectJavaScript(
          `window.__venueStart?.(${JSON.stringify({ ...options, walk: walkRef.current } satisfies WebViewerOptions)}); true;`,
        );
        return;
      case 'ready':
        /** The page started with the floor it was loaded with; hand it the one on screen now. */
        sendFloor();
        return;
      case 'failed':
        onFailed(message.message);
        return;
    }
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <WebView
        /** The page takes its options once, when it says hello, so a change reloads it. */
        key={optionsKey}
        ref={webRef}
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        originWhitelist={['*']}
        allowFileAccess
        javaScriptEnabled
        scrollEnabled={false}
        overScrollMode="never"
        onMessage={handleMessage}
        onError={(event): void => onFailed(event.nativeEvent.description)}
        accessibilityLabel="3D venue, web viewer"
      />
    </View>
  );
}
