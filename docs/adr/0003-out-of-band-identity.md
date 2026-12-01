# Principal identity established out-of-band, never asserted by the model

Each Principal's AI client launches its own guard process over stdio, with that person's identity injected at launch; the model never passes identity as a tool argument. We chose this because a model — especially a prompt-injected one — will happily claim to be anyone, so any identity the model can control is worthless for authorization. Binding identity to the launched process makes spoofing structurally impossible rather than a token-validation problem to get right.

## Considered Options

- **Identity as a tool argument** (`user_id` passed by the model): rejected outright — the AI is untrusted.
- **Authenticated shared HTTP server** (OAuth/JWT per request): viable but requires running and trusting an auth issuer; deferred until a shared deployment is actually needed.
- **Per-user launch over stdio** (chosen): smallest secure thing for a single business with a handful of employees; identity isn't in the request at all.

## Consequences

Requires per-user provisioning, and one running server serves exactly one Principal — it does not fit a single shared always-on deployment. We graduate to the authenticated shared-server model when that need arises.
