import React, { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Host } from '@expo/ui';
import { BottomSheet, RNHostView } from '@expo/ui/swift-ui';
import { presentationDetents, presentationDragIndicator } from '@expo/ui/swift-ui/modifiers';
import { Colors } from '@/theme/colors';
import { FontFamily } from '@/theme/designSystem';
import { ms, s, vs } from '@/theme/scale';
import { useTheme } from '@/context/ThemeContext';
import { useUISound } from '@/hooks/useUISound';
import { InSheet } from './inSheet';

/**
 * On iPhone, a sheet is the system's own (a SwiftUI sheet, through @expo/ui): it rises with the system's spring, sits
 * on glass (iOS 26), has its grabber, and closes the ways iOS sheets close: drag it down, tap above it, VoiceOver's
 * escape. Only as tall as what is in it; a scrolling one opens at half the screen and pulls up to full. The keyboard
 * is the system's business too. Same props as the drawn sheet (VoidSheet.tsx, kept for other platforms); what it holds
 * (title, caption, body, footer) is ours, inside it.
 */
export const VoidSheet: React.FC<{
    visible: boolean;
    onClose: () => void;
    title: string;
    caption?: string;
    children: React.ReactNode;
    footer?: React.ReactNode;
    accessory?: React.ReactNode;
    maxShare?: number;
    scrollable?: boolean;
}> = ({ visible, onClose, title, caption, children, footer, accessory, maxShare = 0.68, scrollable = false }) => {
    const { theme } = useTheme();
    const colors = Colors[theme];
    const { height } = useWindowDimensions();
    const appear = useUISound('open');
    // The system says when it was dismissed by a drag; onClose runs once, for that or for the page closing it.
    const shown = useRef(visible);
    useEffect(() => { if (visible && !shown.current) appear(); shown.current = visible; }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps -- the sound plays as it opens

    const body = (
        <View style={[styles.panel, scrollable ? styles.fill : { maxHeight: height * maxShare }]}>
            <View style={styles.head}>
                <View style={styles.headText}>
                    <Text numberOfLines={1} accessibilityRole="header" style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
                    {caption ? <Text numberOfLines={1} style={[styles.caption, { color: colors.textTertiary }]}>{caption}</Text> : null}
                </View>
                {accessory}
            </View>
            {/* Inside a sheet, a settings group draws no card of its own (InSheet). */}
            <InSheet.Provider value>
                {scrollable ? (
                    <ScrollView style={styles.fill} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                        {children}
                    </ScrollView>
                ) : children}
            </InSheet.Provider>
            {footer}
        </View>
    );

    return (
        <Host style={styles.anchor} pointerEvents="none" colorScheme={theme === 'light' ? 'light' : 'dark'}>
            <BottomSheet
                isPresented={visible}
                onIsPresentedChange={presented => { if (!presented && visible) onClose(); }}
                fitToContents={!scrollable}
                modifiers={[presentationDragIndicator('visible'), ...(scrollable ? [presentationDetents(['medium', 'large'])] : [])]}>
                <RNHostView matchContents={scrollable ? false : { vertical: true }}>{body}</RNHostView>
            </BottomSheet>
        </Host>
    );
};

const styles = StyleSheet.create({
    anchor: { position: 'absolute' },
    // The system sheet floats clear of the home indicator itself (iOS 26): only a small gap under the last row.
    panel: { paddingTop: vs(20), paddingBottom: vs(16) },
    fill: { flex: 1 },
    head: { flexDirection: 'row', alignItems: 'center', gap: s(12), paddingHorizontal: s(18), paddingBottom: vs(12) },
    headText: { flex: 1 },
    title: { fontSize: ms(20), fontFamily: FontFamily.bold },
    caption: { fontSize: ms(12), fontFamily: FontFamily.regular, marginTop: vs(1) },
    scrollContent: { paddingHorizontal: s(18), paddingBottom: vs(12) },
});
