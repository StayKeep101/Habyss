import React, { useEffect, useSyncExternalStore } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { useSegments } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FocusMiniBar } from '@/components/Focus/FocusMiniBar';
import { AppIcon } from '@/components/ui/AppIcon';
import { useAccentGradient } from '@/context/AccentContext';
import { useFocusSession } from '@/context/FocusTimeContext';
import { useHaptics } from '@/hooks/useHaptics';
import { useNowStep } from '@/hooks/useNowStep';
import { useTokens } from '@/hooks/useTokens';
import { textOn } from '@/theme/tokens';
import { useUISound } from '@/hooks/useUISound';
import { useUnreadSocial } from '@/hooks/useUnreadSocial';
import { emit } from '@/lib/appEvents';
import { getTour } from '@/lib/coachMarks';
import { getRemoveDrag, setOrbRect, subscribeRemoveDrag } from '@/lib/dragBridge';
import { currentPlus, loadPlus, plusTabOf, runPlus, subscribePlus } from '@/lib/plusActions';

/**
 * The system tab bar (iOS 26: Liquid Glass), a preview beside the custom dock (components/TabBar/GlassDock.tsx).
 * On when the bundler starts with EXPO_PUBLIC_NATIVE_DOCK=1 (lib/nativeDock.ts); the custom dock stays the default.
 *
 * - Home, Roadmap and Community are system tabs: SF Symbols, the accent, the unread dot, minimised as you scroll down.
 * - What to be doing now (lib/todayFlow.ts) or the focus running rides in the bar's accessory, the slot a music app's
 *   mini player has: full above the bar, and inline beside the tabs when the bar is minimised.
 * - The + is the bar's last item, a tab that is never switched to (disabled), whose press opens the same create menu,
 *   or runs the one action set for this tab (lib/plusActions.ts). iOS gives a search-role tab its own circle only in
 *   some layouts; here it stays in the bar (seen in the simulator, 2026-12-02), so the bin's place is approximate.
 * - While something on the timeline is dragged, a bin stands over the + (lib/dragBridge.ts), as on the custom dock.
 *
 * Not carried over yet: holding the + to speak, the dock gathering around the bar on the Roadmap (the system's
 * minimise does that job), and the first-run tour's highlight on the tabs and the +.
 */
export function NativeTabLayout() {
    const { foreground } = useAccentGradient();
    const unread = useUnreadSocial();
    const focus = useFocusSession();
    const step = useNowStep();
    const barShown = (!!focus.activeHabitId && (focus.isRunning || focus.isPaused)) || !!step;
    const { mediumFeedback } = useHaptics();
    const tabSound = useUISound('select');
    const segments = useSegments() as string[];
    const current = segments[segments.length - 1];
    const plus = useSyncExternalStore(subscribePlus, currentPlus, currentPlus);
    useEffect(() => { void loadPlus(); }, []);
    const spot = usePlusSpot();

    const openPlus = () => {
        mediumFeedback();
        const tab = plusTabOf(current);
        if (tab === 'settings') { emit('show_settings_search'); return; }
        // One action: no menu for one choice (the tour still opens the menu, to teach it).
        if (plus[tab].length === 1 && !getTour().active) { runPlus(plus[tab][0]); return; }
        emit('show_creation_modal', { x: spot.x, y: spot.y, size: spot.size, height: spot.size, tab });
    };

    return (
        <>
            <NativeTabs
                minimizeBehavior="onScrollDown"
                tintColor={foreground}
                sidebarAdaptable
                screenListeners={{ tabPress: () => { tabSound(); emit('tab_selected', current); } }}
            >
                {barShown ? (
                    <NativeTabs.BottomAccessory>
                        <AccessoryBar />
                    </NativeTabs.BottomAccessory>
                ) : null}
                <NativeTabs.Trigger name="home">
                    <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
                    <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
                </NativeTabs.Trigger>
                <NativeTabs.Trigger name="roadmap">
                    <NativeTabs.Trigger.Icon sf={{ default: 'map', selected: 'map.fill' }} md="map" />
                    <NativeTabs.Trigger.Label>Roadmap</NativeTabs.Trigger.Label>
                </NativeTabs.Trigger>
                <NativeTabs.Trigger name="community">
                    <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} md="group" />
                    <NativeTabs.Trigger.Label>Community</NativeTabs.Trigger.Label>
                    {/* A dot rather than a number: the only question is whether to go and look. */}
                    {unread > 0 ? <NativeTabs.Trigger.Badge /> : null}
                </NativeTabs.Trigger>
                <NativeTabs.Trigger name="create" role="search" disabled listeners={{ tabPress: openPlus }}>
                    <NativeTabs.Trigger.Icon sf="plus" md="add" />
                    <NativeTabs.Trigger.Label>Create</NativeTabs.Trigger.Label>
                </NativeTabs.Trigger>
            </NativeTabs>
            <DragBin spot={spot} />
        </>
    );
}

/** The focus bar in the accessory: full above the bar, compact inline beside the tabs once the bar is minimised. */
function AccessoryBar() {
    const placement = NativeTabs.BottomAccessory.usePlacement();
    return <View style={styles.accessory}><FocusMiniBar bare docked={placement === 'inline'} /></View>;
}

/**
 * Where the bar's trailing circle (the +) sits, worked out from the screen, for the create menu to open on it and the
 * bin to stand over it. The system does not say where its tab bar is drawn.
 */
function usePlusSpot() {
    const { width, height } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const size = 54;
    return { x: width - 16 - size, y: height - Math.max(insets.bottom, 8) - size + 4, size };
}

/** While something on the timeline is dragged: the bin over the +, red when the finger is over it. */
function DragBin({ spot }: { spot: { x: number; y: number; size: number } }) {
    const t = useTokens();
    const drag = useSyncExternalStore(subscribeRemoveDrag, getRemoveDrag, getRemoveDrag);
    useEffect(() => {
        // The page hit-tests against this rect (lib/dragBridge.ts isOverOrb).
        if (drag.active) setOrbRect({ x: spot.x, y: spot.y, width: spot.size, height: spot.size });
    }, [drag.active, spot.x, spot.y, spot.size]);
    if (!drag.active) return null;
    return (
        <View pointerEvents="none" accessibilityLabel={drag.label ?? 'Delete'}
            style={[styles.bin, { left: spot.x, top: spot.y, width: spot.size, height: spot.size, borderRadius: spot.size / 2,
                backgroundColor: drag.over ? t.color.danger : t.color.surface, borderColor: t.color.danger }]}>
            <AppIcon name={drag.kind === 'delete' ? 'trash' : 'remove'} size={26} color={drag.over ? textOn(t.color.danger) : t.color.danger} />
        </View>
    );
}

const styles = StyleSheet.create({
    accessory: { flex: 1, justifyContent: 'center', paddingHorizontal: 4 },
    bin: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
});
