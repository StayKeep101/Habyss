import { sfSymbolFor } from '../sfSymbols';

describe('an app icon as an SF Symbol', () => {
    it('outline is the symbol, filled its .fill', () => {
        expect(sfSymbolFor('trash-outline')).toBe('trash');
        expect(sfSymbolFor('trash')).toBe('trash.fill');
        expect(sfSymbolFor('people')).toBe('person.2.fill');
    });
    it('a symbol with no filled form stays as it is', () => {
        expect(sfSymbolFor('add')).toBe('plus');
        expect(sfSymbolFor('close')).toBe('xmark');
        expect(sfSymbolFor('ellipsis-horizontal')).toBe('ellipsis');
    });
    it('says when there is none, so the Ionicons glyph is drawn instead', () => {
        expect(sfSymbolFor('logo-youtube')).toBeUndefined();
        expect(sfSymbolFor(undefined)).toBeUndefined();
    });
});
