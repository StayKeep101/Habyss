import React from 'react';
import { Platform, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { MatteSurface } from './MatteSurface';

/** Whether this phone draws Liquid Glass (iOS 26 and later): read once. */
const GLASS = Platform.OS === 'ios' && (() => {
    try { return (require('expo-glass-effect') as typeof import('expo-glass-effect')).isLiquidGlassAvailable(); } catch { return false; }
})();

/**
 * The surface of a button: Apple's Liquid Glass where the phone has it (expo-glass-effect: it reacts to the touch and
 * takes the colour of what is behind it), the app's matte surface elsewhere (MatteSurface). `tint` colours the glass,
 * as the system's prominent buttons are (the one main action of a page).
 */
export function GlassSurface({ radius, tint, style, children }: {
    radius: number;
    tint?: string;
    style?: StyleProp<ViewStyle>;
    children?: React.ReactNode;
}) {
    if (!GLASS) return <MatteSurface radius={radius} level="control" tint={tint} style={style}>{children}</MatteSurface>;
    const { GlassView } = require('expo-glass-effect') as typeof import('expo-glass-effect');
    return (
        <GlassView glassEffectStyle="regular" isInteractive tintColor={tint} style={[styles.clip, { borderRadius: radius }, style]}>
            {children}
        </GlassView>
    );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });
