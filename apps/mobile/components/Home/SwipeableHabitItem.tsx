import { waitingLabel, waitingOnOthers } from '@/lib/shared';
import { samePropsBy } from '@/lib/sameProps';
import { useInstantToggle } from '@/hooks/useInstantToggle';
import { LevelTags } from '@/components/ui/LevelTags';
import { FontFamily } from '@/theme/designSystem';
import { formatClock, formatDuration, measurementFor } from '@/lib/habitMeasurement';
import { localDateKey, quotaProgress } from '@/lib/habitSchedule';
import React, { useRef } from 'react';
import { ChallengeTag } from '@/components/Challenge/ChallengeTag';
import { View, Text, Animated, StyleSheet, Dimensions } from 'react-native';
import { textOn } from '@/theme/tokens';
import { CountUp } from '@/components/ui/Motion';
import { TouchableOpacity, GestureDetector } from 'react-native-gesture-handler';
import { SwipeRow } from '@/components/ui/SwipeRow';
import { CheckPop } from '@/components/ui/CheckPop';
import { AppIcon as Ionicons } from '@/components/ui/AppIcon';
import { SharedFaces } from '@/components/Common/SharedFaces';
import type { SharedState } from '@/lib/shared';
import { Colors } from '@/theme/colors';
import { useTheme } from '@/context/ThemeContext';
import { useAccentGradient } from '@/context/AccentContext';
import { Habit } from '@/lib/habitsSQLite';
import { useRouter } from 'expo-router';
import { RoadMapCardSize, useAutoReschedule } from '@/context/AppSettingsContext';
import { VoidCard } from '@/components/ui/VoidCard';
import { FocusPill } from '@/components/ui/FocusPill';
import { Radius } from '@/theme/designSystem';
import { useHaptics } from '@/hooks/useHaptics';
import { useHoldDrag } from '@/hooks/useHoldDrag';
import { HOLD_MS, STILL } from '@/components/ui/DragDrop';
import { useFocusTimeLeft } from '@/context/FocusTimeContext';

// Extended habit type with runtime properties
interface ExtendedHabit extends Habit {
  completed?: boolean;
  streak?: number;
}

interface SwipeableHabitItemProps {
  habit: ExtendedHabit;
  onPress: (habit: ExtendedHabit) => void;
  onToggle?: (habit: ExtendedHabit) => void;
  onEdit: (habit: ExtendedHabit) => void;
  onDelete: (habit: ExtendedHabit) => void;
  onShare?: (habit: ExtendedHabit) => void;
  size: RoadMapCardSize;
  completed?: boolean; // New prop for performance (avoids object recreation)
  isActive?: boolean;
  timeLeft?: number; // In seconds
  /** The habit being focused on now: its row follows the running clock (only that row redraws each second). */
  followFocus?: boolean;
  totalDuration?: number; // In minutes
  canFocusNow?: boolean;
  onFocusPress?: (habit: ExtendedHabit) => void;
  onDragStart?: (habit: ExtendedHabit, x: number, y: number) => void;
  onDragMove?: (habit: ExtendedHabit, x: number, y: number) => void;
  onDragEnd?: (habit: ExtendedHabit, x: number, y: number) => void;
  isDragging?: boolean;
  /**
   * Who else is on this one, when anybody is.
   *
   * Passed in rather than fetched here: a list of thirty rows would otherwise
   * open thirty requests and re-render thirty times while somebody scrolls.
   */
  shared?: SharedState | null;
  /** Stand down for today, on purpose: neither done nor missed. */
  onSkip?: (habit: ExtendedHabit) => void;
  skipped?: boolean;
  /** Stop running it: archived, its days kept, brought back from All habits. Offered next to Skip. */
  onStop?: (habit: ExtendedHabit) => void;
  /** Shown on a day it cannot be ticked (habits are ticked on their day only). */
  locked?: boolean;
}

const { width } = Dimensions.get('window');
const ACTION_WIDTH = 70; // Slightly larger for better touch targets

