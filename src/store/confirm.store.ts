import { create } from 'zustand';

/** What a confirmation sheet asks. */
export interface ConfirmOptions {
  /** What is about to happen, as a question: "Leave this event?". */
  title: string;
  /** One or two sentences on what follows. */
  message?: string;
  /** The verb on the action button: "Leave", "Block user". */
  confirmLabel: string;
  /** Draws the action in `destructive`; set it only when something may be lost. Defaults to `true`. */
  destructive?: boolean;
  /** The safe choice. Defaults to "Cancel". */
  cancelLabel?: string;
}

/** The confirmation on screen, with the resolver its caller awaits. */
export interface PendingConfirm extends ConfirmOptions {
  id: number;
  resolve: (confirmed: boolean) => void;
}

interface ConfirmState {
  /** The latest confirmation; it stays after an answer so the sheet keeps its words while it slides away. */
  pending: PendingConfirm | null;
  /** Whether the sheet is up. */
  open: boolean;
  /** Answers the open confirmation and closes it. */
  answer: (confirmed: boolean) => void;
}

let nextId = 0;

/** Holds the one confirmation `ConfirmHost` draws. */
export const useConfirmStore = create<ConfirmState>()(
  (set, get): ConfirmState => ({
    pending: null,
    open: false,
    answer: (confirmed: boolean): void => {
      const { pending, open } = get();
      if (!pending || !open) return;
      set({ open: false });
      pending.resolve(confirmed);
    },
  }),
);

/**
 * Asks a confirmation in a bottom sheet (the action on top, Cancel under it) and resolves with the answer. A
 * second call while one is open answers the first with `false`, so only one sheet shows at a time.
 *
 * @param options - Title, message and button words.
 * @returns `true` when the person chose the action; `false` for Cancel, a swipe away or hardware Back.
 * @example
 * if (await confirmAction({ title: 'Leave this event?', confirmLabel: 'Leave' })) await leave(id);
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  useConfirmStore.getState().answer(false);
  return new Promise<boolean>((resolve): void => {
    nextId += 1;
    useConfirmStore.setState({ pending: { ...options, id: nextId, resolve }, open: true });
  });
}
