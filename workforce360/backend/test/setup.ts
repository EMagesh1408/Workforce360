process.env.JWT_SECRET ??= 'test-only-secret-that-is-long-enough-123456';
// Dummy Mongo settings: the guard tests never reach the database, but a value
// must exist so nothing tries to dial a real cluster during the run.
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/workforce360-test';
