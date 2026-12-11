# alineate ⚽

Alineaciones para jugar con amigos: perfiles de jugadores con foto y número, camisetas personalizables,
cancha de 5 a 11, modo "A vs B", sorteo al azar y exportación a imagen para mandar al chat.

- Angular 18 (standalone + signals, zoneless)
- Supabase: tabla `players` (permanente), `lineups` (se borran a los 7 días con pg_cron), bucket `fotos`
- Deploy: Vercel (config en `vercel.json`)

## Desarrollo
```bash
npm install
npm start
```

## Variables (opcional)
`src/environments/environment.ts` ya trae la URL y la clave *publishable* del proyecto.
Para usar otro proyecto define `SUPABASE_URL` y `SUPABASE_KEY` en Vercel.

## Seguridad
No hay login: cualquiera con el link puede crear/editar jugadores. Ideal para un grupo de amigos;
si se comparte en público conviene agregar Supabase Auth y ajustar las políticas RLS.
