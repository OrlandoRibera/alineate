// Edge Function "notify": la llama el trigger de public.availability (vía pg_net)
// y manda un aviso push al organizador cuando alguien confirma, duda o se baja.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

interface Config {
  pub: string;
  priv: string;
  hook: string;
}
let config: Config | null = null;

async function getConfig(): Promise<Config> {
  if (config) return config;
  const { data, error } = await sb.rpc('get_push_config');
  if (error) throw error;
  config = data as Config;
  webpush.setVapidDetails('https://alineate.vercel.app', config.pub, config.priv);
  return config;
}

const TEXT: Record<string, (n: string) => string> = {
  si: (n) => `${n} confirmó ✅`,
  duda: (n) => `${n} está en duda ❔`,
  no: (n) => `${n} se bajó ❌`,
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok');
  try {
    const cfg = await getConfig();
    if (!cfg.hook || req.headers.get('x-hook-secret') !== cfg.hook) {
      return new Response('forbidden', { status: 403 });
    }
    const { lineup_id, player_id, status, actor } = await req.json();

    const { data: lineup } = await sb.from('lineups').select('owner_id,title,data').eq('id', lineup_id).maybeSingle();
    // no se avisa al organizador de sus propios cambios
    if (!lineup || lineup.owner_id === actor) return Response.json({ skipped: true });

    const p = lineup.data?.snap?.[player_id];
    const name = p?.nickname || p?.name || 'Alguien';
    const { count: going } = await sb
      .from('availability')
      .select('*', { count: 'exact', head: true })
      .eq('lineup_id', lineup_id)
      .eq('status', 'si');

    const payload = JSON.stringify({
      title: (TEXT[status] ?? TEXT.duda)(name),
      body: `${lineup.title || 'Partido con amigos'} · ${going ?? 0} confirmados`,
      url: `/editar/${lineup_id}`,
      tag: `lineup-${lineup_id}`,
    });

    const { data: subs } = await sb.from('push_subscriptions').select('endpoint,p256dh,auth').eq('user_id', lineup.owner_id);
    let sent = 0;
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 12 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        // suscripción vencida o desinstalada: se borra
        if (code === 404 || code === 410) await sb.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
        else console.error('push error', code, (e as Error).message);
      }
    }
    return Response.json({ sent });
  } catch (e) {
    console.error(e);
    return new Response('error', { status: 500 });
  }
});
