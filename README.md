# redis-inside

A RedisInsight-inspired terminal UI built with **Bun + TypeScript**.

## MVP features

- Connect to a local or remote Redis instance
- Dashboard from `INFO`
- Key browser using safe `SCAN` pagination, not `KEYS *`
- Key inspector for strings, hashes, lists, sets, sorted sets, and streams
- Raw Redis command runner
- Add keys and values for strings, hashes, lists, sets, and sorted sets
- Edit string values and common collection entries
- Rename keys
- Delete keys with confirmation
- Resize-aware terminal layout

## Install as a CLI

After this package is published to npm, install it with either npm or Bun:

```bash
npm install -g redis-inside
redis-inside
```

```bash
bun install -g redis-inside
redis-inside
```

You can also run it without a global install:

```bash
npx redis-inside
bunx redis-inside
```

Requires Node.js 18+ at runtime for the packaged CLI.

## Run from source

```bash
bun install
bun run dev
```

The app first asks for your Redis connection URL in the terminal UI:

```txt
redis://localhost:6379/0
rediss://redis.example.com:6379/0
redis://default:password@localhost:6379/0
```

You can still prefill the startup URL with CLI options:

```bash
bun run dev -- --url redis://localhost:6379/0
```

Or build the prefilled URL from host/port/db options:

```bash
bun run dev -- --host localhost --port 6379 --db 0
```

Password can also be passed with an env var:

```bash
REDIS_INSIDE_PASSWORD=secret bun run dev
```

## Seed demo data

To create sample data in your Redis instance, pass your Redis URL through an environment variable:

```bash
REDIS_INSIDE_URL='rediss://default:YOUR_TOKEN@YOUR_HOST:6379' bun run seed:demo
```

The script creates demo string, hash, list, set, sorted set, stream, and expiring keys, then prints the exact search pattern to use in the Keys screen.

## Shortcuts

```txt
Connection screen:
Enter      connect using the typed Redis URL
Ctrl+C     quit

Connected app:
Tab        next screen
1          dashboard
2          keys
3          CLI
q          quit, except inside CLI
Ctrl+C     quit

Keys screen:
/          edit scan pattern
r          refresh
n          scan next page
Enter      inspect selected key
a          add key/value
e          edit selected key/value
R          rename selected key
d          delete selected key, press d again to confirm
Esc        cancel search/action/delete state

CLI screen:
Enter      run command
clear      clear command history
```

## Build and publish

Build the npm package executable:

```bash
bun run build
```

Test the packaged CLI locally:

```bash
node dist/redis-inside.js --help
npm pack --dry-run
```

Publish to npm:

```bash
npm login
npm publish
```

If the `redis-inside` name is taken on npm, change `package.json` to a scoped name, for example:

```json
{
  "name": "@yourusername/redis-inside"
}
```

Then users install with:

```bash
npm install -g @yourusername/redis-inside
bun install -g @yourusername/redis-inside
```

## Architecture

```txt
TUI screens
  ↓
Services
  ↓
Redis adapter
  ↓
ioredis
  ↓
Redis
```

The UI never talks to `ioredis` directly. Redis behavior is isolated behind `RedisAdapter`, making it easier to add cluster/sentinel support later.
