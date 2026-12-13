// Permite sobreescribir Supabase con variables de entorno en Vercel:
//   SUPABASE_URL, SUPABASE_KEY  (si no existen, se usa lo que ya está en environment.ts)
import { writeFileSync } from 'node:fs';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_KEY;

if (url && key) {
  writeFileSync(
    'src/environments/environment.ts',
    `export const environment = {\n  supabaseUrl: ${JSON.stringify(url)},\n  supabaseKey: ${JSON.stringify(key)},\n  vapidPublicKey: ${JSON.stringify(process.env.VAPID_PUBLIC_KEY ?? '')},\n};\n`,
  );
  console.log('environment.ts generado desde variables de entorno');
} else {
  console.log('Sin SUPABASE_URL/SUPABASE_KEY: se usa environment.ts tal cual');
}
