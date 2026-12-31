# Working agreements

Read [handoff](HANDOFF.md), then follow the [index](docs/README.md) to the active specification. Keep technical material in English. Communicate with the owner in Ukrainian.

## Spec-driven delivery

1. Before a stage, write a short spec with requirement IDs, scope, exclusions, decisions, increments and testable acceptance cases. Resolve product ambiguities with the owner before implementing affected behavior.
2. Implement one approved increment at a time. Add tests for its acceptance cases and failure paths. Change the spec first when behavior changes.
3. Run applicable checks and review the diff for correctness, regressions and private data. Record evidence and outstanding failures. Never mark unverified work complete.
4. Update the handoff with the next action. Use a brief ADR for consequential architectural trade-offs. Leave Git initialization to the owner.

## Documentation

Keep one topic per file. Prefer short pages. As a page grows, split it by responsibility and turn the original into an index with relative links and one-line descriptions. Maintain a README index in every documentation folder. Keep large pages only when splitting would break an essential explanation. Avoid duplicate requirements and ongoing chat logs.

Use synthetic fixtures and isolated temporary profiles. Never read the live user profile for tests or copy personal content into docs, examples, snapshots or commits. Follow [privacy rules](docs/privacy.md).