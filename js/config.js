window.SUPABASE_URL = 'https://SENIN-PROJE-ADIN.supabase.co';
window.SUPABASE_ANON_KEY = 'SENIN-ANON-KEYIN';

if (!window.supabase) {
    console.error('Supabase JS kütüphanesi yüklenemedi.');
}

window.sb = window.supabase.createClient(
    window.SUPABASE_URL,
    window.SUPABASE_ANON_KEY
);
