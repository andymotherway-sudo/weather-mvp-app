import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';

type FrameLike = { iso: string };

function clamp(i: number, n: number) {
  if (n <= 0) return 0;
  return Math.max(0, Math.min(n - 1, Math.floor(i)));
}

function nextFrameIndex(i: number, n: number) {
  if (n <= 0) return 0;
  return (i + 1) % n;
}

function prevFrameIndex(i: number, n: number) {
  if (n <= 0) return 0;
  return (i - 1 + n) % n;
}

function formatRadarFrameLabel(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatRelativeFrameAge(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffMin = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  if (diffMin <= 0) return 'Now';
  if (diffMin < 60) return `-${diffMin}m`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins ? `-${hours}h ${mins}m` : `-${hours}h`;
}

function buildFallbackFrames(opts?: { minutesBack?: number; stepMinutes?: number }): FrameLike[] {
  const minutesBack = opts?.minutesBack ?? 120;
  const stepMinutes = opts?.stepMinutes ?? 5;

  const now = Date.now();
  const out: FrameLike[] = [];

  for (let m = minutesBack; m >= 0; m -= stepMinutes) {
    const t = now - m * 60_000;
    out.push({ iso: new Date(t).toISOString() });
  }
  return out;
}

function ControlButton(props: { label: string; onPress: () => void; disabled?: boolean; active?: boolean }) {
  const disabled = !!props.disabled;
  const active = !!props.active;

  return (
    <Pressable
      onPress={props.onPress}
      disabled={disabled}
      style={[styles.controlButton, active ? styles.controlButtonActive : null, disabled ? styles.disabled : null]}
    >
      <Text style={styles.controlButtonText}>{props.label}</Text>
    </Pressable>
  );
}

type TimelineScrubberProps = {
  frameIndex: number;
  playing: boolean;
  playbackRate?: number;
  frames?: FrameLike[];
  modeLabel?: string;
  onRecord?: () => void;
  recordDisabled?: boolean;
  recordBusy?: boolean;
  onSetFrame: (frameIndex: number) => void;
  onSetPlaying: (playing: boolean) => void;
  onSetPlaybackRate?: (playbackRate: number) => void;
  density?: 'comfortable' | 'compact' | 'ultraCompact';
  expanded?: boolean;
  onToggleExpanded?: () => void;
  formatFrameLabel?: (iso: string) => string;
  formatFrameMeta?: (iso: string, index: number, count: number) => string;
  formatEndpointLabel?: (iso: string) => string;
  formatEndpointDetail?: (iso: string) => string;
  latestBadgeLabel?: string;
  nonLatestBadgeLabel?: string;
  playAccessibilityLabel?: (playing: boolean) => string;
};

function TimelineScrubberInner(props: TimelineScrubberProps) {
  const {
    frameIndex,
    playing,
    playbackRate = 1,
    frames = [],
    modeLabel,
    onRecord,
    recordDisabled,
    recordBusy,
    onSetFrame,
    onSetPlaying,
    onSetPlaybackRate,
    density = 'comfortable',
    expanded = true,
    onToggleExpanded,
    formatFrameLabel = formatRadarFrameLabel,
    formatFrameMeta,
    formatEndpointLabel = formatRadarFrameLabel,
    formatEndpointDetail = formatRelativeFrameAge,
    latestBadgeLabel = 'LIVE',
    nonLatestBadgeLabel = 'HISTORY',
    playAccessibilityLabel = (isPlaying) => (isPlaying ? 'Pause radar loop' : 'Play radar loop'),
  } = props;

  const fallbackFrames = useMemo(() => buildFallbackFrames({ minutesBack: 120, stepMinutes: 5 }), []);
  const effectiveFrames = frames.length ? frames : fallbackFrames;

  const frameCount = effectiveFrames.length;
  const idx = clamp(frameIndex, frameCount);
  const playDisabled = frameCount < 2;

  const [trackW, setTrackW] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const [previewIdx, setPreviewIdx] = useState<number>(idx);

  useEffect(() => {
    if (!scrubbing) setPreviewIdx(idx);
  }, [idx, scrubbing]);

  const idxForUI = scrubbing ? previewIdx : idx;

  const label = useMemo(() => {
    if (frameCount === 0) return 'Latest';
    const frame = effectiveFrames[idxForUI];
    if (!frame?.iso) return `Frame ${idxForUI + 1}`;
    return formatFrameLabel(frame.iso);
  }, [effectiveFrames, formatFrameLabel, idxForUI, frameCount]);

  const latestIndex = Math.max(0, frameCount - 1);
  const activeFrameAge = useMemo(() => {
    if (frameCount === 0) return 'No frames';
    return formatRelativeFrameAge(effectiveFrames[idxForUI]?.iso ?? '') || 'Now';
  }, [effectiveFrames, frameCount, idxForUI]);

  const statusBadgeLabel = useMemo(() => {
    if (scrubbing) return 'SCRUB';
    if (idxForUI === latestIndex) return latestBadgeLabel;
    return nonLatestBadgeLabel;
  }, [idxForUI, latestBadgeLabel, latestIndex, nonLatestBadgeLabel, scrubbing]);

  const oldestLabel = useMemo(() => {
    if (frameCount === 0) return 'Past';
    return formatEndpointLabel(effectiveFrames[0]?.iso ?? '');
  }, [effectiveFrames, formatEndpointLabel, frameCount]);

  const latestLabel = useMemo(() => {
    if (frameCount === 0) return 'Now';
    return formatEndpointLabel(effectiveFrames[frameCount - 1]?.iso ?? '');
  }, [effectiveFrames, formatEndpointLabel, frameCount]);

  const onTrackLayout = (e: LayoutChangeEvent) => {
    setTrackW(Math.max(0, Math.floor(e.nativeEvent.layout.width)));
  };

  const xToIndex = useCallback((x: number) => {
    if (frameCount <= 1 || trackW <= 1) return 0;
    const t = Math.max(0, Math.min(1, x / trackW));
    const i = Math.round(t * (frameCount - 1));
    return clamp(i, frameCount);
  }, [frameCount, trackW]);

  const commitFrame = useCallback((i: number) => {
    onSetFrame(clamp(i, frameCount));
  }, [frameCount, onSetFrame]);

  const pausedOnceRef = useRef(false);

  const panResponder = useMemo(() => {
    return PanResponder.create({
      onStartShouldSetPanResponder: () => frameCount > 1,
      onMoveShouldSetPanResponder: () => frameCount > 1,
      onPanResponderGrant: (evt) => {
        if (frameCount <= 1) return;

        setScrubbing(true);
        pausedOnceRef.current = false;

        if (playing && !pausedOnceRef.current) {
          pausedOnceRef.current = true;
          onSetPlaying(false);
        }

        const x = evt.nativeEvent.locationX ?? 0;
        setPreviewIdx(xToIndex(x));
      },
      onPanResponderMove: (evt) => {
        if (frameCount <= 1) return;
        const x = evt.nativeEvent.locationX ?? 0;
        setPreviewIdx(xToIndex(x));
      },
      onPanResponderRelease: () => {
        setScrubbing(false);
        commitFrame(previewIdx);
      },
      onPanResponderTerminate: () => {
        setScrubbing(false);
        commitFrame(previewIdx);
      },
    });
  }, [commitFrame, frameCount, playing, previewIdx, xToIndex, onSetPlaying]);

  const knobLeft = useMemo(() => {
    if (frameCount <= 1 || trackW <= 1) return 0;
    const t = idxForUI / (frameCount - 1);
    return Math.max(0, Math.min(trackW, Math.round(t * trackW)));
  }, [idxForUI, frameCount, trackW]);

  const progressWidth = useMemo(() => Math.max(16, knobLeft), [knobLeft]);

  const tickPositions = useMemo(() => {
    const ticks = Math.min(7, Math.max(2, frameCount));
    if (ticks <= 1) return [] as number[];

    return Array.from({ length: ticks }, (_, tickIndex) => {
      if (trackW <= 0) return 0;
      const t = tickIndex / (ticks - 1);
      return Math.round(t * trackW);
    });
  }, [frameCount, trackW]);

  if (!expanded) {
    return (
      <View style={styles.collapsedContainer}>
        <Pressable
          accessibilityLabel={playAccessibilityLabel(playing)}
          onPress={() => onSetPlaying(!playing)}
          disabled={playDisabled}
          style={[styles.collapsedPlayButton, playing ? styles.controlButtonActive : null, playDisabled ? styles.disabled : null]}
        >
          <Text style={styles.collapsedPlayText}>{playing ? 'II' : '>'}</Text>
        </Pressable>

        <Text style={styles.collapsedTimeLabel} numberOfLines={1}>
          {label}
        </Text>

        <View style={styles.collapsedTrackWrap}>
          <View onLayout={onTrackLayout} {...panResponder.panHandlers} style={styles.collapsedTrack}>
            <View pointerEvents="none" style={[styles.trackProgress, { width: progressWidth }]} />
            <View pointerEvents="none" style={[styles.collapsedKnob, { left: Math.max(0, knobLeft - 8) }]} />
          </View>
        </View>

        <Text style={styles.collapsedNowLabel} numberOfLines={1}>
          {idxForUI === latestIndex ? 'NOW' : activeFrameAge}
        </Text>

        {onToggleExpanded ? (
          <Pressable onPress={onToggleExpanded} style={styles.expandButton} accessibilityLabel="Expand radar playback controls">
            <Text style={styles.expandButtonText}>^</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {onToggleExpanded ? (
        <Pressable onPress={onToggleExpanded} style={styles.sheetHandle} accessibilityLabel="Collapse radar playback controls">
          <View style={styles.sheetHandleBar} />
        </Pressable>
      ) : null}
      <View style={styles.topRow}>
        <View style={styles.controlsRow}>
          <ControlButton
            label={playing ? 'II' : '>'}
            onPress={() => onSetPlaying(!playing)}
            disabled={playDisabled}
            active={playing}
          />
          <ControlButton
            label="<<"
            onPress={() => {
              if (playing) onSetPlaying(false);
              commitFrame(prevFrameIndex(idx, frameCount));
            }}
            disabled={frameCount < 1}
          />
          <ControlButton
            label=">>"
            onPress={() => {
              if (playing) onSetPlaying(false);
              commitFrame(nextFrameIndex(idx, frameCount));
            }}
            disabled={frameCount < 1}
          />
          {onRecord ? (
            <Pressable
              accessibilityLabel={recordBusy ? 'Saving animation' : 'Record animation'}
              onPress={onRecord}
              disabled={!!recordDisabled}
              style={[styles.recordButton, recordBusy ? styles.recordButtonBusy : null, recordDisabled ? styles.disabled : null]}
            >
              <View style={styles.recordDot} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.labelCard}>
          <View style={styles.labelCardTop}>
            <Text style={styles.primaryLabel}>{label}</Text>
            <View style={[styles.modeBadge, playing ? styles.modeBadgeLive : scrubbing ? styles.modeBadgeScrub : null]}>
              <Text style={styles.modeBadgeText}>
                {statusBadgeLabel}
              </Text>
            </View>
          </View>
          <Text style={styles.secondaryLabel}>
            {frameCount > 0
              ? formatFrameMeta?.(effectiveFrames[idxForUI]?.iso ?? '', idxForUI, frameCount) ?? `Frame ${idxForUI + 1} of ${frameCount} · ${activeFrameAge}`
              : 'No frames'}
          </Text>
          <Text style={styles.tertiaryLabel}>
            {scrubbing ? 'Scrubbing timeline' : playing ? (modeLabel ?? 'Loop active') : 'Playback paused'}
          </Text>
        </View>
      </View>

      {onSetPlaybackRate && density !== 'ultraCompact' ? (
        <View style={styles.rateRow}>
          {[0.5, 1, 1.5, 2].map((rate) => (
            <ControlButton
              key={rate}
              label={`${rate}x`}
              onPress={() => onSetPlaybackRate(rate)}
              active={Math.abs(playbackRate - rate) < 0.01}
            />
          ))}
        </View>
      ) : null}

      <View style={styles.trackWrap}>
        <View onLayout={onTrackLayout} {...panResponder.panHandlers} style={styles.track}>
          {tickPositions.map((left, index) => (
            <View
              key={`${left}-${index}`}
              pointerEvents="none"
              style={[styles.trackTick, { left: Math.max(0, Math.min(trackW - 2, left - 1)) }]}
            />
          ))}

          <View pointerEvents="none" style={[styles.trackProgress, { width: progressWidth }]} />
          <View pointerEvents="none" style={[styles.knobHalo, { left: Math.max(0, knobLeft - 18) }]} />
          <View pointerEvents="none" style={[styles.knob, { left: Math.max(0, knobLeft - 11) }]} />
        </View>

        <View style={styles.footerRow}>
          <Text style={styles.footerLabel}>{`${oldestLabel}  ${formatEndpointDetail(effectiveFrames[0]?.iso ?? '')}`.trim()}</Text>
          <Text style={styles.footerLabel}>{`${latestLabel}  ${formatEndpointDetail(effectiveFrames[frameCount - 1]?.iso ?? '')}`.trim()}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  sheetHandle: {
    alignItems: 'center',
    paddingBottom: 2,
  },
  sheetHandleBar: {
    width: 42,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  collapsedContainer: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  collapsedPlayButton: {
    width: 38,
    height: 34,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.045)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  collapsedPlayText: {
    color: 'rgba(255,255,255,0.96)',
    fontSize: 13,
    fontWeight: '900',
  },
  collapsedTimeLabel: {
    color: 'white',
    fontSize: 13,
    fontWeight: '900',
    minWidth: 54,
  },
  collapsedTrackWrap: {
    flex: 1,
  },
  collapsedTrack: {
    height: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  collapsedKnob: {
    position: 'absolute',
    top: 1,
    width: 14,
    height: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.92)',
    backgroundColor: '#bfdbfe',
  },
  collapsedNowLabel: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 10,
    fontWeight: '900',
    minWidth: 32,
    textAlign: 'right',
  },
  expandButton: {
    width: 30,
    height: 30,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  expandButtonText: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 15,
    fontWeight: '900',
    lineHeight: 17,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  controlsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  controlButton: {
    minWidth: 44,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.045)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlButtonActive: {
    backgroundColor: 'rgba(96,165,250,0.20)',
    borderColor: 'rgba(125,211,252,0.28)',
  },
  controlButtonText: {
    color: 'rgba(255,255,255,0.94)',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  recordButton: {
    width: 36,
    height: 32,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.58)',
    backgroundColor: 'rgba(127,29,29,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordButtonBusy: {
    backgroundColor: 'rgba(127,29,29,0.46)',
  },
  recordDot: {
    width: 14,
    height: 14,
    borderRadius: 999,
    backgroundColor: '#ef4444',
    shadowColor: '#ef4444',
    shadowOpacity: 0.45,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  disabled: {
    opacity: 0.45,
  },
  labelCard: {
    flex: 1,
    paddingVertical: 2,
  },
  labelCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  primaryLabel: {
    color: 'white',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  secondaryLabel: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  tertiaryLabel: {
    color: 'rgba(255,255,255,0.46)',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  modeBadge: {
    paddingVertical: 4,
    paddingHorizontal: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  modeBadgeLive: {
    borderColor: 'rgba(125,211,252,0.25)',
    backgroundColor: 'rgba(96,165,250,0.18)',
  },
  modeBadgeScrub: {
    borderColor: 'rgba(196,181,253,0.25)',
    backgroundColor: 'rgba(139,92,246,0.16)',
  },
  modeBadgeText: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 9,
    fontWeight: '900',
  },
  rateRow: {
    flexDirection: 'row',
    gap: 6,
  },
  trackWrap: {
    gap: 6,
  },
  track: {
    height: 22,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  trackTick: {
    position: 'absolute',
    top: 6,
    bottom: 6,
    width: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  trackProgress: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 999,
    backgroundColor: 'rgba(96,165,250,0.20)',
  },
  knobHalo: {
    position: 'absolute',
    top: -5,
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: 'rgba(125,211,252,0.18)',
  },
  knob: {
    position: 'absolute',
    top: 2,
    width: 18,
    height: 18,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(191,219,254,0.34)',
    backgroundColor: '#dbeafe',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerLabel: {
    color: 'rgba(255,255,255,0.54)',
    fontSize: 10,
    fontWeight: '700',
  },
});

export const TimelineScrubber = React.memo(TimelineScrubberInner);
