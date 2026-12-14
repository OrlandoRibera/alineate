// Edge Function "notify" (la llaman triggers vía pg_net):
// - asistencia: aviso al organizador cuando alguien confirma, duda o se baja
// - partido nuevo (type = 'match'): aviso a todos los miembros del equipo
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
    const body = await req.json();
    if (body.type === 'match') return Response.json(await newMatch(body.lineup_id, body.actor));
    const { lineup_id, player_id, status, actor } = body;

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
      body: `${lineup.title || 'Partido con amigos'} · ${going ?? 0} ${going === 1 ? 'confirmado' : 'confirmados'}`,
      url: `/partido/${lineup_id}`,
      tag: `lineup-${lineup_id}`,
    });

    return Response.json({ sent: await sendTo([lineup.owner_id], payload) });
  } catch (e) {
    console.error(e);
    return new Response('error', { status: 500 });
  }
});

/** Envía el aviso a todas las suscripciones de esos usuarios; borra las vencidas */
async function sendTo(userIds: string[], payload: string): Promise<number> {
  if (!userIds.length) return 0;
  const { data: subs } = await sb.from('push_subscriptions').select('endpoint,p256dh,auth').in('user_id', userIds);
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
  return sent;
}

/** Partido nuevo: avisa al dueño y a los miembros del equipo, menos a quien lo creó */
async function newMatch(lineupId: string, actor: string | null) {
  const { data: m } = await sb.from('lineups').select('owner_id,title,data,squad_id').eq('id', lineupId).maybeSingle();
  if (!m?.squad_id) return { skipped: true };
  const { data: members } = await sb.from('squad_members').select('user_id').eq('squad_id', m.squad_id);
  const to = [m.owner_id, ...(members ?? []).map((x) => x.user_id)].filter((u) => u && u !== actor);
  const when = whenText(m.data?.date);
  const place = m.data?.place ? ` · ${m.data.place}` : '';
  const payload = JSON.stringify({
    title: `📅 Nuevo partido: ${m.title || 'Partido'}`,
    body: `${when}${place} · ¿Vas? Confírmalo`.replace(/^ · /, ''),
    url: `/a/${lineupId}?rsvp=1`,
    actionUrl: `/a/${lineupId}?rsvp={action}`,
    actions: [
      { action: 'si', title: '✅ Voy' },
      { action: 'no', title: '❌ No voy' },
    ],
    tag: `match-${lineupId}`,
  });
  return { sent: await sendTo([...new Set(to)], payload) };
}

function whenText(v?: string): string {
  const m = v ? /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(v) : null;
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const day = d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
  return m[4] ? `${day}, ${m[4]}:${m[5]}` : day;
}
