import React from 'react';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useTheme } from '@/context/ThemeContext';
import { useAccentGradient } from '@/context/AccentContext';
import { useHaptics } from '@/hooks/useHaptics';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A clock time on iPhone: the system's time wheels (UIDatePicker, through @expo/ui), in the phone's own 12- or 24-hour
 * clock. Same props as the drawn wheels (TimeWheels.tsx, kept for other platforms); "HH:MM" in and out.
 */
export function TimeWheels({ value, onChange, testID }: {
    /** 24-hour "HH:MM". */
    value: string;
    onChange: (time: string) => void;
    /** Kept for the other platforms' wheels: the system picker offers every minute. */
    step?: number;
    testID?: string;
}) {
    const { theme } = useTheme();
    const { primary } = useAccentGradient();
    const { selectionFeedback } = useHaptics();
    const [hour, minute] = value.split(':').map(Number);
    const date = new Date(2000, 0, 1, Number.isFinite(hour) ? hour : 8, Number.isFinite(minute) ? minute : 0);
    return (
        <DateTimePicker testID={testID} mode="time" display="spinner" value={date} accentColor={primary}
            themeVariant={theme === 'light' ? 'light' : 'dark'}
            onValueChange={(_event, next) => {
                const time = `${pad(next.getHours())}:${pad(next.getMinutes())}`;
                if (time === value) return;
                selectionFeedback(); onChange(time);
            }}
            style={{ alignSelf: 'stretch', height: 180 }} />
    );
}
