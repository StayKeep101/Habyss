/**
 * The app's icon names (Ionicons, components/ui/AppIcon.tsx) as SF Symbols, for what iOS draws itself: native menus,
 * buttons and the tab bar, and AppIcon on iPhone. One table, so an icon reads the same in a native menu as on the page.
 * An icon not here has no SF Symbol yet: callers fall back to the Ionicons glyph.
 *
 * Outline names ("book-outline") and filled ones ("book") meet one symbol: outline is the symbol, filled its ".fill".
 */
const BASE: Record<string, string> = {
    'add': 'plus', 'add-circle': 'plus.circle', 'airplane': 'airplane', 'alarm': 'alarm', 'albums': 'rectangle.stack',
    'alert-circle': 'exclamationmark.circle', 'analytics': 'chart.xyaxis.line', 'apps': 'square.grid.2x2', 'archive': 'archivebox',
    'arrow-back': 'arrow.left', 'arrow-down': 'arrow.down', 'arrow-down-circle': 'arrow.down.circle', 'arrow-forward': 'arrow.right',
    'arrow-undo': 'arrow.uturn.backward', 'arrow-up': 'arrow.up', 'at': 'at', 'balloon': 'balloon', 'ban': 'nosign',
    'barbell': 'dumbbell', 'battery-half': 'battery.50percent', 'bed': 'bed.double', 'bicycle': 'bicycle', 'book': 'book',
    'bookmark': 'bookmark', 'briefcase': 'briefcase', 'brush': 'paintbrush', 'bulb': 'lightbulb', 'cafe': 'cup.and.saucer',
    'calendar': 'calendar', 'calendar-number': 'calendar.badge.clock', 'camera': 'camera', 'camera-reverse': 'arrow.triangle.2.circlepath.camera',
    'car': 'car', 'chatbubble': 'bubble.left', 'chatbubble-ellipses': 'ellipsis.bubble', 'chatbubbles': 'bubble.left.and.bubble.right',
    'checkbox': 'checkmark.square', 'checkmark': 'checkmark', 'checkmark-circle': 'checkmark.circle', 'checkmark-done': 'checkmark.circle.badge.checkmark',
    'chevron-back': 'chevron.left', 'chevron-down': 'chevron.down', 'chevron-forward': 'chevron.right', 'chevron-up': 'chevron.up',
    'circle': 'circle', 'close': 'xmark', 'close-circle': 'xmark.circle', 'cloud': 'cloud', 'cloud-download': 'icloud.and.arrow.down',
    'cloud-offline': 'icloud.slash', 'cloud-upload': 'icloud.and.arrow.up', 'code-slash': 'chevron.left.forwardslash.chevron.right',
    'color-palette': 'paintpalette', 'construct': 'hammer', 'copy': 'doc.on.doc', 'create': 'square.and.pencil', 'desktop': 'desktopcomputer',
    'diamond': 'diamond', 'document-text': 'doc.text', 'download': 'arrow.down.to.line', 'ellipse': 'circle', 'ellipsis-horizontal': 'ellipsis',
    'extension-puzzle': 'puzzlepiece.extension', 'eye': 'eye', 'filter': 'line.3.horizontal.decrease', 'finger-print': 'touchid',
    'fitness': 'figure.run', 'flag': 'flag', 'flame': 'flame', 'flash': 'bolt', 'game-controller': 'gamecontroller', 'gift': 'gift',
    'grid': 'square.grid.3x3', 'hand-left': 'hand.raised', 'hand-right': 'hand.point.right', 'happy': 'face.smiling',
    'hardware-chip': 'cpu', 'headset': 'headphones', 'heart': 'heart', 'help': 'questionmark', 'help-buoy': 'lifepreserver',
    'home': 'house', 'hourglass': 'hourglass', 'image': 'photo', 'information-circle': 'info.circle', 'journal': 'book.closed',
    'key': 'key', 'keypad': 'circle.grid.3x3', 'language': 'globe', 'layers': 'square.3.layers.3d', 'leaf': 'leaf', 'library': 'books.vertical',
    'link': 'link', 'list': 'list.bullet', 'location': 'location', 'lock-closed': 'lock', 'lock-open': 'lock.open', 'log-out': 'rectangle.portrait.and.arrow.right',
    'mail': 'envelope', 'map': 'map', 'megaphone': 'megaphone', 'mic': 'mic', 'moon': 'moon', 'musical-notes': 'music.note',
    'navigate': 'location.north', 'newspaper': 'newspaper', 'notifications': 'bell', 'notifications-off': 'bell.slash', 'partly-sunny': 'cloud.sun',
    'pencil': 'pencil', 'people': 'person.2', 'person': 'person', 'person-add': 'person.badge.plus', 'person-circle': 'person.crop.circle',
    'person-remove': 'person.badge.minus', 'phone-portrait': 'iphone', 'play': 'play', 'play-forward': 'forward', 'play-skip-forward': 'forward.end',
    'pulse': 'waveform.path.ecg', 'radio': 'dot.radiowaves.left.and.right', 'refresh': 'arrow.clockwise', 'remove': 'minus', 'remove-circle': 'minus.circle',
    'reorder-three': 'line.3.horizontal', 'repeat': 'repeat', 'restaurant': 'fork.knife', 'rocket': 'airplane.departure', 'scan': 'viewfinder',
    'school': 'graduationcap', 'search': 'magnifyingglass', 'settings': 'gearshape', 'share': 'square.and.arrow.up', 'share-social': 'square.and.arrow.up',
    'shield-checkmark': 'checkmark.shield', 'shuffle': 'shuffle', 'skull': 'exclamationmark.triangle', 'snow': 'snowflake', 'sparkles': 'sparkles',
    'speedometer': 'gauge.with.dots.needle.67percent', 'star': 'star', 'stats-chart': 'chart.bar', 'stop-circle': 'stop.circle', 'sunny': 'sun.max',
    'swap-vertical': 'arrow.up.arrow.down', 'sync': 'arrow.triangle.2.circlepath', 'text': 'textformat', 'thumbs-down': 'hand.thumbsdown',
    'thumbs-up': 'hand.thumbsup', 'time': 'clock', 'timer': 'timer', 'trash': 'trash', 'trending-up': 'chart.line.uptrend.xyaxis', 'trophy': 'trophy',
    'unlock': 'lock.open', 'volume-high': 'speaker.wave.3', 'walk': 'figure.walk', 'warning': 'exclamationmark.triangle', 'watch': 'applewatch',
};

