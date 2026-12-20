import { config, mongoConfigured } from './config.js';
import { connectDB } from './db.js';
import { ensureFirstAdmin } from './bootstrap.js';
import { app } from './app.js';

if (!mongoConfigured) {
  console.error('MONGODB_URI is not set, so data routes will fail until it is. See README → MongoDB setup.');
} else {
  // One pooled connection for the process; db.ts reuses it on every query.
  void connectDB().then(() => ensureFirstAdmin()).catch((err: Error) => console.error('MongoDB connection failed:', err.message));
}
app.listen(config.port, () => console.log(`Workforce360 API listening on port ${config.port}`));
