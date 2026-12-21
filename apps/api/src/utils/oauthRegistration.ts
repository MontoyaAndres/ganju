// How MCP clients register themselves (RFC 7591). Kept apart from the rest of
// the auth setup so the registration test runs the same settings.
export const OAUTH_CLIENT_REGISTRATION = {
  allowDynamicClientRegistration: true,
  // MCP clients register before any user has signed in, so registration has to
  // stay open; the plugin defaults it closed. The upstream option is expected
  // to go away once MCP settles on Client ID Metadata Documents or signed
  // software statements.
  allowUnauthenticatedClientRegistration: true,
  // Desktop MCP clients (Cursor, older Claude Code) register a localhost
  // callback without saying they are native apps. The default treats them as
  // web clients and refuses the callback.
  clientRegistrationDefaultApplicationType: 'infer'
} as const;
