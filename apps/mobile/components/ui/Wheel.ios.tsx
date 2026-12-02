import React from 'react';
import { View, type TextStyle, type ViewStyle } from 'react-native';
import { Host, Picker } from '@expo/ui';
import { useHaptics } from '@/hooks/useHaptics';

// Defined here as in Wheel.tsx: on iPhone './Wheel' is this file, so it cannot borrow them from there.
/** The height of one row; screens size around it. */
export const WHEEL_ROW = 44;
export interface WheelOption<T> {
    id: T;
    label: string;
}

/**
 * On iPhone, a wheel is the system's own (a SwiftUI wheel picker, through @expo/ui): its band, its momentum, its
 * clicks, VoiceOver's adjustable control. Same props as the drawn wheel (Wheel.tsx, kept for other platforms): a value
 * it does not have shows the first row, and choosing the row already chosen reports nothing.
 */
export function Wheel<T extends string | number>({ options, value, onChange, visible = 3, testID, rowHeight = WHEEL_ROW }: {
    options: WheelOption<T>[];
    value: T;
    onChange: (id: T) => void;
    visible?: 3 | 5;
    style?: TextStyle;
    testID?: string;
    rowHeight?: number;
    band?: boolean;
}) {
    const { selectionFeedback } = useHaptics();
    const shown = options.some(option => option.id === value) ? value : options[0]?.id;
    return (
        <View testID={testID} style={{ flex: 1, height: visible * rowHeight }}>
            <Host style={{ flex: 1 }}>
                <Picker<T> appearance="wheel" selectedValue={shown as T}
                    onValueChange={next => { if (next === shown) return; selectionFeedback(); onChange(next); }}>
                    {options.map(option => <Picker.Item key={String(option.id)} label={option.label} value={option.id} />)}
                </Picker>
            </Host>
        </View>
    );
}

/** The system wheel draws its own band: nothing to add. */
export function WheelBand(_props: { rowHeight?: number; visible?: 3 | 5; style?: ViewStyle }) {
    return null;
}
