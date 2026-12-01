import { waitingLabel, waitingOnOthers } from '@/lib/shared';
import { samePropsBy } from '@/lib/sameProps';
import { useInstantToggle } from '@/hooks/useInstantToggle';
import { FontFamily } from '@/theme/designSystem';
import { formatDuration } from '@/lib/habitMeasurement';
import React from 'react';
import { SubtaskList, SubtaskToggle } from '@/components/Tasks/SubtaskDropdown';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';
import { AnimatedFill } from '@/components/ui/Motion';
import { AppIcon as Ionicons } from '@/components/ui/AppIcon';
import { GestureDetector, TouchableOpacity } from 'react-native-gesture-handler';
import { useHoldDrag } from '@/hooks/useHoldDrag';
import { HOLD_MS, STILL } from '@/components/ui/DragDrop';
import { SwipeRow } from '@/components/ui/SwipeRow';
import { BadgeRow, ReminderBadge } from '@/components/Common/CardBadges';
import { LevelTags } from '@/components/ui/LevelTags';
import { SharedFaces } from '@/components/Common/SharedFaces';
import { ChallengeTag } from '@/components/Challenge/ChallengeTag';
import type { SharedState } from '@/lib/shared';
import { CheckPop } from '@/components/ui/CheckPop';
import { Colors } from '@/theme/colors';
import { useTheme } from '@/context/ThemeContext';
import { useHaptics } from '@/hooks/useHaptics';
import { VoidCard } from '@/components/ui/VoidCard';
import { FocusPill } from '@/components/ui/FocusPill';
import { Radius } from '@/theme/designSystem';
import { useAutoReschedule, type RoadMapCardSize } from '@/context/AppSettingsContext';
import { isLate, lateBy, nextDayFor, setTaskAmount, taskAmountLabel, taskShare, type Task } from '@/lib/tasks';
import { emit } from '@/lib/appEvents';
import { proveTick } from '@/lib/challengeProof';
import { localDateKey } from '@/lib/habitSchedule';
import { dueLabel } from '@/lib/dayFlow';
import { oopsTitle } from '@/lib/voice';

/** Tasks are amber throughout, so they read as a different kind of thing. */
export const TASK_COLOR = '#F59E0B';

interface Props {
    task: Task;
    today: string;
    onToggle: (task: Task) => void;
    onPress: (task: Task) => void;
    onEdit: (task: Task) => void;
    onDelete: (task: Task) => void;
    /**
     * Who else is on it, when anybody is.
     *
     * Passed in rather than fetched here, for the same reason as on a habit
     * row: a list of thirty would otherwise open thirty requests.
     */
    shared?: SharedState | null;
    size?: RoadMapCardSize;
    /**
     * What the row's gestures do.
     *
     * `all` is the roadmap tab: tick it, edit it, delete it. `reschedule` is
     * for when the only question being asked is *when* — so the swipes move
     * the day and nothing else is offered.
     */
    actions?: 'all' | 'reschedule';
    /** Days to move by, when `actions` is `reschedule`. */
    onMove?: (task: Task, days: number) => void;
    /** Not today: to the next day. Offered on an open task's swipe, next to the card. */
    onTomorrow?: (task: Task) => void;
    /** Hold and drag, exactly like a habit: on the timeline, to the bin. */
    onDragStart?: (task: Task, x: number, y: number) => void;
    onDragMove?: (task: Task, x: number, y: number) => void;
    onDragEnd?: (task: Task, x: number, y: number) => void;
    isDragging?: boolean;
    /** It is what you should be on right now: Focus sits on the card. */
    canFocusNow?: boolean;
}

const shortDate = (day: string) =>
    new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

const shortLength = (minutes: number) =>
    formatDuration(minutes * 60, true);

/**
 * A task in the roadmap, alongside habits.
 *
 * The same card, spacing and gestures as a habit row, so the tab reads as one
 * list rather than two designs stitched together. What differs is what a task
 * actually is: a square box instead of a circle, amber instead of the accent,
 * and a due date where a habit shows its time of day. A habit is a rhythm; a
 * task is finished once and then gone.
 */
