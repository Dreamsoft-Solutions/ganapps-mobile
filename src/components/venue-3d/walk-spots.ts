import { type SpotState, spotState } from '@/components/ticketing/VenueLayoutPicker';
import type { BuyerTicketType, VenueFloor, VenueLayout, VenueSpot } from '@/types/ticketing.types';
import { formatPeso } from '@/utils/money';

/** What the walk shows above a rentable Table or Area. */
export interface WalkSpot {
  elementId: string;
  floorId: string;
  title: string;
  state: SpotState;
  /** The state in words, so colour never carries it alone. */
  status: string;
  /** How many people it takes. */
  detail: string;
  /** What the buyer pays, fee included, or `null` when the spot is not for sale. */
  price: string | null;
  /** Whether the buyer can rent it now. */
  open: boolean;
}

/**
 * Describes each spot of a layout for the walk's card, in the words the 2D picker uses. A Table sells one ticket
 * per seat; an Area is sold whole.
 *
 * @param layout - The Ganap's layout and its spots.
 * @param types - The buyer's ticket menu.
 * @returns One entry per spot that is on a floor of the layout.
 */
export function walkSpotsOf(layout: VenueLayout, types: readonly BuyerTicketType[]): WalkSpot[] {
  const floorIds: ReadonlySet<string> = new Set(layout.floors.map((floor: VenueFloor): string => floor.id));
  return layout.spots
    .filter((spot: VenueSpot): boolean => floorIds.has(spot.floorId))
    .map((spot: VenueSpot): WalkSpot => {
      const type: BuyerTicketType | undefined = types.find(
        (candidate: BuyerTicketType): boolean => candidate.id === spot.ticketTypeId,
      );
      const state: SpotState = spotState(spot, type);
      const table: boolean = spot.kind === 'TABLE';
      const open: boolean = state === 'free' || state === 'partly';
      const status: string =
        state === 'closed'
          ? 'Not for sale'
          : state === 'taken'
            ? 'Taken'
            : state === 'partly'
              ? `${spot.available} of ${spot.capacity} seats left`
              : 'Available';
      const price: string | null =
        type && state !== 'closed'
          ? table
            ? `${formatPeso(type.finalPriceMinor)} a seat`
            : `${formatPeso(type.finalPriceMinor * spot.capacity)} for the whole area`
          : null;
      return {
        elementId: spot.elementId,
        floorId: spot.floorId,
        title: spot.label?.trim() || (table ? 'Table' : 'Area'),
        state,
        status,
        detail: table ? `Table for ${spot.capacity}` : `Area for up to ${spot.capacity}, sold whole`,
        price,
        open,
      };
    });
}
