import React from 'react';
import { View } from 'react-native';
import { Host, Switch } from '@expo/ui';
import { accessibilityLabel as label, tint } from '@expo/ui/swift-ui/modifiers';
import { useAccentGradient } from '@/context/AccentContext';
import type { AppSwitchProps } from './AppSwitch';

export type { AppSwitchProps } from './AppSwitch';

/**
 * The one switch in the app, on iPhone: SwiftUI's own (through @expo/ui), in the accent. The system sizes it, so the
 * iOS 26 switch sits right in its row (React Native's switch was laid out at the old size, which is why
 * AppSwitch.tsx draws one; it stays for other platforms). Without onValueChange it only shows the state and the row
 * around it takes the touch (Toggle.tsx).
 */
export function AppSwitch({ value = false, onValueChange, disabled, accessibilityLabel, style }: AppSwitchProps) {
    const { primary } = useAccentGradient();
    const modifiers = [tint(primary), ...(accessibilityLabel ? [label(accessibilityLabel)] : [])];
    return (
        <View style={style} pointerEvents={onValueChange ? 'auto' : 'none'}>
            <Host matchContents>
                <Switch value={value} disabled={disabled} onValueChange={next => onValueChange?.(next)} modifiers={modifiers} />
            </Host>
        </View>
    );
}
