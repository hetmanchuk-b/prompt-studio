# 003 · Library identity and ordered content

Status: accepted for [Stage 1](../specs/01-library.md).

A tag can occur in multiple presets, and one preset can appear in several categories. Keep separate stable identities for tags, cards and categories. Card membership carries category-specific order and primary status. An occurrence in a card carries position and any local weight override.

A flat prompt string would require parsing to recover tag identity and could alter unfamiliar syntax. Store ordered tag references and literal fragments instead. This adds ordering and reference checks but preserves arbitrary text, repeated tags and independent weights.

Catalog import can later resolve shared tags without creating personal cards. Moving or removing a category must preserve other memberships, and historical project content will need its own snapshot.
