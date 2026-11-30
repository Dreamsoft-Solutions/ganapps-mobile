import { useCallback, useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

/** What `useScrollEdge` returns: whether content has scrolled under the header, and the handler that tracks it. */
export interface ScrollEdge {
  /** True once the content has scrolled past its top edge. */
  scrolled: boolean;
  /** Pass to the screen's `ScrollView` or `FlatList` `onScroll`. */
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
}

/**
 * Tracks whether a screen's content has scrolled under its header, so `ScreenHeader` can draw its Bar.
 *
 * State changes only when the content crosses its top edge, not on every scroll event, so the screen
 * re-renders twice per round trip at most. Give the list `scrollEventThrottle={16}` so iOS reports it.
 *
 * A list that is swapped or remounted starts at the top without a scroll event, so pass `resetKey`
 * (the segment and filters it shows) and the flag clears whenever it changes.
 *
 * @param resetKey - Changes whenever the screen shows a different list. Optional.
 * @returns The scrolled flag and the `onScroll` handler.
 * @example
 * const { scrolled, onScroll } = useScrollEdge();
 * <ScreenHeader title="Profile" large scrolled={scrolled} />
 * <ScrollView onScroll={onScroll} scrollEventThrottle={16}>...</ScrollView>
 */
export function useScrollEdge(resetKey?: string): ScrollEdge {
  const [edge, setEdge] = useState<{ key?: string; scrolled: boolean }>({ key: resetKey, scrolled: false });
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>): void => {
      const next: boolean = event.nativeEvent.contentOffset.y > 0;
      setEdge((current) =>
        current.key === resetKey && current.scrolled === next ? current : { key: resetKey, scrolled: next },
      );
    },
    [resetKey],
  );
  return { scrolled: edge.scrolled && edge.key === resetKey, onScroll };
}
