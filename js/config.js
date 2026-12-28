window.SUPABASE_URL = 'https://ahiwvrqmwrcgxmavksys.supabase.co';
window.SUPABASE_ANON_KEY = 'sb_publishable_ZkE4mxQMrbtnf6bvqoDqzQ_-LnuHbiA';

if (!window.supabase) {
    console.error('Supabase JS kütüphanesi yüklenemedi.');
}

window.sb = window.supabase.createClient(
    window.SUPABASE_URL,
    window.SUPABASE_ANON_KEY
);
