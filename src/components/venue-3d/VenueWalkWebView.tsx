import { useAssets } from 'expo-asset';
import type { ReactElement } from 'react';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { Loading } from '@/components/common/Loading';
import type { WalkReport } from './frame-stats';
import { parseWebViewerMessage, type WebViewerMessage, type WebViewerOptions } from './web-viewer-messages';

/** The web viewer page, built by `scripts/build-venue-web-viewer.mjs`. Metro bundles it as an asset. */
const VIEWER_PAGE: number = require('../../../assets/venue-3d/viewer.html');

interface VenueWalkWebViewProps {
  options: WebViewerOptions;
  onReport: (report: WalkReport) => void;
  /** A tap picked a Table (its label), or missed them all (`null`). */
  onSelect: (label: string | null) => void;
  onFailed: (message: string) => void;
}

/**
 * The fallback for a phone with no WebGPU adapter: the web viewer in a WebView, drawing the same scene file with
 * the same three.js function. The page brings its own joystick, drag-to-look and tap-to-pick.
 *
 * @param props - The viewer options and the report, pick and failure handlers.
 * @returns The WebView, or a spinner while the page is copied out of the app bundle.
 */
export function VenueWalkWebView({ options, onReport, onSelect, onFailed }: VenueWalkWebViewProps): ReactElement {
  const [assets, assetError] = useAssets([VIEWER_PAGE]);
  const uri: string | null = assets?.[0]?.localUri ?? null;

  const assetFailure: string | undefined = assetError?.message;
  useEffect((): void => {
    if (assetFailure !== undefined) onFailed(assetFailure);
  }, [assetFailure, onFailed]);

  if (uri === null) return <Loading />;

  const handleMessage = (event: WebViewMessageEvent): void => {
    const message: WebViewerMessage | null = parseWebViewerMessage(event.nativeEvent.data);
    if (message === null) return;
    if (message.type === 'report') onReport(message.report);
    else if (message.type === 'select') onSelect(message.label);
    else onFailed(message.message);
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <WebView
        /** The options are read once at page start, so a change reloads the page. */
        key={JSON.stringify(options)}
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        originWhitelist={['*']}
        allowFileAccess
        javaScriptEnabled
        scrollEnabled={false}
        overScrollMode="never"
        injectedJavaScriptBeforeContentLoaded={`window.__VENUE_WALK__ = ${JSON.stringify(options)}; true;`}
        onMessage={handleMessage}
        onError={(event): void => onFailed(event.nativeEvent.description)}
        accessibilityLabel="3D venue, web viewer"
      />
    </View>
  );
}
