/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_COGNITO_USER_POOL_ID: string
  readonly VITE_COGNITO_CLIENT_ID: string
  /** Dominio del inicio de sesión administrado de Cognito (solo para entrar con Google). */
  readonly VITE_COGNITO_DOMAIN?: string
  /** URL de la API. Por defecto /api en el mismo dominio. */
  readonly VITE_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
