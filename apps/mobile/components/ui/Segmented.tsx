import React from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import { SegmentedControl } from '@expo/ui/community/segmented-control';
import { useTheme } from '@/context/ThemeContext';
import { useAccentGradient } from '@/context/AccentContext';
import { useHaptics } from '@/hooks/useHaptics';
import { useUISound } from '@/hooks/useUISound';

export interface SegmentedOption<T extends string> { id: T; label: string }

/**
 * Two to four short choices, one of them on: the system's segmented control (UISegmentedControl on iPhone, Material's on
 * Android, through @expo/ui), in the accent, with the select haptic and sound. More choices, or long names: MenuPicker.
 */
export function Segmented<T extends string>({ options, value, onChange, style }: {
    options: SegmentedOption<T>[];
    value: T | undefined;
    onChange: (id: T) => void;
    style?: StyleProp<ViewStyle>;
}) {
    const { theme } = useTheme();
    const { primary } = useAccentGradient();
    const { selectionFeedback } = useHaptics();
    const sound = useUISound('select');
    const index = options.findIndex(option => option.id === value);
    return (
        <SegmentedControl
            values={options.map(option => option.label)}
            selectedIndex={index}
            tintColor={primary}
            appearance={theme === 'light' ? 'light' : 'dark'}
            onChange={event => {
                const next = options[event.nativeEvent.selectedSegmentIndex];
                if (!next || next.id === value) return;
                selectionFeedback(); sound(); onChange(next.id);
            }}
            style={[{ height: 32 }, style]}
        />
    );
}
