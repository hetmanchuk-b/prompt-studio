# 001 · Local profile outside the checkout

Status: accepted design direction.

The owner wants to publish source while keeping personal tag choices, settings and artwork private. The application must also survive a change of computer.

Store durable user data in a per-user Windows profile managed by the local server. Keep the checkout reproducible with migrations and synthetic fixtures. Use explicit, versioned transfers for device changes.

A checkout-local database would rely on every contributor keeping ignore rules intact. Browser-only storage would complicate moving managed media and restoring a complete workspace.

Removing the checkout leaves the profile intact. Removing the profile can destroy user data. See [privacy and recovery](../privacy.md).
