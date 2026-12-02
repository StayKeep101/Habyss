import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { FriendsService } from '@/lib/friendsService';
import { on } from '@/lib/appEvents';

/**
 * How many things are waiting in Community, for the dot on its tab. Read again when anything social changes and when
 * the app comes back. Read by the dock, the one thing on screen whatever anybody is doing, so a notice shows the moment
 * it arrives (components/TabBar/GlassDock.tsx, and the system tab bar, NativeTabLayout.tsx).
 */
export function useUnreadSocial(): number {
    const [unread, setUnread] = useState(0);
    useEffect(() => {
        let alive = true;
        const check = () => {
            FriendsService.unreadCount()
                .then(count => { if (alive) setUnread(count); })
                .catch(() => undefined);
        };
        check();
        const stop = on('social_state_updated', check);
        const app = AppState.addEventListener('change', state => { if (state === 'active') check(); });
        return () => { alive = false; stop.remove(); app.remove(); };
    }, []);
    return unread;
}
