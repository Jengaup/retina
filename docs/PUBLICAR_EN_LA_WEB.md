# Ver la demo en la web (sin instalar nada)

La aplicación necesita dos servicios en la nube, y los dos tienen plan gratuito:

- **Supabase**: base de datos, inicio de sesión y almacenamiento de imágenes.
- **Vercel**: publica la aplicación y te da un enlace web.

Todo se hace desde el navegador. Tarda unos 15 minutos.

> Es una demostración con datos ficticios. No uses pacientes reales.

## Paso 1. Crear la base de datos en Supabase

1. Entra a https://supabase.com y crea una cuenta (puedes usar la de GitHub).
2. Pulsa **New project**. Ponle un nombre (por ejemplo `retinarural-demo`), escribe una contraseña para la base de datos y elige la región **East US**. Espera uno o dos minutos a que termine.
3. En el menú de la izquierda abre **SQL Editor** y pulsa **New query**.
4. En GitHub, abre el archivo [`supabase/setup-completo.sql`](../supabase/setup-completo.sql), pulsa el botón **Copy raw file** y pégalo completo en el editor.
5. Pulsa **Run**. Debe terminar con "Success". Hazlo **una sola vez**.

Esto crea las tablas, la seguridad por organización, el bucket privado de imágenes y los usuarios y pacientes ficticios.

## Paso 2. Copiar las claves de Supabase

En **Project Settings → API Keys** (o **Data API**) busca y copia:

- **Project URL** (algo como `https://abcd1234.supabase.co`)
- **Publishable key** (o `anon` `public`)
- **Secret key** (o `service_role`). Esta es privada: no la compartas ni la pongas en el código.

## Paso 3. Publicar en Vercel

1. Entra a https://vercel.com con tu cuenta de GitHub.
2. Pulsa **Add New → Project** y elige el repositorio `retina`.
3. Antes de pulsar Deploy, abre **Environment Variables** y añade:

| Nombre | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL del paso 2 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key (o anon) |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key (o service_role) |
| `NEXT_PUBLIC_DEMO_MODE` | `true` |
| `RETINAL_AI_PROVIDER` | `mock` |

4. Si el código está en otra rama que no es `main`, en **Settings → Git** escoge esa rama como *Production Branch*, o une la rama a `main` en GitHub.
5. Pulsa **Deploy**. Al terminar, Vercel te da un enlace como `https://retina-xxxx.vercel.app`.

## Paso 4. Conectar el enlace con Supabase

1. En Vercel añade una variable más: `NEXT_PUBLIC_SITE_URL` con tu enlace (`https://retina-xxxx.vercel.app`). Luego ve a **Deployments → … → Redeploy**.
2. En Supabase abre **Authentication → URL Configuration**:
   - **Site URL**: tu enlace de Vercel.
   - **Redirect URLs**: añade `https://retina-xxxx.vercel.app/auth/callback` y `https://retina-xxxx.vercel.app/auth/confirm`.
3. En **Authentication → Sign In / Providers** desactiva **Allow new users to sign up**. Así solo entran usuarios invitados.

## Paso 5. Entrar

Abre tu enlace. Con `NEXT_PUBLIC_DEMO_MODE=true`, la pantalla de inicio muestra botones para entrar con cada rol. La contraseña de todos es `RetinaDemo2026!`.

- `coordinadora@montana.demo.test`: el flujo completo.
- `tecnico@montana.demo.test`: lista del día y captura.
- `revisor@montana.demo.test`: revisión clínica.
- `admin@montana.demo.test`: auditoría, usuarios y reportes.
- `admin@costasur.demo.test`: otra organización, para comprobar que no ve los datos de Montaña.

En el teléfono puedes instalarla desde el navegador con **Añadir a pantalla de inicio**.

## Imágenes de los estudios de ejemplo

Los estudios que vienen en los datos de ejemplo no traen imágenes cargadas en la nube. Los estudios nuevos funcionan completos: usa las imágenes de prueba que están en `public/demo-images/`. También puedes descargarlas desde el mismo estudio, con los enlaces "imágenes sintéticas OD y OI".

Si quieres cargar también las imágenes de los ejemplos, alguien con Node.js puede correr este comando una vez, con las variables de Supabase de la nube en `.env.local`:

```bash
npm run seed:storage
```

## Si algo falla

- **Pantalla de error al abrir el enlace**: revisa que las cinco variables estén escritas igual que en la tabla y vuelve a hacer *Redeploy*.
- **"Correo o contraseña incorrectos"**: confirma que el paso 1 terminó con "Success".
- **El SQL dice que algo "already exists"**: ya lo corriste antes. Crea un proyecto nuevo de Supabase y córrelo una sola vez.
