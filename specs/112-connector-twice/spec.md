# 112 — Relating the same thing twice

_29 Nov 2026, on next: « Relier » on Google Drive answered
`duplicate key value violates unique constraint "connector_space_id_name_key"`._

## Step back

Not a new module: adding a connection (spec 025, D16). A connection's name is unique in its space
(migration 0019); the screen offers the same names in two places (a service read by Jarvis and a
server of tools both called « Google Drive »), and « Relier » can be pressed again on a service
already related. Each time the database refused, and its words reached her screen.

## What changes

```
« Relier » (name, address)
   │
   ├─ same name, same address, same way, in this space ──► that connection, checked again
   │                                                        (its new key kept; its sign-in asked
   │                                                         again when it must be)
   └─ otherwise ──► a new connection; its name, when taken, becomes « name (2) », « (3) »…
```

- `sameConnector` and a free name in `addConnector` (`packages/core/src/connectors.ts`), used by
  servers of tools (`connector-service.ts`) and providers' APIs (`relay.ts`).
- Another name for the same address stays another connection: another account, another key.

## Proof

`apps/api/tests/connectors.test.ts`, « relating twice »: the same name and address give back the
same connection, now connected with its new key; a server at another address under the same name
becomes « Notes (2) », then « Notes (3) ».
