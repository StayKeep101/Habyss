import React from 'react';
import { Host, Picker } from '@expo/ui';
import { useHaptics } from '@/hooks/useHaptics';
import { useUISound } from '@/hooks/useUISound';

/**
 * One choice of many (more than Segmented holds, or long names): the system's pop-up menu (a SwiftUI Picker in its menu
 * style on iPhone, Material's on Android, through @expo/ui). It shows what is chosen; a tap opens the list.
 */
export function MenuPicker<T extends string>({ options, value, onChange }: {
    options: { id: T; label: string }[];
    value: T | undefined;
    onChange: (id: T) => void;
}) {
    const { selectionFeedback } = useHaptics();
    const sound = useUISound('select');
    return (
        <Host matchContents>
            <Picker<string> appearance="menu" selectedValue={value ?? ''}
                onValueChange={next => { if (next === value) return; selectionFeedback(); sound(); onChange(next as T); }}>
                {options.map(option => <Picker.Item key={option.id} label={option.label} value={option.id} />)}
            </Picker>
        </Host>
    );
}
