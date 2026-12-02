import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AppIcon } from '@/components/ui/AppIcon';
import { Colors } from '@/theme/colors';
import { FontFamily, Spacing, UIStyles } from '@/theme/designSystem';
import { useTheme } from '@/context/ThemeContext';
import { useHaptics } from '@/hooks/useHaptics';
import { IconTile } from './IconTile';
import { VoidCard } from './VoidCard';
import { AppSwitch } from './AppSwitch';
import { Segmented } from './Segmented';
import { MenuPicker } from './MenuPicker';
import { useInSheet } from './inSheet';
import { matchesSearch } from '@/lib/settingsSearch';
import { useUISound } from '@/hooks/useUISound';

/** The words typed in the Settings search, if any: groups show only the rows they match. */
const SearchContext = React.createContext('');
export const SettingsSearch = SearchContext.Provider;

/**
 * Settings, the way iOS lays them out: groups of rows on a card, each row a
 * coloured icon tile, a name, and what it is set to. Readable without
 * reading — the tile says what it is, the right edge says what happens.
 */
/**
 * A group of rows under a title. `toggle` puts one switch for the whole group
 * at the title's right ("Meals ··· Flexible ⬤"), so a setting about every row
 * costs no row of its own.
 */
export function SettingsGroup({ title, toggle, children }: {
    title?: string;
    toggle?: { label: string; value: boolean; onChange: (value: boolean) => void };
    children: React.ReactNode;
}) {
    const { theme } = useTheme();
    const colors = Colors[theme] ?? Colors.abyss;
    const query = React.useContext(SearchContext);
    const { selectionFeedback } = useHaptics();
    const sound = useUISound('select');
    const all = React.Children.toArray(children).filter(Boolean);
    // Searching: a group whose title matches keeps every row; otherwise only the rows whose words match.
    const rows = !query.trim() || matchesSearch(query, title) ? all : all.filter(row => {
        const props = React.isValidElement(row) ? (row.props as { label?: unknown; value?: unknown; keywords?: unknown }) : null;
        return typeof props?.label === 'string' && matchesSearch(query, props.label, typeof props.value === 'string' ? props.value : undefined, typeof props.keywords === 'string' ? props.keywords : undefined);
    });
    if (!rows.length) return null;
    // In a sheet the sheet is the surface: the rows sit on it, no card of their own.
    const inSheet = useInSheet();
    const Surface = inSheet ? View : VoidCard;
    return (
        <View style={styles.group}>
            {title && toggle ? (
                // Its switch lines up with the rows' switches below it.
                <View style={[styles.header, { paddingRight: (inSheet ? styles.flat : styles.card).paddingHorizontal }]}>
                    <Text accessibilityRole="header" style={[styles.title, styles.headerTitle, { color: colors.textPrimary }]}>{title}</Text>
                    <Text style={[styles.value, { color: colors.textSecondary }]}>{toggle.label}</Text>
                    <AppSwitch value={toggle.value} accessibilityLabel={`${title}: ${toggle.label}`}
                        onValueChange={next => { selectionFeedback(); sound(); toggle.onChange(next); }} />
                </View>
            ) : title ? <Text accessibilityRole="header" style={[styles.title, inSheet && styles.titleInSheet, { color: colors.textPrimary }]}>{title}</Text> : null}
            <Surface style={inSheet ? styles.flat : styles.card}>
                {rows.map((row, index) => (
                    <View key={index}>
                        {index > 0 ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
                        {row}
                    </View>
                ))}
            </Surface>
        </View>
    );
}

export function SettingsRow({ icon, color, label, value, onPress, toggle, onToggle, choices, chosen, onChoose, destructive, disabled }: {
    icon: string;
    /** Other words people might search for this row by (the Settings search). */
    keywords?: string;
    /** The tile's colour. */
    color: string;
    label: string;
    /** What it is set to, shown before the arrow. */
    value?: string;
    onPress?: () => void;
    /** A switch instead of an arrow. */
    toggle?: boolean;
    onToggle?: (value: boolean) => void;
    /** A small inline choice instead of an arrow: "3 | 5", "Light | Dark". */
    choices?: { id: string; label: string }[];
    chosen?: string;
    onChoose?: (id: string) => void;
    destructive?: boolean;
    disabled?: boolean;
}) {
    const { theme } = useTheme();
    const colors = Colors[theme] ?? Colors.abyss;
    const { selectionFeedback } = useHaptics();
    const sound = useUISound('select');
    const isSwitch = toggle !== undefined;
    // A few short choices: the system's segmented control. Many, or long names: the system's pop-up menu.
    const asMenu = !!choices && (choices.length > 4 || choices.some(choice => choice.label.length > 12));
    // Beside the name when they fit there (each segment as wide as its word); else on their own line under it.
    const segmentsWidth = choices ? choices.reduce((sum, choice) => sum + Math.max(56, choice.label.length * 9 + 28), 0) : 0;
    const stacked = !!choices && !asMenu && segmentsWidth > 200;
    const pills = !choices ? null : asMenu ? (
        <MenuPicker options={choices} value={chosen} onChange={id => onChoose?.(id)} />
    ) : (
        <Segmented options={choices} value={chosen} onChange={id => onChoose?.(id)} 
            style={stacked ? styles.segmentedWide : { width: segmentsWidth }} />
    );
    if (stacked) {
        return (
            <View style={[styles.stack, disabled && styles.disabled]}>
                <View style={styles.stackHead}>
                    <IconTile icon={icon} color={color} size={30} shape="square" />
                    <Text numberOfLines={2} style={[styles.label, { color: destructive ? colors.error : colors.textPrimary }]}>{label}</Text>
                </View>
                <View style={styles.stackChoices}>{pills}</View>
            </View>
        );
    }
    const content = (
        <>
            <IconTile icon={icon} color={color} size={30} shape="square" />
            <Text numberOfLines={2} style={[styles.label, { color: destructive ? colors.error : colors.textPrimary }]}>{label}</Text>
            {isSwitch ? (
                <>
                {/* A switch that also opens a page (onPress): what it is set to, and the way in, while it is on. */}
                {onPress && toggle ? (
                    <>
                        {value ? <Text numberOfLines={1} style={[styles.value, { color: colors.textTertiary }]}>{value}</Text> : null}
                        <AppIcon name="chevron-forward" size={16} color={colors.textTertiary} />
                    </>
                ) : null}
                <AppSwitch value={toggle} disabled={disabled} onValueChange={next => { selectionFeedback(); sound(); onToggle?.(next); }} />
                </>
            ) : choices ? (
                pills
            ) : (
                <>
                    {value ? <Text numberOfLines={1} style={[styles.value, { color: colors.textTertiary }]}>{value}</Text> : null}
                    {onPress ? <AppIcon name="chevron-forward" size={16} color={colors.textTertiary} /> : null}
                </>
            )}
        </>
    );
    // A switch row opens its page only while it is on; off, it is just the switch.
    if ((isSwitch && !(onPress && toggle)) || choices || !onPress) return <View style={[styles.row, disabled && styles.disabled]}>{content}</View>;
    return (
        // A static style, not a function of `pressed`: a Pressable whose style is
        // a function does not lay out as a row on this React Native, which
        // stacked the icon, the name and the arrow on top of each other.
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} disabled={disabled}
            activeOpacity={0.6} onPress={() => { selectionFeedback(); sound('tap'); onPress(); }} style={[styles.row, disabled && styles.disabled]}>
            {content}
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    // A title sits closer to its own rows than to the group above (HIG layout: group by negative space).
    group: { gap: Spacing.sm },
    title: { ...UIStyles.sectionTitle, marginBottom: 0 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    headerTitle: { flex: 1 },
    /** Rows straight on a sheet, lined up with its title. */
    flat: { paddingHorizontal: 18 },
    // In a sheet the rows sit on its own edge (flat): the title lines up with them, a step below what is above it.
    titleInSheet: { paddingHorizontal: 18, marginTop: 12 },
    card: { paddingHorizontal: 14 },
    divider: { height: StyleSheet.hairlineWidth, marginLeft: 42 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingVertical: 8 },
    disabled: { opacity: 0.5 },
    label: { flex: 1, fontSize: 15, fontFamily: FontFamily.medium },
    value: { maxWidth: '45%', fontSize: 14, fontFamily: FontFamily.regular },
    stack: { gap: 10, paddingVertical: 12 },
    stackHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    stackChoices: { paddingLeft: 42 },
    segmentedWide: { alignSelf: 'stretch' },
});
