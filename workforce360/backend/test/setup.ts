process.env.JWT_SECRET ??= 'test-only-secret-that-is-long-enough-123456';
// Dummy Supabase settings: the guard tests never reach the database, but the client
// must be constructible if a code path touches it.
process.env.SUPABASE_URL ??= 'https://test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'test-service-role-key';
