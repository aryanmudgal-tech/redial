# Redial — muscle memory for phone menus

> MongoDB Persistent Context Sprint Hackathon, Aug 13 2026 · Pier 48 SF

**Google shows you the menu. Simple AI listens every time. Redial never listens twice.**

An agent that calls phone trees: call 1 it explores (STT + LLM per menu) and writes the tree into MongoDB as a motor-policy graph; every call after is one Atlas read and a DTMF burst — zero LLM calls. When a menu changes, confidence decays on that branch only and it re-explores just the broken limb. A cache invalidates; memory heals.

- Design doc: [`docs/superpowers/specs/2026-08-13-redial-design.md`](docs/superpowers/specs/2026-08-13-redial-design.md)
- Full project context: [`docs/HANDOFF.md`](docs/HANDOFF.md)
- Pre-build research: [`docs/research/`](docs/research/)

_Build log starts ~10:30 AM event day; commits are timestamps._
