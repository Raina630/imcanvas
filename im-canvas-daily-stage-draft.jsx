import { useRef, useState } from 'react';

// Keep each step's working materials while another step is displayed. An
// optional task-owned store also survives the workbench being unmounted.
export function useDailyStageDraft(scope, draftStore) {
  const localStore = useRef({});
  const store = draftStore || localStore.current;
  const [, refresh] = useState(0);
  const setDraft = update => {
    const previous = store[scope] ?? null;
    const next = typeof update === 'function' ? update(previous) : update;
    if (next == null) delete store[scope];
    else store[scope] = next;
    if (!Object.is(previous, next)) refresh(value => value + 1);
  };
  return [store[scope] ?? null, setDraft];
}
