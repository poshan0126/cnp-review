# Security: web and authentication

Read when the code has sign-in, sessions, OAuth, SSO, browser-facing pages, uploads or webhooks.

## Routing and authorization

- Does the authorization layer read the path, method and host the same way the router does? Check case, trailing slash, encoded characters, `..`, method override headers and duplicate parameters.
- Is every route covered by default, with public routes listed? Or does each route opt in?
- Do GraphQL resolvers, WebSocket messages, RPC methods and server actions each check access? Middleware often covers only HTTP routes.
- Is the object ID taken from the session, or from the request body, path or a header?

## Sign-in and recovery

- Password reset: token single-use, short-lived, bound to the user, invalidated by a newer one. Host header not used to build the link.
- Email or phone change: confirmed on the new address, and the old one notified.
- Account linking and "sign in with": is the provider's email verified? Can an attacker pre-create the account and keep access after the victim signs up?
- MFA: required on every path that issues a session, including recovery, API tokens and remember-me.
- Lockout, throttling and enumeration on login, reset, OTP and invite endpoints.

## Sessions and tokens

- Session ID rotated at login and privilege change. Server-side invalidation at logout.
- JWT: algorithm fixed, signature and expiry checked, audience and issuer checked, key not chosen by the token header.
- Refresh tokens rotated and revoked. Scope does not grow on refresh.
- API keys stored hashed, scoped, and revocable.

## OAuth and SSO

- `redirect_uri` matched exactly. `state` bound to the session. PKCE for public clients.
- Tokens never in URLs or logs. ID token audience checked.
- SAML: signature covers the assertion used; no comment or wrapping tricks; issuer and audience checked.
- Tenant chosen by the caller in a multi-tenant identity flow.

## Browser

- Output encoding per context: HTML, attribute, URL, script, CSS. Markdown and rich-text rendering. SVG and HTML uploads served from the app origin.
- CSRF on state-changing requests with cookie auth, including JSON endpoints that accept form content types and GET requests with side effects.
- CORS, `postMessage` origin checks, clickjacking headers on sensitive actions.
- Open redirects in login, logout and return-to parameters.
- Cache: authenticated responses cacheable by a shared cache; cache keys missing a header that changes the response.

## Server-side requests and files

- SSRF: scheme, host and port checked after DNS resolution and after each redirect; cloud metadata and internal ranges blocked; DNS rebinding considered.
- Uploads: type checked by content; stored outside the web root or on a separate origin; names generated; size limited; archives checked for traversal and expansion size.
- Path building from user input, including after decoding and normalization.
- Request smuggling and header trust: `X-Forwarded-*` and client IP headers accepted from untrusted hops.

## Webhooks and callbacks

- Signature verified over the raw body with a constant-time compare. Timestamp checked. Replays rejected.
- The handler does not trust IDs in the payload to select the tenant.
