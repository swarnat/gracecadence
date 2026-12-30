import { shallowRef } from "vue";

type ConfirmOptions = {
  title: string;
  /** Names the consequence of the action. */
  message: string;
  /** Label of the main action, for example "Archivieren". */
  action: string;
  /** Label for keeping things as they are, if "Abbrechen" is unclear. */
  cancel?: string;
  /** Destructive actions use the danger button. */
  danger?: boolean;
};
type Pending = ConfirmOptions & { resolve: (confirmed: boolean) => void };

const pending = shallowRef<Pending>();

/** Asks for confirmation in the app dialog; resolves to true only on the main action. */
export function useConfirm() {
  return (options: ConfirmOptions) =>
    new Promise<boolean>((resolve) => {
      pending.value?.resolve(false);
      pending.value = { ...options, resolve };
    });
}

/** State for the single ConfirmDialog instance in App.vue. */
export function useConfirmRequest() {
  function answer(confirmed: boolean) {
    const current = pending.value;
    pending.value = undefined;
    current?.resolve(confirmed);
  }
  return { pending, answer };
}
