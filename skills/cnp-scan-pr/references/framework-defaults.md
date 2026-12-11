# Framework security defaults

Before reporting a missing protection, check whether the framework provides it and whether the project turned it off. Confirm against the installed version.

| Framework | On by default | A finding when |
| --- | --- | --- |
| Django | ORM parameterization, template auto-escape, CSRF middleware, clickjacking header, password hashing | `raw()`, `extra()`, string-built SQL; `\|safe`, `mark_safe`; `@csrf_exempt`; `DEBUG = True`; `ALLOWED_HOSTS = ['*']` |
| Rails | ActiveRecord parameterization, ERB escaping, CSRF token, strong parameters | String interpolation in `where`; `html_safe`, `raw`; `skip_before_action :verify_authenticity_token`; `permit!` |
| Laravel | Eloquent bindings, Blade `{{ }}` escaping, CSRF middleware, mass-assignment guard | `DB::raw` with input; `{!! !!}`; CSRF exceptions; `$guarded = []` |
| Spring | Spring Security CSRF, parameterized JPA, method security when enabled | `csrf().disable()` with cookie sessions; string-concatenated JPQL; `permitAll` on broad matchers; actuator endpoints exposed |
| ASP.NET Core | Razor encoding, anti-forgery on Razor forms, EF parameterization | `Html.Raw`; `FromSqlRaw` with interpolation; `[IgnoreAntiforgeryToken]`; `[AllowAnonymous]` on a controller |
| Express, Fastify, NestJS | Nothing for auth, CSRF, headers or validation | Check each route. Missing body validation, no auth middleware, wide CORS |
| Next.js, Remix, SvelteKit | JSX and template escaping. Server actions have origin checks from a certain version on: confirm for the locked version | `dangerouslySetInnerHTML`, `{@html}`; server actions and route handlers with no auth check; secrets in client-exposed env vars |
| React, Vue, Angular | Output escaping | `dangerouslySetInnerHTML`, `v-html`, `bypassSecurityTrust*`, `javascript:` URLs in `href` |
| Flask, FastAPI | Jinja auto-escape for `.html` templates. FastAPI validates typed bodies | No CSRF by default; `\|safe`, `Markup`; `render_template_string` with input; routes with no dependency for auth |
| Go net/http, Gin, Echo | `html/template` escaping | `text/template` for HTML; `fmt.Sprintf` SQL; no CSRF or auth by default |
| Phoenix | Ecto parameterization, HEEx escaping, CSRF plug | `raw/1`; fragment interpolation; removed `protect_from_forgery` |
| GraphQL servers | Nothing for authorization, depth or cost | Per-resolver checks missing; introspection and no depth limit on a public API |

Rules:
- A default that is on needs no finding. A place that goes around it does.
- A default the project disabled needs the line that disables it.
- Framework not listed, or behavior unsure: read its source or docs for the locked version.
