const limit = 100;

// Canvas data consists of immutable arrays, records and primitives. Most checks
// finish at reference equality, including untouched nodes in a multi-node edit.
function equalValue(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a).filter(key => a[key] !== undefined);
  return keys.length === Object.keys(b).filter(key => b[key] !== undefined).length && keys.every(key => equalValue(a[key], b[key]));
}

export function createCanvasHistory(present) {
  return { past: [], present, future: [], group: null };
}

export function canvasHistoryReducer(history, action) {
  const { past, present, future } = history;
  // Daily creation has its own versioned execution records. Canvas gestures must
  // never rewind accepted jobs, approvals or configuration versions.
  const restoreCanvas = snapshot => Object.hasOwn(present, 'dailyCreation')
    ? { ...snapshot, dailyCreation: present.dailyCreation } : snapshot;
  if (action.type === 'undo') {
    if (!past.length) return history;
    return { past: past.slice(0, -1), present: restoreCanvas(past.at(-1)), future: [...future, present], group: null };
  }
  if (action.type === 'redo') {
    if (!future.length) return history;
    return { past: [...past, present], present: restoreCanvas(future.at(-1)), future: future.slice(0, -1), group: null };
  }
  const changes = action.update(present);
  if (Object.keys(changes).every(key => equalValue(changes[key], present[key]))) return history;
  const next = { ...present, ...changes };
  // A generation finishing updates the original command's result.
  if (action.type === 'settle') return { ...history, present: next };
  const editGroup = action.editGroup ?? null;
  const merge = editGroup !== null && editGroup === history.group?.id;
  // Moving back to the starting position, or undoing all text while still in
  // its field, leaves the original undo and redo steps available.
  if (merge && equalValue(next, past.at(-1))) {
    return { past: history.group.past, present: past.at(-1), future: history.group.future, group: null };
  }
  const group = merge ? history.group : editGroup === null ? null : { id: editGroup, past, future };
  return { past: merge ? past : [...past.slice(1 - limit), present], present: next, future: [], group };
}
