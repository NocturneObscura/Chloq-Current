# Pre-execution memory and parallelism

Each local model request enters the single-runtime queue and checks fresh
temperature and available physical RAM. A matching warm model is retained only
when request working memory plus the 900 MB OS reserve fit. Under pressure, or
when switching tiers, only a PID/executable/model-path verified CHLOQ-owned
runtime may be terminated. Admission is checked again before loading, and RAM
reservations and monitoring remain active through completion. Failures/timeouts
release reservations and stop owned inference; idle cleanup follows two minutes
without queued work.

This is safe scoped memory maintenance, not a promise of Windows PC Manager
behavior. It does not kill unrelated applications, flush Linux page caches,
disable swap, or count zram as additional physical capacity. A greeting rule
needs no loaded model. Cloud tasks do not need model-memory cleanup.

Independent cloud tasks fan out within a dependency wave; local LLM calls
serialize. Later waves wait for earlier ones, and the frontend blocks dependent
tasks if prerequisites fail. The planner rejects duplicate IDs, invalid hubs,
unknown dependencies and cycles. This verifies scheduling contracts, not
measured multi-model throughput on this machine.