const SwipeableHabitItemComponent: React.FC<SwipeableHabitItemProps> = ({
  habit, onPress, onToggle, onEdit, onDelete, onShare, size, completed, isActive, timeLeft, totalDuration,
  canFocusNow, onFocusPress,
  onDragStart, onDragMove, onDragEnd, isDragging = false, onSkip, skipped = false, onStop, shared = null, locked = false
}) => {
  const { theme } = useTheme();
  const colors = Colors[theme];
  const router = useRouter();
  const { lightFeedback, selectionFeedback, mediumFeedback, errorFeedback } = useHaptics();
  const { primary: accentColor } = useAccentGradient();

  // Measure card for SVG Border


  // Prefer dedicated prop, fallback to object property
  const doneByMe = completed !== undefined ? completed : habit.completed;
  // The tick fills the moment it is tapped; the page catches up a frame later.
  // Habits are ticked on their own day: on another, a tap says no and never shows a tick.
  const [tick, pressTick] = useInstantToggle(!!doneByMe, () => onToggle?.(habit), locked ? errorFeedback : undefined);
  /**
   * A shared habit is not done until everybody on it is done.
   *
   * Your own tick is still your own tick — it is recorded, it still counts
   * towards your streak, and the box stays filled. What changes is what the
   * *row* claims: it reads as finished only when nobody is being waited on,
   * which is the whole reason for sharing it.
   */
  const isCompleted = shared ? shared.complete : doneByMe;
  // A "3 times a week" habit says how far its week is, so which days counted is never a guess.
  const quota = quotaProgress(habit, localDateKey(new Date()));

  // Dynamic Sizing (Habits must be smaller than Goals)
  const isSmall = size === 'small';
  const isBig = size === 'big';

  const paddingV = isSmall ? 4 : (isBig ? 12 : 10);
  const iconSize = isSmall ? 12 : (isBig ? 16 : 14);
  const iconBoxSize = isSmall ? 20 : (isBig ? 32 : 26);
  const fontSize = isSmall ? 11 : (isBig ? 14 : 13);
  const checkboxSize = isSmall ? 14 : (isBig ? 20 : 18);
  // The right edge: when, and how much (never "1 time"; a timed habit says its length once).
  const sideMain = isSmall ? 11 : (isBig ? 13 : 12);
  const sideSub = isSmall ? 10 : (isBig ? 12 : 11);
  const measure = measurementFor(habit);
  const block = habit.durationMinutes ? formatDuration(habit.durationMinutes * 60, true) : null;
  // A time of day only when it keeps one: exact, or every time when the day is a plain calendar
  // (Auto-reschedule off). Flexible has none: the timeline places it.
  const autoReschedule = useAutoReschedule();
  const startTime = habit.startTime && (habit.flexible === false || !autoReschedule) ? habit.startTime : undefined;
  const when = startTime ? (measure.kind !== 'timer' && block ? `${startTime} · ${block}` : startTime) : null;
  const amount = measure.kind === 'timer' ? formatDuration(measure.target * measure.secondsPerUnit, true)
    : measure.kind === 'counter' ? `${measure.target} ${habit.unit}`
    : !startTime ? block : null;
  const remind = (habit.reminders?.length ?? 0) > 0;

  // Timer Progress Logic
  // Hours, minutes and seconds — "3:56:07", never "236:07".
  const formattedTime = React.useMemo(() => (timeLeft ? formatClock(timeLeft) : null), [timeLeft]);

  // A still hold lifts it; moving first is a scroll. Only a drag that really
  // began ends in a drop (onEnd): a tap, a scroll or the tick never does.
  const dragGesture = useHoldDrag({
    enabled: !!onDragStart, holdMs: HOLD_MS, still: STILL,
    onPhase: (phase, x, y) => {
      if (phase === 'start') onDragStart?.(habit, x, y);
      else if (phase === 'move') onDragMove?.(habit, x, y);
      else if (phase === 'end') onDragEnd?.(habit, x, y);
    },
  });

  return (
    <GestureDetector gesture={dragGesture}>
      <View style={[styles.dragWrapper, isDragging && styles.dragging]}>
        <SwipeRow
          left={[
            // Standing down on purpose, rather than quietly missing the day.
            ...(onSkip ? [{
              icon: skipped ? 'arrow-undo' as const : 'play-skip-forward' as const,
              label: skipped ? 'Undo' : 'Skip',
              color: skipped ? colors.textTertiary : '#64748B',
              onPress: () => onSkip(habit),
            }] : []),
            // Or for good: it stops running, nothing is lost.
            ...(onStop ? [{ icon: 'stop-circle' as const, label: 'Stop', color: colors.warning, onPress: () => { selectionFeedback(); onStop(habit); } }] : []),
          ]}
          right={[
            { icon: 'pencil', label: 'Edit', color: '#F59E0B', onPress: () => { selectionFeedback(); onEdit(habit); } },
            { icon: 'trash', label: 'Delete', color: '#EF4444', destructive: true, onPress: () => { mediumFeedback(); onDelete(habit); } },
          ]}
        >
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => onPress(habit)}
            style={styles.cardWrapper}
          >
        <View>
          {/* Main Card Content */}
          <VoidCard
            radius={Radius.pill}
            intensity={40} // Lighter glass for items
            style={[
              styles.card,
              (isCompleted || (skipped && !isCompleted)) && { opacity: 0.7 },
              { paddingVertical: paddingV },
            ]}
          >
            {/* Checkbox / Hit Area */}
            <TouchableOpacity
              activeOpacity={0.6}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: !!doneByMe }}
              accessibilityLabel={skipped ? `${habit.name}, skipped today` : shared && waitingOnOthers(shared, tick) ? `${habit.name}, ${waitingLabel(shared)}. Tap to undo` : isCompleted ? `Undo ${habit.name}` : `Mark ${habit.name} done`}
              onPress={pressTick}
              hitSlop={Math.max(10, (44 - checkboxSize) / 2)}
            >
              <CheckPop active={tick} color={accentColor} size={checkboxSize}>
                <View style={[
                  styles.checkbox,
                  { width: checkboxSize, height: checkboxSize, borderRadius: checkboxSize / 2 },
                  // Done: a solid disc of the habit's colour with a tick, the
                  // way every chosen thing is drawn. Running: a ring of its colour, empty.
                  tick && { backgroundColor: habit.color || accentColor, borderColor: habit.color || accentColor },
                  isActive && { borderColor: habit.color || accentColor },
                  // A skipped day is drawn as set aside, not as failed.
                  skipped && !tick && { borderStyle: 'dashed', borderColor: colors.textTertiary },
                ]}>
                  {/* Running: only the ring in its colour; the coloured name and the clock already say so. */}
                  {tick ? (
                    <Ionicons name={waitingOnOthers(shared, tick) ? 'remove' : 'checkmark'} size={checkboxSize * 0.7} color={textOn(habit.color || accentColor)} />
                  ) : skipped ? (
                    <Ionicons name="remove" size={checkboxSize * 0.7} color={colors.textTertiary} />
                  ) : null}
                </View>
              </CheckPop>
            </TouchableOpacity>

            {/* Icon */}
            {/* A solid tile of the habit's colour, Phantom-style; once done it steps back to a tint. */}
            <View style={[styles.iconContainer, { width: iconBoxSize, height: iconBoxSize }, { backgroundColor: isCompleted ? (habit.color || accentColor) + '33' : (habit.color || accentColor) }]}>
              <Ionicons filled name={(habit.icon as any) || 'ellipse-outline'} size={iconSize} color={isCompleted ? habit.color || accentColor : textOn(habit.color || accentColor)} />
            </View>

            {/* Text Info */}
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { fontSize, color: colors.textPrimary, textDecorationLine: isCompleted ? 'line-through' : 'none' }, isActive && { fontFamily: FontFamily.bold, color: accentColor }]} numberOfLines={1}>
                {habit.name}
              </Text>
              {/* Part of a challenge: which one, and how a tick is proven. */}
              <ChallengeTag kind="habit" id={habit.id} />
              {shared ? (
                <View style={styles.sharedRow}>
                  <SharedFaces people={shared.people} tint={accentColor} size={isSmall ? 20 : 24} />
                  {!isSmall ? (
                    <Text numberOfLines={1} style={{ fontSize: 11, color: shared.waitingOnYou ? colors.warning : colors.textTertiary, fontFamily: FontFamily.medium }}>
                      {shared.line}
                    </Text>
                  ) : null}
                </View>
              ) : skipped && !isCompleted && !isSmall ? (
                <Text style={{ fontSize: 11, color: colors.textTertiary, fontFamily: FontFamily.medium, marginTop: 2 }}>Skipped today</Text>
              ) : quota && !isSmall ? (
                <Text style={{ fontSize: 11, color: quota.done >= quota.times ? colors.success : colors.textTertiary, fontFamily: FontFamily.medium, marginTop: 2 }} numberOfLines={1}>
                  <CountUp value={quota.done} /> of {quota.times} this {quota.period}
                </Text>
              ) : ((habit.streak ?? 0) > 0 && !isSmall) ? (
                <Text style={[styles.streakText, { color: '#F59E0B' }]}><Ionicons name="flame-outline" size={12} color="#F59E0B" /> <CountUp value={habit.streak ?? 0} /></Text>
              ) : null}
              {/* How urgent and how hard, when it is not the ordinary case. */}
              {!isSmall ? <View style={styles.levels}><LevelTags priority={habit.priority} difficulty={habit.difficulty} dim={isCompleted} /></View> : null}
            </View>

            {/* The right edge, the same on every card: when (with the bell if
                it reminds you), then how much, only if that says something.
                Small cards keep to one line. */}
            <View style={styles.side}>
              {/* What you should be on right now: Focus, on the card itself. */}
              {canFocusNow && onFocusPress && !isActive && !isCompleted ? (
                <FocusPill color={habit.color || accentColor} label={habit.name} compact={isSmall} onPress={() => onFocusPress(habit)} />
              ) : isActive && formattedTime ? (
                <Text style={[styles.sideMain, { color: accentColor, fontFamily: FontFamily.bold, fontSize: sideMain }]}>{formattedTime}</Text>
              ) : (
                <>
                  {when || remind ? (
                    <View style={styles.sideRow}>
                      {remind ? <Ionicons name="notifications" size={sideMain - 1} color={colors.textTertiary} /> : null}
                      {when ? <Text style={[styles.sideMain, { color: colors.textSecondary, fontSize: sideMain }]}>{when}</Text> : null}
                    </View>
                  ) : null}
                  {amount && (!isSmall || !when) ? (
                    <Text style={[when || remind ? styles.sideSub : styles.sideMain, { color: when || remind ? colors.textTertiary : colors.textSecondary, fontSize: when || remind ? sideSub : sideMain }]}>{amount}</Text>
                  ) : null}
                </>
              )}
            </View>

          </VoidCard>
        </View>
          </TouchableOpacity>
        </SwipeRow>
      </View>
    </GestureDetector>
  );
};

