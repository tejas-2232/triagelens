// The package ships register-hooks.d.ts, which TypeScript doesn't pair with
// register-hooks.mjs. Mirrors the subset of that file we use.
declare module "import-in-the-middle/register-hooks.mjs" {
  export function register(options?: {
    include?: Array<string | RegExp>;
    exclude?: Array<string | RegExp>;
  }): void;
}
