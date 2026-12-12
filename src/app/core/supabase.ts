import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

/** Cliente único de Supabase. null = modo demo (sin backend, datos en este dispositivo) */
export const supabase: SupabaseClient | null =
  environment.supabaseUrl && environment.supabaseKey
    ? createClient(environment.supabaseUrl, environment.supabaseKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
      })
    : null;
