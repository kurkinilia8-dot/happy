/* Happy uses an isolated table in the workshop Supabase project. */
window.HAPPY_SUPABASE_URL = 'https://gtssulmdjsiqqlvrqzgn.supabase.co';
window.HAPPY_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_347L_SsuYtqYbcrMoXihUA_L1pSMdJB';
if (window.supabase?.createClient) {
  window.happySupabase = window.supabase.createClient(window.HAPPY_SUPABASE_URL, window.HAPPY_SUPABASE_PUBLISHABLE_KEY);
}
