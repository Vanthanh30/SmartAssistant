import { useCallback, useState } from "react";

// Keep editable state until its owning route, page or source changes.
// Reset before committing the new owner so an effect cannot publish stale state.
export function useResettableState(initialValue, resetKey) {
  const [state, setState] = useState(() => ({ resetKey, value: initialValue }));
  const setValue = useCallback((next) => {
    setState((current) => {
      const value = typeof next === "function" ? next(current.value) : next;
      return Object.is(current.value, value) ? current : { ...current, value };
    });
  }, []);

  if (!Object.is(state.resetKey, resetKey)) {
    setState({ resetKey, value: initialValue });
    return [initialValue, setValue];
  }
  return [state.value, setValue];
}
