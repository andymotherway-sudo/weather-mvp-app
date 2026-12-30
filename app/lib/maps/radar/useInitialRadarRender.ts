import { useCallback, useEffect, useRef, useState } from 'react';

// Map-wide completion is a rendering signal, not proof of precipitation or
// successful delivery of every provider tile. Never interpret it as coverage.
export function useInitialRadarRender(context: string | null) {
  const current = useRef(context);
  current.current = context;
  const [finished, setFinished] = useState<string | null>(null);
  const [slow, setSlow] = useState<string | null>(null);
  const waiting = context !== null && finished !== context;
  useEffect(() => {
    setFinished(null);
    setSlow(null);
    if (!context) return;
    const timer = setTimeout(() => setSlow(context), 12_000);
    return () => clearTimeout(timer);
  }, [context]);
  const onMapRendered = useCallback(() => {
    if (context && current.current === context) setFinished(context);
  }, [context]);
  return {
    onMapRendered,
    waiting,
    slow: waiting && slow === context,
    // A failed tile or unrelated overlay must not lock playback indefinitely.
    holdPlayback: waiting && slow !== context,
  };
}
