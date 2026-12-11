# Security: native code, clients, IPC and protocols

Read when the code has C, C++, `unsafe`, FFI, desktop or mobile apps, IPC, parsers, custom protocols, RPC or message queues.

## Memory safety

- Lengths and offsets from input used before they are checked. Integer overflow or truncation in size arithmetic. Signed and unsigned mixing.
- Buffer copies with a length from the source. Off-by-one on terminators.
- Use after free, double free, uninitialized reads. Lifetime across callbacks and threads.
- `unsafe` blocks: is the stated invariant kept by every caller? FFI: who owns and frees each pointer; panics or exceptions crossing the boundary.
- Format strings from input. Type confusion in tagged unions and casts.
- Data races on shared state.

Check that the condition is possible after earlier checks, and what protection the build has, before rating impact.

## Parsers and decoders

- Nesting depth, element count and total size unbounded. Decompression ratio unbounded.
- Two parsers that disagree on the same input (validator vs consumer): duplicate keys, encodings, length fields, line endings.
- Deserialization that builds arbitrary types.

## Desktop and mobile

- Custom URL schemes, deep links, intents and file associations that trigger actions with no user confirmation.
- WebViews: JavaScript bridges exposed to remote content; file access enabled; navigation not restricted.
- Electron: node integration or disabled isolation in windows that load remote content; `shell.openExternal` with input.
- Local servers and sockets with no auth, reachable from a browser or other local users.
- Secrets in the app bundle, in logs, in backups, in world-readable storage.
- Exported components, broadcast receivers and content providers without permission checks.
- Updaters and installers running elevated on files a normal user can replace.

## IPC and privilege boundaries

- A privileged helper that trusts the caller's claimed identity, path or PID.
- Paths checked and then used (symlink swap). Temp files with predictable names.
- Environment variables, working directory and inherited handles crossing a privilege change.

## Protocols, RPC and messaging

- Authentication per connection and not per message; state kept after re-authentication.
- Message type, length and sequence trusted from the peer. Replays and reordering.
- Internal RPC and admin endpoints with no authentication, reachable from tenant workloads.
- Queue messages treated as trusted: does the consumer re-check tenant and permission? Who can publish?
- Poison messages that block a queue; retries without a dead-letter path.
- Crypto: custom constructions, nonce reuse, unauthenticated encryption, missing certificate or hostname checks, downgrade.

## Resource exhaustion

- One request that allocates by an input-supplied size, starts unbounded work, or holds a lock or connection.
- Amplification: a small request that causes large output or many downstream calls.
- Limits per connection while the total across connections is unbounded.
