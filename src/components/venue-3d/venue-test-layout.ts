import type { BuyerTicketType, VenueElement, VenueLayout, VenueSpot } from '@/types/ticketing.types';

const COLUMNS = 10;
const ROWS = 5;
const SEATS = 8;
const TABLE_SIZE = 1.5;
const CHAIR_SIZE = 0.45;

function testType(id: string, name: string, priceMinor: number): BuyerTicketType {
  return {
    id,
    name,
    priceMinor,
    finalPriceMinor: priceMinor,
    remaining: 400,
    salesStartAt: null,
    salesEndAt: null,
    onSale: true,
  };
}

/** A layout and the ticket menu its spots sell from. */
export interface TestVenue {
  layout: VenueLayout;
  types: BuyerTicketType[];
}

/**
 * The stress layout the 3D preview draws: one 40 by 30 metre floor with a stage, 50 Tables and 400 Chairs, every
 * Table for sale. It is what the frame rate is measured on (ganapps-home#328); a real Ganap draws its saved layout.
 *
 * @returns The layout, with one spot per Table and one for the lounge, and their two Ticket Types.
 */
export function createTestVenue(): TestVenue {
  const elements: VenueElement[] = [
    { id: 'outline', kind: 'FLOOR_OUTLINE', x: 0, y: 0, width: 40, height: 30 },
    { id: 'stage', kind: 'PLATFORM', label: 'Stage', x: 14, y: 1.2, width: 12, height: 5 },
    { id: 'lounge', kind: 'AREA', label: 'Lounge', x: 2, y: 1.5, width: 8, height: 4.5, rentable: true },
    { id: 'door', kind: 'MARKER', label: 'Entrance', x: 19.7, y: 28.8, width: 0.6, height: 0.6 },
  ];
  const spots: VenueSpot[] = [
    {
      elementId: 'lounge',
      floorId: 'hall',
      kind: 'AREA',
      label: 'Lounge',
      capacity: 12,
      ticketTypeId: 'test-area',
      priceMinor: 50000,
      available: 12,
    },
  ];
  for (let row = 0; row < ROWS; row += 1) {
    for (let column = 0; column < COLUMNS; column += 1) {
      const index: number = row * COLUMNS + column;
      const id = `table-${index + 1}`;
      const x: number = 3 + column * 3.6;
      const y: number = 8.5 + row * 4;
      elements.push({
        id,
        kind: 'TABLE',
        label: `Table ${index + 1}`,
        x,
        y,
        width: TABLE_SIZE,
        height: TABLE_SIZE,
        rentable: true,
      });
      for (let seat = 0; seat < SEATS; seat += 1) {
        const angle: number = (seat / SEATS) * Math.PI * 2;
        const reach: number = TABLE_SIZE / 2 + CHAIR_SIZE / 2 + 0.12;
        elements.push({
          id: `${id}-chair-${seat + 1}`,
          kind: 'CHAIR',
          x: x + TABLE_SIZE / 2 + Math.cos(angle) * reach - CHAIR_SIZE / 2,
          y: y + TABLE_SIZE / 2 + Math.sin(angle) * reach - CHAIR_SIZE / 2,
          width: CHAIR_SIZE,
          height: CHAIR_SIZE,
          tableId: id,
        });
      }
      /** Every third Table has seats gone and every seventh is taken, so each card state can be seen. */
      const available: number = index % 7 === 6 ? 0 : index % 3 === 2 ? 3 : SEATS;
      spots.push({
        elementId: id,
        floorId: 'hall',
        kind: 'TABLE',
        label: `Table ${index + 1}`,
        capacity: SEATS,
        ticketTypeId: 'test-table',
        priceMinor: 30000,
        available,
      });
    }
  }
  return {
    layout: { floors: [{ id: 'hall', name: 'Hall', position: 0, width: 40, height: 30, elements }], spots },
    types: [testType('test-table', 'Table seat', 30000), testType('test-area', 'Lounge', 50000)],
  };
}
