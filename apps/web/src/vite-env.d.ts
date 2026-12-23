/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  /** From PUBLIC_SITE_ROOT_DOMAIN at build time (vite.config.ts). Empty when hostname-based websites are off. */
  readonly VITE_PUBLIC_SITE_ROOT_DOMAIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
