import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactElement } from 'react';
import { MapScreen } from './index';

/**
 * The map, pushed from the feed Home (v2). `?search=1` opens it with the search field focused.
 *
 * @returns The map with a back button.
 */
export default function HomeMapScreen(): ReactElement {
  const router = useRouter();
  const { search } = useLocalSearchParams<{ search?: string }>();
  return <MapScreen onBack={router.back} focusSearch={search === '1'} />;
}
