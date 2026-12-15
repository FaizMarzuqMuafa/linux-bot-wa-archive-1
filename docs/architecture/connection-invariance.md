# ESM, Baileys, and Connection Compatibility

## Runtime target

The repository root (`package.json`) and source scope (`src/package.json`) both use pure **Native ESM** (`"type": "module"`, zero-CJS scopes) and require **Node.js 20 or newer**. The root entrypoint `index.js` imports the official `baileys@^7.1.1` (`WhiskeySockets/Baileys`) ESM namespace via `src/core/baileys.js` (with `src/core/crypto-polyfill.js` for WebCrypto safety) and boots `src/core/bot.js` directly in Native ESM.

## Native ESM boundary

All core modules, services, handlers, plugins (`src/bot/plugins/`), maintenance scripts, and unit tests run in Native ESM (`import` / `export default`). Dynamic plugin loading in `src/core/plugins.js` uses cache-busted ESM `import()` so hot-reload works without CommonJS `require()` scopes.

## Baileys v7 changes

- The dependency is the official npm package `baileys@^7.1.1`, published from `WhiskeySockets/Baileys` (with `libsignal` v7 MIT and `@whiskeysockets/baileys-core`).
- Custom interactive messages (`interactiveButtons`, `nativeFlow`, `buttons`, `list`) and `albumMessage` payloads are handled internally by `src/core/baileys-helper.js` and `src/core/transport.js`, while newsletter media uses the standard `encodeNewsletterMessage` + `sendNode` path in `src/services/channel-sender.js`.
- Node.js 20+ is required.
- Socket and message modules receive Baileys exports through the ESM namespace initialized by `index.js` and `src/core/baileys.js`.
- The old `makeInMemoryStore` export is replaced by `src/core/memory-store.js`, preserving the message buckets used by the bot and handling v7 history/delete events.
- Protobuf `WebMessageInfo.fromObject()` and `toObject()` calls are replaced by `WebMessageInfo.create()`.
- LID/phone-number pairs are read from v7 metadata, `src/services/message-capture.js`, and the `lid-mapping.update` event.

## Secrets and database

The MongoDB URI is no longer embedded in source code. Set `MONGO_URI` in the runtime environment. An empty value keeps the local JSON database path (`data/database.json`). Session credentials stay strictly local under `session/` (`global.mongoSession = false`), supporting `json` or `sqlite` auth storage via `AUTH_STORAGE`.

## Install and verify

After pulling `main`, run `npm install` to regenerate `package-lock.json` for Baileys v7, then run:

```bash
npm run check:syntax
npm run audit:commands
npm run audit:connection
npm test
```

Static checks and mock-transport unit tests (412 JS/ESM files, 96 unit tests) verify internal contracts and invariants; they do not establish live WhatsApp pairing, reconnect, or third-party API availability without a real session.