const TaskItemComponent: React.FC<Props> = ({
    task, today, onToggle, onPress, onEdit, onDelete, shared = null, size = 'standard',
    actions = 'all', onMove, onTomorrow, onDragStart, onDragMove, onDragEnd, isDragging = false, canFocusNow = false,
}) => {
    const { theme } = useTheme();
    const colors = Colors[theme];
    const { mediumFeedback, selectionFeedback } = useHaptics();

    // The same measurements as a habit row, so the two line up in a list.
    const isSmall = size === 'small';
    const isBig = size === 'big';
    const paddingV = isSmall ? 4 : (isBig ? 12 : 10);
    const iconSize = isSmall ? 12 : (isBig ? 16 : 14);
    const iconBoxSize = isSmall ? 20 : (isBig ? 32 : 26);
    const fontSize = isSmall ? 11 : (isBig ? 14 : 13);
    const boxSize = isSmall ? 14 : (isBig ? 20 : 18);

    const doneByMe = task.status === 'done';
    // The box ticks the moment it is tapped; the page catches up a frame later.
    const [tick, pressTick] = useInstantToggle(doneByMe, () => onToggle(task));
    // A shared task is not finished until everybody on it is, the same rule the
    // habit rows follow. Your own tick still fills your own box.
    const done = shared ? shared.complete : doneByMe;
    // Late only past its deadline; a day passed before the deadline is today's work.
    const overdue = !done && isLate(task, today);
    const dueToday = !done && !overdue && !!task.dueDate && task.dueDate <= today;
    // The deadline, worded and coloured as the timeline shows it (one rule: dueLabel).
    const deadline = task.deadline && task.deadline !== task.dueDate ? dueLabel(task.deadline, today) : null;
    const deadlineUrgent = deadline === 'Due today' || deadline === 'Overdue';

    // A time of day only when it keeps one: exact, or every time when the day is a plain calendar.
    const autoReschedule = useAutoReschedule();
    const dueTime = task.dueTime && (task.flexible === false || !autoReschedule) ? task.dueTime : undefined;
    // Right-hand column, where a habit shows its time.
    // Done after its day: says so, "Done · 2 days late", in amber (finished, only late).
    const late = done ? lateBy(task) : 0;
    const when = done
        ? late ? `Done · ${late === 1 ? '1 day' : `${late} days`} late` : 'Done'
        : overdue ? 'Overdue'
            : dueToday ? (dueTime ?? 'Today')
                : task.dueDate ? shortDate(task.dueDate) : '—';
    const whenColor = overdue ? colors.error : late ? colors.warning : dueToday ? TASK_COLOR : colors.textTertiary;

    const label = [
        late ? `Done ${late === 1 ? '1 day' : `${late} days`} late` : overdue ? 'Overdue' : task.dueDate ? `${task.dueDate <= today ? 'Today' : shortDate(task.dueDate)}` : 'No date',
        deadline,
        dueTime,
        task.estimatedMinutes ? shortLength(task.estimatedMinutes) : null,
        task.priority === 1 ? 'High priority' : null,
    ].filter(Boolean).join(', ');

    const amountLabel = taskAmountLabel(task);
    const share = taskShare(task);

    /**
     * A tap ticks it. A task measured in time is done in one tap like any
     * other; a counted one asks how many to add ("how many calls?"), with
     * Finish right there.
     */
    const toggle = () => {
        if (!amountLabel || doneByMe || task.measure === 'time' || Platform.OS !== 'ios') { pressTick(); return; }
        Alert.prompt(
            task.title,
            `${amountLabel} so far. How many to add?`,
            [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Finish', onPress: () => onToggle(task) },
                {
                    text: 'Add', isPreferred: true, onPress: (value?: string) => {
                        const amount = Number(String(value ?? '').replace(',', '.'));
                        if (!Number.isFinite(amount) || amount <= 0) return;
                        selectionFeedback();
                        void proveTick({ kind: 'task', task }, localDateKey(new Date())).then(ok => { if (ok) void setTaskAmount(task, (task.amount ?? 0) + amount)
                            .then(() => emit('tasks_changed'))
                            .catch(() => Alert.alert(oopsTitle(), 'Please try again.')); });
                    },
                },
            ],
            'plain-text', '', 'decimal-pad',
        );
    };

    // Its subtasks, folded away until the chevron opens them.
    const [stepsOpen, setStepsOpen] = React.useState(false);

    // A still hold lifts it; moving first is a scroll. Only a drag that really
    // began ends in a drop (onEnd): a tap, a scroll or the tick never does.
    const drag = useHoldDrag({
        enabled: !!onDragStart, holdMs: HOLD_MS, still: STILL,
        onPhase: (phase, x, y) => {
            if (phase === 'start') onDragStart?.(task, x, y);
            else if (phase === 'move') onDragMove?.(task, x, y);
            else if (phase === 'end') onDragEnd?.(task, x, y);
        },
    });

    return (
        <GestureDetector gesture={drag}>
        <View style={isDragging ? styles.dragging : undefined}>
        <SwipeRow
            left={actions === 'reschedule'
                ? {
                    icon: 'chevron-back', label: 'Sooner', color: TASK_COLOR,
                    onPress: () => { selectionFeedback(); onMove?.(task, -1); },
                }
                // Pull right to finish it: the same tick as the box (a counted task still asks how many, a
                // challenge still asks for proof). Done, the same pull reopens it.
                : doneByMe ? {
                    icon: 'arrow-undo', label: 'Undo', color: colors.textTertiary,
                    onPress: () => onToggle(task),
                } : {
                    icon: 'checkmark', label: 'Done', color: colors.success,
                    onPress: toggle,
                }}
            right={actions === 'reschedule'
                ? [
                    { icon: 'chevron-forward', label: 'Later', color: TASK_COLOR, onPress: () => { selectionFeedback(); onMove?.(task, 1); } },
                    { icon: 'play-forward', label: 'Next week', color: TASK_COLOR, onPress: () => { selectionFeedback(); onMove?.(task, 7); } },
                ]
                : [
                    // Not today: the one move that saves a plan, nearest the card.
                    ...(onTomorrow && !doneByMe ? [{ icon: 'arrow-forward' as const, label: nextDayFor(task, today) === nextDayFor({}, today) ? 'Tomorrow' : 'Next day', color: colors.primary, onPress: () => { selectionFeedback(); onTomorrow(task); } }] : []),
                    { icon: 'pencil', label: 'Edit', color: TASK_COLOR, onPress: () => { selectionFeedback(); onEdit(task); } },
                    { icon: 'trash', label: 'Delete', color: '#EF4444', destructive: true, onPress: () => { mediumFeedback(); onDelete(task); } },
                ]}
        >
            <TouchableOpacity
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`Task: ${task.title}. ${label}`}
                onPress={() => onPress(task)}
            >
                {/* Squarer corners than a habit's round ends: a task is a thing to finish, not a rhythm. */}
                <VoidCard radius={Radius.small} intensity={40} style={[styles.cardColumn, { paddingVertical: paddingV }, done && { opacity: 0.7 }]}>
                    <View style={styles.card}>
                    {/* Square, where a habit is round: the difference at a glance.
                        On the plan it is a mark rather than a control: ticking
                        things off belongs to the day, not to the map of it. */}
                    <TouchableOpacity
                        disabled={actions === 'reschedule'}
                        accessible={actions !== 'reschedule'}
                        activeOpacity={0.6}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: tick }}
                        accessibilityLabel={shared && waitingOnOthers(shared, tick) ? `${task.title}, ${waitingLabel(shared)}. Tap to undo` : done ? `Reopen ${task.title}` : `Mark ${task.title} done`}
                        onPress={toggle}
                        hitSlop={Math.max(10, (44 - boxSize) / 2)}
                    >
                        <CheckPop active={tick} color={TASK_COLOR} size={boxSize}>
                            <View style={[styles.box, {
                                width: boxSize, height: boxSize, borderRadius: isSmall ? 4 : 5,
                                borderColor: tick ? TASK_COLOR : overdue ? colors.error : 'rgba(128,128,128,0.4)',
                                backgroundColor: tick ? TASK_COLOR + '30' : 'transparent',
                            }]}>
                                {/* Shared, and only your part done: a minus until everyone is (lib/shared.ts). */}
                                {tick ? <Ionicons name={waitingOnOthers(shared, tick) ? 'remove' : 'checkmark'} size={boxSize * 0.7} color={TASK_COLOR} /> : null}
                            </View>
                        </CheckPop>
                    </TouchableOpacity>

                    <View style={[styles.iconBox, {
                        width: iconBoxSize, height: iconBoxSize,
                        backgroundColor: TASK_COLOR + (done ? '12' : '1f'),
                    }]}>
                        <Ionicons name={done ? 'checkmark-done' : 'flash'} size={iconSize} color={TASK_COLOR} />
                    </View>

                    <View style={{ flex: 1 }}>
                        <Text
                            numberOfLines={1}
                            style={[styles.title, {
                                fontSize,
                                color: done ? colors.textTertiary : colors.textPrimary,
                                textDecorationLine: done ? 'line-through' : 'none',
                            }]}
                        >
                            {task.title}
                        </Text>
                        {/* Part of a challenge: which one, and how a tick is proven. */}
                        <ChallengeTag kind="task" id={task.id} />
                        <View style={styles.metaRow}>
                            <BadgeRow>
                                <LevelTags priority={task.priority} difficulty={task.difficulty} dim={done} />
                                {/* A dated task is one the reminder can reach. */}
                                <ReminderBadge on={!done && !!task.dueDate} size={isSmall ? 10 : undefined} />
                            </BadgeRow>
                            {amountLabel ? (
                                <Text style={[styles.meta, { color: done ? colors.textTertiary : TASK_COLOR, fontVariant: ['tabular-nums'] }]}>{amountLabel}</Text>
                            ) : null}
                            {deadline && !done ? (
                                <Text numberOfLines={1} style={[styles.meta, styles.deadline, { color: deadlineUrgent ? colors.warning : colors.textTertiary }]}>{deadline}</Text>
                            ) : null}
                            {/* Its subtasks: how many are done, and a chevron that opens them. */}
                            {task.subtasks?.length ? (
                                <SubtaskToggle steps={task.subtasks} open={stepsOpen} onToggle={() => setStepsOpen(value => !value)} color={TASK_COLOR} />
                            ) : null}
                            {shared ? (
                                <SharedFaces people={shared.people} tint={TASK_COLOR} size={isSmall ? 20 : 24} />
                            ) : null}
                        </View>
                        {amountLabel && !done && !isSmall ? (
                            <View style={[styles.track, { backgroundColor: TASK_COLOR + '22' }]}>
                                <AnimatedFill progress={share} style={[styles.fill, { backgroundColor: TASK_COLOR }]} />
                            </View>
                        ) : null}
                    </View>

                    <View style={{ alignItems: 'flex-end' }}>
                        {canFocusNow && !done && actions === 'all' ? (
                            <FocusPill color={TASK_COLOR} label={task.title} compact={isSmall}
                                onPress={() => { selectionFeedback(); void (require('@/lib/openFocus') as typeof import('@/lib/openFocus')).openFocus({ kind: 'task', id: task.id, title: task.title }); }} />
                        ) : null}
                        {canFocusNow && !done ? null : task.estimatedMinutes && !isSmall ? (
                            <Text style={[styles.estimate, { color: colors.textTertiary }]}>{shortLength(task.estimatedMinutes)}</Text>
                        ) : null}
                        {canFocusNow && !done && actions === 'all' ? null : <Text style={[styles.when, { color: whenColor, fontSize: isSmall ? 9 : 11 }]}>{when}</Text>}
                    </View>
                    </View>
                    {/* Its subtasks, inside its own card, lined up under the title. */}
                    {stepsOpen && task.subtasks?.length ? <SubtaskList taskId={task.id} steps={task.subtasks} color={TASK_COLOR} indent={boxSize + iconBoxSize + 20} /> : null}
                </VoidCard>
            </TouchableOpacity>
        </SwipeRow>
        </View>
        </GestureDetector>
    );
};

// Re-renders only when what it shows changed; the page's handlers are stable (useLatestCallback).
export const TaskItem = React.memo(TaskItemComponent, samePropsBy<React.ComponentProps<typeof TaskItemComponent>>(['task', 'shared']));

const styles = StyleSheet.create({
    dragging: { opacity: 0.25 },
    cardColumn: { paddingHorizontal: 12, borderRadius: 8 },
    card: { flexDirection: 'row', alignItems: 'center' },
    box: { borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
    iconBox: { borderRadius: 6, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
    title: { fontFamily: FontFamily.medium },
    meta: { fontSize: 11, fontFamily: FontFamily.regular, flexShrink: 1 },
    deadline: { fontFamily: FontFamily.semibold },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
    track: { height: 3, borderRadius: 2, marginTop: 5, overflow: 'hidden' },
    fill: { height: 3, borderRadius: 2 },
    estimate: { fontSize: 11, fontFamily: FontFamily.regular, marginBottom: 1 },
    when: { fontFamily: FontFamily.regular, fontVariant: ['tabular-nums'] },
});
