export interface DeferredView<T> {
  update(value: T): void;
  setOpen(open: boolean): void;
}

export function deferredView<T>(render: (value: T) => void): DeferredView<T> {
  let open: boolean = false;
  let pending: { readonly value: T } | null = null;
  return {
    update(value: T): void {
      if (open) render(value);
      else pending = { value };
    },
    setOpen(next: boolean): void {
      open = next;
      if (!open || pending === null) return;
      const { value } = pending;
      pending = null;
      render(value);
    },
  };
}
