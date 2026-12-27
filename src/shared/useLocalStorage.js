import { useState, useEffect, useRef } from 'react';

export function useLocalStorage(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      if (stored !== null) return JSON.parse(stored);
    } catch {}
    return typeof initialValue === 'function' ? initialValue() : initialValue;
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }, [key, value]);

  // Callers often pass a fresh inline initialValue every render, so it's
  // kept in a ref rather than a dependency -- putting it in the deps
  // array below would tear down and re-add the storage listener on every
  // render instead of only when `key` actually changes.
  const initialValueRef = useRef(initialValue);
  initialValueRef.current = initialValue;

  // Cross-tab real-time sync via native storage event
  useEffect(() => {
    function onStorage(e) {
      if (e.key !== key) return;
      try {
        const next = e.newValue !== null ? JSON.parse(e.newValue) : initialValueRef.current;
        setValue(next);
      } catch {}
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key]);

  return [value, setValue];
}
