/**
 * Who is asking: only a signed-in Habyss user may spend Echo's Anthropic credits. The app sends the person's session
 * token (supabase.functions.invoke); the public anon key that ships in the app is a valid JWT too, but it belongs to
 * nobody, so Supabase Auth finds no user for it and the request is refused. Plain TypeScript, so it is tested with the
 * phone's tests (apps/mobile/lib/__tests__/echoVoiceAuth.test.ts).
 */
export const bearerToken = (header: string | null): string | null => {
    const match = /^Bearer\s+(\S+)\s*$/i.exec(header ?? '')
    return match ? match[1] : null
}

/** The signed-in user's id, or null: no token, or a token that is nobody's (the anon key), or one Auth rejects. */
export async function signedInUser(header: string | null, userFor: (token: string) => Promise<{ id: string } | null>): Promise<string | null> {
    const token = bearerToken(header)
    if (!token) return null
    const user = await userFor(token).catch(() => null)
    return user?.id ?? null
}
