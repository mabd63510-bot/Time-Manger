# ADR-0007: ASTA acts only through validated tools with confirmation tiers

- **Status:** Accepted (owner brief)
- **Date:** 2026-12-03
- **Deciders:** Project owner, ASTA Studio

## Context
R-107, R-108, R-109, R-206, R-210, R-215: ASTA must use validated tools, never shell, source or developer access, confirm important changes and resist prompt injection.

## Decision
A tool registry with Pydantic argument schemas and risk tiers (read, propose, change, destructive/external). Change tier and above require UI confirmation; arguments derived from imported content always require confirmation. No generic execute tool exists. Every call is audited.

## Consequences
A safer assistant with predictable capabilities. New abilities require adding a reviewed tool.
