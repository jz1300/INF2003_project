/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the Express API. Defaults to '/api' (proxied by Vite in dev). */
  readonly VITE_API_BASE?: string;
}
