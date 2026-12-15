import { config, supabaseConfigured } from './config.js';
import { app } from './app.js';

if (!supabaseConfigured) {
  console.error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set, so data routes will fail until they are. See README → Supabase setup.');
} else {
  console.log('Workforce360 connected to Supabase (Postgres).');
}
app.listen(config.port, () => console.log(`Workforce360 API listening on port ${config.port}`));