SwipeableHabitItemComponent.displayName = 'SwipeableHabitItem';

/** The row being focused on: reads the clock itself, so nothing above it redraws every second. */
const FocusedHabitItem: React.FC<SwipeableHabitItemProps> = (props) => {
  const timeLeft = useFocusTimeLeft();
  return <SwipeableHabitItemComponent {...props} timeLeft={timeLeft} />;
};

export const SwipeableHabitItem = React.memo((props: SwipeableHabitItemProps) =>
  props.followFocus ? <FocusedHabitItem {...props} /> : <SwipeableHabitItemComponent {...props} />,
  // Re-renders only when what it shows changed; the page's handlers are stable (useLatestCallback).
  samePropsBy<SwipeableHabitItemProps>(['habit', 'shared']));

const styles = StyleSheet.create({
  swipeableContainer: {
    marginBottom: 4, // Tighter gap
    borderRadius: 8,
    overflow: 'hidden',
  },
  dragWrapper: {
    position: 'relative',
  },
  dragging: {
    opacity: 0.25,
  },
  cardWrapper: {
    backgroundColor: 'transparent',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  checkbox: {
    borderWidth: 1.5,
    borderColor: 'rgba(128,128,128,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  iconContainer: {
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  title: {

    fontFamily: FontFamily.medium, // Lighter weight for items
  },
  sharedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  streakText: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    marginTop: 1,
  },
  levels: { marginTop: 2 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  timeText: {
    fontFamily: FontFamily.regular,
  },
  side: { alignItems: 'flex-end', justifyContent: 'center', gap: 2, marginLeft: 8 },
  sideRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sideMain: { fontFamily: FontFamily.medium, fontVariant: ['tabular-nums'] },
  sideSub: { fontFamily: FontFamily.regular, fontVariant: ['tabular-nums'] },
  leftAction: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: 20,
    borderTopLeftRadius: 8,
    borderBottomLeftRadius: 8,
  },
  rightActionsContainer: {
    flexDirection: 'row',
  },
  rightAction: {
    width: ACTION_WIDTH,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
