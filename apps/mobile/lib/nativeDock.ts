import { Platform } from 'react-native';

/**
 * The system tab bar instead of the custom dock (components/TabBar/NativeTabLayout.tsx), a preview on iOS only:
 * on when the bundler starts with EXPO_PUBLIC_NATIVE_DOCK=1. Read once, when the app starts.
 */
export const NATIVE_DOCK = Platform.OS === 'ios' && process.env.EXPO_PUBLIC_NATIVE_DOCK === '1';
