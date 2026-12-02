import React, { useImperativeHandle, useRef } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { MenuView, type MenuComponentRef } from '@expo/ui/community/menu';
import { AppIcon, type IconName } from '@/components/ui/AppIcon';
import { MatteSurface } from '@/components/ui/MatteSurface';
import { useTheme } from '@/context/ThemeContext';
import { Colors } from '@/theme/colors';
import { Control } from '@/theme/designSystem';
import { useHaptics } from '@/hooks/useHaptics';
import { sfSymbolFor } from '@/lib/sfSymbols';
import type { MorphMenuHandle, MorphMenuItem } from './MorphMenu';

export type { MorphMenuHandle, MorphMenuItem } from './MorphMenu';

/**
 * On iPhone, the "⋯" button opens the system's menu (UIMenu, through @expo/ui): it grows out of the button, blurs what
 * is behind it, and an option runs once it has closed. The button stays the app's matte disc. Same props as the drawn
 * menu (MorphMenu.tsx, kept for other platforms); `menuRef.open()` opens it from elsewhere.
 */
export function MorphMenu({ items, title, label = 'More options', diameter = Control.hitTarget, style, icon = 'ellipsis-horizontal', iconColor, menuRef }: {
    icon?: IconName;
    iconColor?: string;
    menuRef?: React.Ref<MorphMenuHandle>;
    pageHeight?: number;
    items: MorphMenuItem[];
    title?: string;
    titleIcon?: IconName;
    label?: string;
    diameter?: number;
    style?: StyleProp<ViewStyle>;
}) {
    const { theme } = useTheme();
    const colors = Colors[theme];
    const { lightFeedback, selectionFeedback } = useHaptics();
    const menu = useRef<MenuComponentRef>(null);
    useImperativeHandle(menuRef, () => ({ open: () => menu.current?.show() }));
    return (
        <MenuView ref={menu} title={title} style={style}
            colorScheme={theme === 'light' ? 'light' : 'dark'}
            onOpenMenu={lightFeedback}
            actions={items.map((item, index) => ({
                id: String(index), title: item.label, image: sfSymbolFor(item.icon) as never,
                attributes: item.destructive ? { destructive: true } : undefined,
            }))}
            onPressAction={event => { const item = items[Number(event.nativeEvent.event)]; if (!item) return; selectionFeedback(); item.onPress(); }}>
            <View accessible accessibilityRole="button" accessibilityLabel={label}>
                <MatteSurface radius={diameter / 2} level="control" style={{ width: diameter, height: diameter, alignItems: 'center', justifyContent: 'center' }}>
                    <AppIcon name={icon} size={Control.icon} color={iconColor ?? colors.textPrimary} />
                </MatteSurface>
            </View>
        </MenuView>
    );
}
