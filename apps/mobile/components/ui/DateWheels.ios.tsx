import React from 'react';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useTheme } from '@/context/ThemeContext';
import { useAccentGradient } from '@/context/AccentContext';
import { useHaptics } from '@/hooks/useHaptics';

/**
 * A date on iPhone (a birthday, the end of time off): the system's date wheels (UIDatePicker, through @expo/ui), in the
 * phone's own order of day, month and year. Same props as the drawn wheels (DateWheels.tsx, kept for other platforms).
 */
export function DateWheels({ value, onChange, minYear = 1900, maxDate = new Date() }: {
    value: Date;
    onChange: (date: Date) => void;
    minYear?: number;
    maxDate?: Date;
}) {
    const { theme } = useTheme();
    const { primary } = useAccentGradient();
    const { selectionFeedback } = useHaptics();
    return (
        <DateTimePicker mode="date" display="spinner" value={value} accentColor={primary}
            minimumDate={new Date(minYear, 0, 1)} maximumDate={maxDate}
            themeVariant={theme === 'light' ? 'light' : 'dark'}
            onValueChange={(_event, next) => {
                // Noon, as the drawn wheels kept it: a date never slips a day across a time-zone change.
                const day = new Date(next.getFullYear(), next.getMonth(), next.getDate(), 12);
                if (day.toDateString() === value.toDateString()) return;
                selectionFeedback(); onChange(day > maxDate ? maxDate : day);
            }}
            style={{ alignSelf: 'stretch', height: 180 }} />
    );
}
