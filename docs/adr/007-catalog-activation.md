# 007 · Catalog activation

The recommended package contains over three million pairs. Parsing and SQLite writes on Fastify's event loop would block status checks and cancellation. Use a Node worker with its own profile connection. Keep staged rows and paged rejection details in an attached disposable database in the profile. Pass only progress and summary data to the server.

Validation writes only to staging. The worker waits for confirmation without retaining an open transaction. A confirmed import acquires a write lock, checks the reviewed revision, then updates the active database in one transaction. A temporary mapping joins CSV record numbers to local integer keys. Only the active database requires durable rollback. Discard staging after the worker exits. Other profile writes may contend for the SQLite lock during activation.

See [validation and activation](../specs/02-validation.md) and [identity](006-catalog-identity.md).
