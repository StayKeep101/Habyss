import React from 'react';
import { ActivityIndicator, StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { AppIcon as Ionicons } from '@/components/ui/AppIcon';
import { Colors } from '@/theme/colors';
import { useTheme } from '@/context/ThemeContext';
import { Control, Elevation, Radius, Spacing, Typography } from '@/theme/designSystem';
import { GlassSurface } from './GlassSurface';
import { useAccentGradient } from '@/context/AccentContext';
import { useUISound } from '@/hooks/useUISound';

/** The one button; `primary` for the one thing a page is for, `danger` for destructive words, `ghost` for words alone. */
type AppButtonVariant = 'default' | 'primary' | 'ghost' | 'danger';

interface AppButtonProps {
    label: string;
    onPress: () => void;
    variant?: AppButtonVariant;
    icon?: keyof typeof Ionicons.glyphMap;
    disabled?: boolean;
    loading?: boolean;
    style?: StyleProp<ViewStyle>;
    fullWidth?: boolean;
    accessibilityLabel?: string;
    /** Smaller, for a pair of choices inside a card (still 44 pt to tap): a pill, its words a size down. */
    compact?: boolean;
}

/**
 * The one button: Liquid Glass where the phone has it, matte elsewhere (GlassSurface). `primary` is for the single
 * action a page is for: the glass tinted in the accent, with its words in the accent's ink. `ghost` is just the
 * words; `danger` is matte with red words.
 */
export const AppButton: React.FC<AppButtonProps> = ({
    label, onPress, variant = 'default', icon, disabled = false, loading = false,
    style, fullWidth = true, accessibilityLabel, compact = false,
}) => {
    const tap = useUISound('tap');
    const { theme } = useTheme();
    const colors = Colors[theme] ?? Colors.abyss;
    const { buttonColors, buttonInk } = useAccentGradient();
    const foreground = variant === 'danger' ? colors.error : variant === 'primary' ? buttonInk : colors.textPrimary;
    const inner = (
        <>
            {loading ? <ActivityIndicator size="small" color={foreground} /> : icon ? <Ionicons filled name={icon} size={compact ? Control.icon - Spacing.xs : Control.icon} color={foreground} /> : null}
            <Text style={[Typography.button, styles.label, compact && styles.compactLabel, { color: foreground }]}>{label}</Text>
        </>
    );
    return (
        <TouchableOpacity
            onPress={() => { tap(); onPress(); }}
            activeOpacity={0.8}
            disabled={disabled || loading}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel ?? label}
            accessibilityState={{ disabled: disabled || loading, busy: loading }}
            style={[fullWidth && styles.fullWidth, style, (disabled || loading) && styles.disabled]}
        >
            {variant === 'ghost'
                ? <ViewRow compact={compact}>{inner}</ViewRow>
                : variant === 'primary'
                // The one main action: glass in the accent (the system's prominent button), matte in it where there is no glass.
                ? <GlassSurface radius={compact ? Radius.pill : Radius.control} tint={buttonColors[0]} style={[styles.button, compact && styles.compact]}>{inner}</GlassSurface>
                : <GlassSurface radius={compact ? Radius.pill : Radius.control} style={[styles.button, compact && styles.compact]}>{inner}</GlassSurface>}
        </TouchableOpacity>
    );
};

/** The words alone, laid out like a button. */
const ViewRow = ({ children, compact }: { children: React.ReactNode; compact?: boolean }) => <View style={[styles.button, compact && styles.compact]}>{children}</View>;

const styles = StyleSheet.create({
    fullWidth: { width: '100%' },
    button: {
        minHeight: Control.height, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    },
    label: { flexShrink: 1, textAlign: 'center' },
    primary: { borderRadius: Radius.control, overflow: 'hidden', ...Elevation.control },
    disabled: { opacity: 0.5 },
    compact: { minHeight: Control.hitTarget, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.lg },
    compactRound: { borderRadius: Radius.pill },
    compactLabel: { fontSize: Typography.body.fontSize },
});
