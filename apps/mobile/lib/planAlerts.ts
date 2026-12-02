import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Echo, when the plan moved because something was taking longer than planned. Retired: the day is a plain
 * calendar and nothing on it moves (Auto-reschedule retired 2026-12-02), so there is never a move to tell.
 * Kept so a notification booked by an older version is cleared (schedulePlanAlert(null)).
 */
export interface PlanAlert { at: number; body: string }

const ID = 'habyss-plan-moved';
const SETTING = 'notif_plan_changes';
let last: string | null = null;

/** On unless switched off. */
/**
 * Off for good: the day no longer waits for what you are on (lib/dayFlow.ts runs like a
 * clock, and the next thing takes over), so there is no "the plan moved" to tell. What
 * is on and what is next is told as it happens instead (lib/dayGuide.ts). Kept so a
 * booked one is cancelled; the switch is gone from Settings.
 */
export async function planAlertsOn(): Promise<boolean> {
    return false;
}

export async function setPlanAlertsOn(on: boolean): Promise<void> {
    await AsyncStorage.setItem(SETTING, String(on)).catch(() => undefined);
    last = null;
}

/** Books the one plan-change notification for today, or clears it. Never asks for permission. */
export async function schedulePlanAlert(alert: PlanAlert | null): Promise<void> {
    try {
        const on = await planAlertsOn();
        const key = on && alert ? `${alert.at}|${alert.body}` : '';
        if (key === last) return;
        last = key;
        const Notifications = require('expo-notifications') as typeof import('expo-notifications');
        await Notifications.cancelScheduledNotificationAsync(ID).catch(() => undefined);
        if (!on || !alert) return;
        const settings = JSON.parse((await AsyncStorage.getItem('app_settings')) ?? '{}') as { notificationsEnabled?: boolean };
        if (settings?.notificationsEnabled === false) return;
        const { status } = await Notifications.getPermissionsAsync();
        if (status !== 'granted') return;
        const date = new Date();
        date.setHours(0, alert.at, 0, 0);
        if (date.getTime() <= Date.now()) return;
        // Never while you sleep: the timeline shows the change in the morning.
        const { getDayWindow } = require('./echo') as typeof import('./echo');
        const { isAsleep } = require('./sleepWindow') as typeof import('./sleepWindow');
        if (isAsleep(date, await getDayWindow())) return;
        await Notifications.scheduleNotificationAsync({
            identifier: ID,
            content: { title: 'Echo', body: alert.body, sound: 'default', data: { kind: 'plan-moved', url: '/(root)/(tabs)/roadmap' } },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: 'default' },
        });
    } catch {
        // No heads-up this time; the timeline still shows the change.
    }
}
