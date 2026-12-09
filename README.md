# Inspección de salida del departamento

Web para hacer la inspección en sitio (pensada para tablet/celular).

- **Texto** (estado, levantamiento, notas, observaciones nuevas): `data/inspeccion.json`
- **Fotos actuales**: carpeta `fotos-actuales/` (JPEG reducidos a 1600 px)
- **Fotos referenciales**: `public/fotos/`

Cada cambio se guarda como un commit en la rama `datos` del repo (no en `main`), y
`vercel.json` evita que esos commits disparen un nuevo deploy.

## Publicar

1. Sube el repo a GitHub (rama `main`) e impórtalo en Vercel.
2. Crea un token en GitHub → Settings → Developer settings → Fine-grained tokens,
   solo para este repo, permiso **Contents: Read and write**.
3. En Vercel → Settings → Environment Variables agrega:
   - `GITHUB_TOKEN` — el token
   - `GITHUB_REPO` — `usuario/repositorio`
   - `APP_PASSWORD` — clave que se pedirá al abrir la web
   - `GITHUB_BRANCH` — opcional, por defecto `datos` (se crea sola)
4. Redeploy. Al terminar la inspección, descarga/mergea la rama `datos` para tener el acta.

## Local

Sin `GITHUB_TOKEN` las funciones escriben directo en `data/` y `fotos-actuales/`:
`vercel dev` (o cualquier servidor que ejecute `api/*.js`).