/** Symbols that have a ".fill" form; the rest are drawn the same filled or not. */
const NO_FILL = new Set(['plus', 'xmark', 'checkmark', 'chevron.left', 'chevron.right', 'chevron.up', 'chevron.down', 'minus', 'ellipsis',
    'arrow.left', 'arrow.right', 'arrow.up', 'arrow.down', 'arrow.uturn.backward', 'arrow.clockwise', 'arrow.triangle.2.circlepath', 'repeat',
    'shuffle', 'line.3.horizontal', 'line.3.horizontal.decrease', 'list.bullet', 'at', 'magnifyingglass', 'link', 'pencil', 'textformat', 'sparkles',
    'iphone', 'desktopcomputer', 'applewatch', 'cpu', 'touchid', 'globe', 'nosign', 'questionmark', 'viewfinder', 'arrow.up.arrow.down',
    'chart.xyaxis.line', 'chart.line.uptrend.xyaxis', 'dumbbell', 'figure.run', 'figure.walk', 'fork.knife', 'airplane', 'airplane.departure',
    'hourglass', 'timer', 'arrow.down.to.line', 'chevron.left.forwardslash.chevron.right', 'waveform.path.ecg', 'dot.radiowaves.left.and.right',
    'gauge.with.dots.needle.67percent', 'bicycle', 'music.note', 'snowflake', 'books.vertical', 'square.3.layers.3d', 'arrow.triangle.2.circlepath.camera']);

/** The SF Symbol for an app icon name, or undefined when there is none yet. */
export function sfSymbolFor(name: string | undefined): string | undefined {
    if (!name) return undefined;
    const outline = name.endsWith('-outline');
    const base = BASE[name.replace(/-(outline|sharp)$/, '')];
    if (!base) return undefined;
    // An Ionicons name without "-outline" is its filled glyph.
    return outline || NO_FILL.has(base) ? base : `${base}.fill`;
}
