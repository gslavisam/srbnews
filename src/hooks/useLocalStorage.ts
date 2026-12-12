import {useCallback, useState} from 'react';

function isCompatibleShape<T>(parsed: unknown, initialValue: T): parsed is T {
  if (parsed === null || parsed === undefined) return false;
  if (Array.isArray(initialValue)) {
    return Array.isArray(parsed);
  }
  if (typeof initialValue === 'object' && initialValue !== null) {
    return typeof parsed === 'object' && !Array.isArray(parsed);
  }
  if (typeof initialValue === 'number') {
    return typeof parsed === 'number' && Number.isFinite(parsed);
  }
  return typeof parsed === typeof initialValue;
}

export function useLocalStorage<T>(key: string, initialValue: T) {
  const [storedValue, setStoredValue] = useState<T>(() => {
    if (typeof window === 'undefined') return initialValue;
    try {
      const item = window.localStorage.getItem(key);
      if (!item) return initialValue;
      const parsed: unknown = JSON.parse(item);
      return isCompatibleShape(parsed, initialValue) ? parsed : initialValue;
    } catch {
      return initialValue;
    }
  });

  const setValue = useCallback(
    (value: T | ((prev: T) => T)) => {
      setStoredValue((prev) => {
        const next = value instanceof Function ? value(prev) : value;
        try {
          window.localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    },
    [key],
  );

  return [storedValue, setValue] as const;
}
