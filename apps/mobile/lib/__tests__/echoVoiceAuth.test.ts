import { bearerToken, signedInUser } from '../../../../supabase/functions/echo-voice/auth';

/** Audit #9: echo-voice serves signed-in users only; the public anon key alone is refused. */
describe('who may ask echo-voice', () => {
    const userFor = async (token: string) => (token === 'user-token' ? { id: 'u1' } : null);

    it('a signed-in user’s token is that user', async () => {
        expect(await signedInUser('Bearer user-token', userFor)).toBe('u1');
    });
    it('the anon key (a token that is nobody’s), no header, or a malformed one is refused', async () => {
        expect(await signedInUser('Bearer anon-key-jwt', userFor)).toBeNull();
        expect(await signedInUser(null, userFor)).toBeNull();
        expect(await signedInUser('Basic abc', userFor)).toBeNull();
        expect(bearerToken('Bearer ')).toBeNull();
    });
    it('an Auth failure is a refusal, never a pass', async () => {
        expect(await signedInUser('Bearer user-token', async () => { throw new Error('auth down'); })).toBeNull();
    });
});
