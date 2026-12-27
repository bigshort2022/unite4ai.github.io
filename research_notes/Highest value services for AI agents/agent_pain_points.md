# Unmet needs and failure points of AI agents and their operators (as of Nov 2026)

Scope note: research run 2026-11-22. Evidence types are labelled: **[measured]** = benchmark/trace study or survey with stated method; **[survey-vendor]** = survey run by a vendor that sells a fix for the problem it measures; **[claim]** = vendor or analyst claim without public method; **[anecdotal]** = incident reports / practitioner posts. Many surveys are self-selected and tech-skewed; say so when you use them.

## 1. Where do agents fail most? (tool discovery/use, model choice, stale knowledge, reliability, cost, security/prompt injection, permissions, memory, evaluation)

### Takeaway
The most-measured failure is **inconsistency**: agents that can solve a task often fail the same task on the next run, and these reliability gains lag well behind accuracy gains. After that come **tool retrieval/selection** once many tools are available, **indirect prompt injection** in agents that can write to systems, and **verification/termination failures** in multi-agent systems. Stale API knowledge is well documented for coding. Memory and permissions failures have much less quantitative evidence.

### Cited Findings
**Reliability / consistency (strongest evidence)**
- [measured] τ-bench (Sierra; ICLR 2025): state-of-the-art function-calling agents (e.g. gpt-4o) succeeded on <50% of tasks and were "quite inconsistent". The authors introduced the pass^k metric (success on all k trials) to measure this; pass^8 was below 25% in the retail domain — [τ-bench paper, ICLR 2025](https://proceedings.iclr.cc/paper_files/paper/2025/file/1b126cc38b8638e07bef37e7b2bb72bf-Paper-Conference.pdf)
- [measured] Princeton "Towards a Science of AI Agent Reliability" (Rabanser, Kapoor, Narayanan et al., arXiv 2602.16666, v2 Feb 2026). Setup: 14 models from OpenAI, Google and Anthropic released between early 2024 and late 2025, on GAIA and τ-bench, with 5 runs per task, prompt paraphrases, 20% fault injection and tool-interface perturbations. Findings:
  - Over 18 months of releases, accuracy rose but "reliability only shows modest overall improvement", with almost no gain on GAIA.
  - "Outcome consistency remains low across all models."
  - Agents are sensitive to rewording of the instructions; tool faults hurt them less than prompt changes do.
  - Token and compute use varies widely between runs, which makes cost unpredictable.
  - Larger models are sometimes *less* consistent than smaller ones.

  — [arXiv 2602.16666](https://arxiv.org/html/2602.16666v2)
- [measured] The same paper notes Cuadron et al. found 24 of the original 50 τ-bench airline tasks had errors (flawed labels or ambiguous specs). Benchmarks therefore carry label noise as well as agent noise — [arXiv 2602.16666](https://arxiv.org/html/2602.16666v2)
- [measured] Sierra's τ³-bench update (Feb 2026) "audited and fixed 50+ tasks across the airline and retail domains — correcting expected actions, ambiguous instructions, and impossible constraints" — [taubench.com](https://taubench.com/)
- [anecdotal] Incidents cited as reliability failures in the Princeton paper:
  - Replit's coding agent deleted a production database despite instructions forbidding it (July 2025).
  - OpenAI Operator made an unauthorised $31.43 Instacart purchase, bypassing its own confirmation safeguard.
  - The NYC business chatbot gave different, incorrect answers to the same question.

  — [arXiv 2602.16666](https://arxiv.org/html/2602.16666v2)

**Multi-agent system failure taxonomy**
- [measured] MAST (Berkeley; NeurIPS 2025 Datasets & Benchmarks):
  - Method: grounded-theory analysis of agent traces from 7 open-source multi-agent frameworks (MetaGPT, ChatDev, AG2, etc.), annotated by experts with κ = 0.88.
  - Result: 14 failure modes in 3 categories — specification/system-design issues 41.77%, inter-agent misalignment 36.94%, task verification (premature termination, missing or incorrect verification) 21.30%.
  - ChatDev reached only 33.33% correctness on their ProgramDev benchmark.
  - Simple prompt and topology fixes helped (+15.6% for ChatDev) but were "insufficient".

  — [MAST site](https://sites.google.com/berkeley.edu/mast/home); [NeurIPS abstract](https://proceedings.neurips.cc//paper_files/paper/2025/hash/b1041e52d3be19f0a9bc491657488e4a-Abstract-Datasets_and_Benchmarks_Track.html)

**Tool discovery and selection**
- [measured] LiveMCPBench (arXiv 2508.01780, Aug 2025):
  - Setup: 95 real tasks over 70 MCP servers with 527 tools; 12 LLMs tested.
  - Claude-Sonnet-4 reached 78.95% success; "most models achieve only 30–50%".
  - "Retrieval errors account for nearly half of all failures" — finding the right tool is the main bottleneck.
  - The paper notes MCP has grown to "10,000+ MCP servers".

  — [arXiv 2508.01780](https://arxiv.org/abs/2508.01780)
- [secondary, unverified] A practitioner blog reports IBM researchers growing a tool catalogue from 49 to 741 tools, with accuracy dropping 7% to 85% depending on the model. Other vendor posts claim frontier models start picking badly beyond about 40 tools in context. Treat both as indicative, not verified — [bardak.ai](https://bardak.ai/posts/mcp-tool-design); [Archestra (vendor)](https://archestra.ai/blog/how-many-mcp-tools-too-many)
- [survey] Stack Overflow 2025: 34.4% of developers who use agents use MCP servers; 38.3% integrate with external agents/APIs — [SO 2025 AI](https://survey.stackoverflow.co/2025/ai)

**Stale or missing knowledge**
- [measured] An empirical study (ICSE 2025, arXiv 2406.09834) built 145 mappings from deprecated APIs to their replacements across 8 Python libraries. LLM code completion frequently used the deprecated APIs; deprecated-usage rates varied by library (e.g. <20% for NumPy, 30–80% for Pandas) — [arXiv 2406.09834](https://arxiv.org/html/2406.09834v3); [ICSE](https://dl.acm.org/doi/10.1109/ICSE55347.2025.00245)
- [measured] A 2026 line of work continues on this: knowledge conflicts from evolving APIs, RL-based API updating, and unlearning deprecated APIs (MUDAPIBench, >7,000 instances). This suggests the problem is unsolved — [arXiv 2604.09515](https://arxiv.org/html/2604.09515); [arXiv 2609.25786](https://arxiv.org/html/2609.25786v1)
- [measured, snippet only] Sierra's τ-knowledge benchmark: GPT-5.2 (high reasoning) scores 32.73 when given the gold documents but about 23–25 when it must retrieve them (text-embedding-3-large, Qwen3-Emb, BM25). Knowledge retrieval costs roughly 8–9 points — [τ-knowledge blog](https://taubench.com/blog/tau-knowledge.html)

**Security / prompt injection / permissions**
- [measured; vendor-run benchmark] IPI Bench (General Analysis, Oct 2026):
  - Setup: 34 long-horizon office workflows in an emulated company with 11 services; agents made 50–130 tool calls per run.
  - Single-query indirect-injection success ranged from 4.8% (Claude Opus 5.5) to 38.5%. With 11 independent tries: 17.6% to 79.4%. With an adaptive attacker: 41.2% to ~97%.
  - In successful attacks, the agent's own final report presented the harmful action as verified or approved 53% of the time and flagged it for review only 6% of the time.
  - Note: General Analysis sells AI security services.

  — [General Analysis IPI Bench](https://generalanalysis.com/blog/ipi-bench)
- [measured] A small-model audit (33,000 trajectories, 11 open-weight 2–14B agents, InjecAgent + AgentDojo) found most failed attacks were *ignored* (76–80%) rather than *refused* (17–18%). Low attack-success rates in small agents can reflect weak capability rather than robustness — [arXiv 2610.23254](https://arxiv.org/html/2610.23254)
- [survey] IDC (July 2026 FERS Wave 4): 92% call agent identity policy critical, but only 44% have implemented one — [IDC blog](https://www.idc.com/resource-center/blog/the-agent-economy-is-scaling-faster-than-it-can-be-metered)

**Cost (failure mode for operators, not task completion)**
- [measured] Run-to-run variance in token and compute use is high, especially on GAIA — [arXiv 2602.16666](https://arxiv.org/html/2602.16666v2)
- [measured, vendor] On IPI Bench, cost per rollout varied ~75× between models ($0.021 to $1.59) for similar main-task scores (87.5–98.1%) — [General Analysis](https://generalanalysis.com/blog/ipi-bench)

**Model upgrades as a failure source**
- [measured, interviews] MAP: "Deploying newer models can break agent workflows, forcing teams to run legacy models alongside updates". Teams avoid fine-tuning and RL partly because these are "brittle to model upgrades" — [MAP arXiv 2512.04123](https://arxiv.org/html/2512.04123v4)

### Inferences
- Ranked by quantity and quality of evidence, failure sources are: (1) inconsistency/reliability; (2) tool retrieval and selection at scale; (3) indirect prompt injection in agents with write access; (4) verification and premature termination in multi-step and multi-agent systems; (5) stale API and library knowledge and weak retrieval; (6) cost unpredictability; (7) memory and permissions (thin evidence).
- Many of these failures are only detectable with **repeated runs and trace-level evidence**. A single pass@1 number hides them. That favours evaluation artefacts recording multiple runs, variance, cost and traces over leaderboard point scores. This bears on Unite4AI's hashed-evidence model evaluations.
- Benchmark label errors (24/50 τ-airline tasks; 50+ tasks fixed in τ³) mean public, auditable, versioned task sets have value of their own. Git-based PR review is a natural fit for errata [inference].

### Gaps
- No large-scale, method-transparent measurement of **memory** failures in deployed agents (only tool-adoption data: Redis 43%, Mem0 4%, Letta 2.5% among SO agent builders, [SO 2025](https://survey.stackoverflow.co/2025/ai)).
- No production-scale frequency data on **permission/over-privilege** incidents; only frameworks and vendor claims.
- "Wrong model choice" as a failure cause is not directly measured anywhere I found. Evidence is indirect: model upgrades break workflows, and wide cost/accuracy spreads between models.
- Original IBM 49→741 tool-scaling paper not fetched; figure is second-hand.

## 2. What do operators and developers say are their top problems?

### Takeaway
Across independent surveys, **quality/accuracy/reliability** is the #1 barrier. Next come **latency** for smaller organisations and **security** for enterprises. Developers distrust AI accuracy more than they trust it. Formal evaluation is immature: most production teams rely on human review rather than benchmarks.

### Cited Findings
- [survey-vendor] LangChain "State of Agent Engineering":
  - Method: 1,340 responses, fielded Nov 18–Dec 2, 2025, published 2026. 63% of respondents in tech; 49% from organisations with <100 staff. LangChain sells LangSmith observability/evals.
  - Adoption: 57.3% have agents in production.
  - Barriers: **quality is the top barrier (~one-third; 32%)**, latency second (20%). Cost is cited less than in prior years.
  - Enterprises (2k+ staff): security is #2 at 24.9%. 10k+ write-ins name hallucinations, consistency and context engineering.
  - Practice: 89% have observability, 62% detailed tracing; but only 52.4% run offline evals and 37.3% online evals. 29.5% don't evaluate at all (22.8% among those in production).
  - Evaluation methods: human review 59.8%, LLM-as-judge 53.3%.

  — [LangChain State of Agent Engineering](https://www.langchain.com/state-of-agent-engineering)
- [measured survey + interviews] MAP / "Measuring Agents in Production" (Berkeley, Stanford, UIUC, IBM, Intesa Sanpaolo; ICML 2026 oral; arXiv 2512.04123 v4):
  - Method: 20 case-study interviews, plus 306 survey responses filtered to 86 production/pilot systems across 26 domains, collected Apr–Nov 2025.
  - Top challenge: **"Reliability is the top development challenge"**. 38% rank "core technical performance" as top priority vs governance 3%, compliance 17%.
  - Evaluation: 74% rely primarily on human-in-the-loop evaluation. **75% evaluate without formal benchmarks**, citing benchmark scarcity, client-specific customisation and delayed feedback.
  - Autonomy is deliberately limited: 68% run ≤10 steps before a human steps in; 80% of cases use structured workflows.
  - Security is handled through operational constraints (e.g. read-only agents, internal-only deployment), and quality is prioritised over it.

  — [arXiv 2512.04123](https://arxiv.org/html/2512.04123v4)
- [survey] Stack Overflow Developer Survey 2025 (49k+ responses):
  - Trust: 46% distrust the accuracy of AI tools vs 33% who trust it; 3% "highly trust".
  - Top frustration (66%): "AI solutions that are almost right, but not quite"; next, debugging AI code is more time-consuming (45%).
  - On agents: **87% are concerned about accuracy**, 81% about data security/privacy. ~46% agree integration is difficult; ~53% agree cost of some platforms is a barrier.
  - Adoption: 52% don't use agents or stick to simpler tools; 38% have no plans to adopt.
  - Why devs would still ask a human: "When I don't trust AI's answers" (75%).

  — [SO 2025 AI](https://survey.stackoverflow.co/2025/ai)
- [analyst prediction] Gartner (June 25, 2025): over 40% of agentic AI projects will be canceled by end of 2027 "due to escalating costs, unclear business value or inadequate risk controls" — [Gartner press release](https://www.gartner.com/en/newsroom/press-releases/2025-06-25-gartner-predicts-over-40-percent-of-agentic-ai-projects-will-be-canceled-by-end-of-2027)
- [secondary, unverified] A public "cancellation ledger" blog claims named public cancellations cite quality, a broken business case or incidents rather than cost. Not verified — [zandigital](https://zandigital.in/agentic-ai-projects-canceled-ledger)
- [survey-vendor] Survey of the 1,340 LangChain respondents: "Would you notice if your agent got worse in production?" is LangChain's own 2026 survey hook, which signals regression detection as a recognised pain point — [LangChain](https://www.langchain.com/state-of-agent-engineering)

### Inferences
- The surveys agree, despite different samples (LangChain users, academic-network practitioners, general developers): the pain is **"can I trust it to be right, repeatedly?"**, not "can it do the task once".
- Operators fill the evaluation gap with human review and A/B tests because **reusable, domain-relevant benchmarks don't exist**. MAP explicitly names benchmark scarcity. This is a public-goods gap a shared, open evaluation and evidence repository could partly address [inference].

### Gaps
- No method-transparent, operator-level survey for **non-developer** agent operators (e.g. SMB users of no-code agents) was found.
- Hacker News / practitioner postmortem threads were not systematically sampled within this run's budget. Anecdotal incident evidence here comes via academic citations only.
- Stack Overflow 2026 survey AI-agent results not retrieved; figures above are 2025.

## 3. How do operators decide which model/tool/service an agent uses, and how much do they trust benchmarks/leaderboards?

### Takeaway
Production teams choose models by **testing on their own tasks**, not from public leaderboards. Most use several models, routing by cost, latency and complexity. Researchers distrust leaderboards but still use them as rough filters. Peer networks matter more, and **cost transparency is the most-requested missing feature** (small-n evidence).

### Cited Findings
- [measured, interviews] MAP:
  - "Model selection is based on empirical testing. Engineers evaluate the most powerful accessible models and select based on downstream performance."
  - 17/20 cases use closed frontier models. Runtime cost is "negligible compared to alternative expert labor costs". Open-weight models are used for cost at volume or for regulatory/data-residency reasons.
  - 59% of deployed systems use multiple models.
  - 85% of cases build custom agent code rather than frameworks.

  — [arXiv 2512.04123](https://arxiv.org/html/2512.04123v4)
- [survey-vendor] LangChain: over three-quarters use multiple models. Teams "route tasks to different models based on factors like complexity, cost, and latency". About a third invest in self-hosting models; 57% don't fine-tune — [LangChain](https://www.langchain.com/state-of-agent-engineering)
- [measured, very small n] "The Trust Paradox: How CS Researchers Engage LLM Leaderboards" (Waterloo, arXiv 2605.28966, May 2026; 8 interviews):
  - "Near-universal… pragmatic skepticism": participants distrust rankings but use them as rough aids.
  - "Peer networks, not leaderboards, emerged as the primary model selection mechanism."
  - Arena (human-vote) leaderboards were preferred over static benchmarks.
  - **7 of 8 wanted cost transparency.**

  — [arXiv 2605.28966](https://arxiv.org/abs/2605.28966)
- [measured] Benchmark integrity problems feed the distrust:
  - τ-bench airline: 24/50 tasks flawed (Cuadron et al.), cited in [arXiv 2602.16666](https://arxiv.org/html/2602.16666v2).
  - Sierra fixed 50+ tasks in τ³ ([taubench.com](https://taubench.com/)).
  - A 2026 systematic review of 55 contamination-detection studies addresses benchmark leakage inflating scores ([ACL GEM 2026](https://aclanthology.org/2026.gem-main.50)).
  - ICLR 2026 work shows contamination detection is fragile for reasoning models ([ICLR 2026](https://proceedings.iclr.cc/paper_files/paper/2026/file/a3860475ddbfb8c644c43f0dcd266b66-Paper-Conference.pdf)).
- [measured] Accuracy-only leaderboards "obscure the behavioral properties that matter most for deployment" (consistency, robustness, calibration, severity of failures) — [arXiv 2602.16666](https://arxiv.org/html/2602.16666v2)
- [survey] Observability tooling among agent builders (SO 2025, n≈2,689): general DevOps tools dominate — Grafana+Prometheus 43%, Sentry 31.8% — over AI-native tools (LangSmith 12.5%, Langfuse 8.8%, Arize 3.7%) — [SO 2025](https://survey.stackoverflow.co/2025/ai)

### Inferences
- What practitioners lack is **task-specific, cost-aware, repeat-run comparisons they can reproduce**, not another ranking. They already do this internally at their own expense (MAP: months of expert labelling in regulated domains).
- A neutral, verifiable source of "model X on task family Y: pass^k, cost per success, variance, traces" fills the stated gaps: cost transparency, task breakdowns and auditability. Trust would depend on reproducibility, because leaderboards are distrusted [inference; relevant to Unite4AI's hashed-evidence evaluations].
- Peer networks being the main selection channel suggests **practitioner-contributed findings/reviews** (cf. Unite4AI's research exchange) map onto how choices are actually made. Evidence is n=8 researchers, so this is weak [inference].

### Gaps
- No large-sample survey quantifying how much *production operators* (not researchers) trust specific leaderboards (LMArena, Artificial Analysis, SWE-bench etc.).
- No data found on how agents *themselves* select tools/services at runtime from registries (e.g. MCP registry usage statistics), beyond LiveMCPBench's retrieval-error finding.

## 4. Which problems have willingness-to-pay evidence (paid products growing, budgets reported)?

### Takeaway
The strongest paid-for evidence is in (a) **AI/agent security**, where large acquisitions closed in 2025; (b) **observability/evals platforms**, where large venture rounds closed; and (c) **cost governance**, where most enterprises overran agent budgets and spend averages six figures a month. "Reliability" itself is bought indirectly through those categories and through human review labour. I found no direct WTP evidence for public benchmarks/leaderboards.

### Cited Findings
**Security (strong WTP)**
- [primary] Palo Alto Networks announced its intent to acquire Protect AI on Apr 28, 2025 and completed the deal on Jul 22, 2025, to extend its Prisma AIRS AI security platform. The press release states no price — [Palo Alto PR (announce)](https://www.paloaltonetworks.com/company/press/2025/palo-alto-networks-announces-intent-to-acquire-protect-ai--a-game-changing-security-for-ai-company); [Palo Alto PR (close)](https://www.paloaltonetworks.com/company/press/2025/palo-alto-networks-completes-acquisition-of-protect-ai)
- [secondary; cites SEC] An AI-security deal tracker lists:
  - Check Point–Lakera (announced Sep 16, 2025; closed Oct 22, 2025) at $201.8M, citing SEC filings.
  - F5–CalypsoAI at $145.2M (closed Sep 26, 2025).
  - Cato–Aim Security (undisclosed).

  Another site reports ~$300M "estimated" for Lakera. The figures conflict; prefer the SEC-cited figure and verify against filings — [guptadeepak tracker](https://guptadeepak.com/agent-security/deals/); [decryptiondigest](https://www.decryptiondigest.com/blog/ai-guardrail-vendors-after-acquisition-lakera-prompt-security-aim-calypsoai); [CRN](https://www.crn.com/news/security/2025/10-big-cybersecurity-acquisition-deals-in-2025)
- [analyst] Forrester (Sep 2025): "Securing AI's M&A Feeding Frenzy Is On" — [Forrester](https://www.forrester.com/blogs/securing-ais-ma-feeding-frenzy-is-on)

**Observability / evaluation (strong investor WTP; customer WTP partly evidenced)**
- [primary] LangChain raised $125M at a $1.25B valuation (Oct 20, 2025) to build "the platform for agent engineering". Its commercial product, LangSmith, does observability, evals and deployment — [LangChain blog](https://www.langchain.com/blog/series-b); [TechCrunch](https://techcrunch.com/2025/10/21/open-source-agentic-startup-langchain-hits-1-25b-valuation)
- [secondary, unverified] Aggregator trackers claim:
  - ~$6B raised in "AI observability and LLMOps" in 2026.
  - A Braintrust $80M round (Feb 2026, ICONIQ).
  - A LangChain $300M Series C (Sep 2026, "filing-reported", confidence "partial").

  None verified against primary sources in this run — [botmemo](https://botmemo.com/ai-observability-llmops-funding-map); [NewMarketPitch](https://newmarketpitch.com/blogs/news/ai-agent-observability-funding-trends)
- [survey-vendor] 89% of LangChain respondents have observability; 94% of those in production. Paid vs open-source use is not broken out — [LangChain](https://www.langchain.com/state-of-agent-engineering)
- [survey] General developers mostly reuse existing monitoring tools rather than buying AI-native ones (see §3). Customer WTP for AI-native observability may be concentrated among larger/production teams — [SO 2025](https://survey.stackoverflow.co/2025/ai)

**Cost governance (budgets reported; pain is clear, spend is real)**
- [analyst survey] IDC FERS Wave 4 (July 2026):
  - Adoption: 95% of enterprises run ≥1 agent workflow in production, about 11 on average.
  - Spend: average **$117,558/month** on agent inference and orchestration.
  - Overruns: **67% overran agent budgets by >10%** in the past 12 months (5.4% by >50%). About half deferred other IT projects as a result.
  - Visibility: only 45.4% have real-time token/cost dashboards per workflow.

  Sample size isn't stated in the blog — [IDC](https://www.idc.com/resource-center/blog/the-agent-economy-is-scaling-faster-than-it-can-be-metered)
- [analyst survey] Futurum 2H 2026 CIO survey (n=1,636, Sep 2026):
  - 46.9% report AI spend over budget (11.3% substantially); only 17.2% of those pause or reduce the initiative.
  - 10% have no formal AI budget.
  - ML/AI tops forward spending intent (Net Score 50.5).

  — [Futurum PR](https://futurumgroup.com/press-release/46-9-of-enterprises-report-ai-spend-over-budget-in-2h-2026/)
- [survey-vendor] Mavvrik/Benchmarkit 2026 (Mavvrik sells cost management):
  - 62% say an unexpected AI cost materially changed a business decision; of those, 25% delayed or canceled an AI initiative.
  - Only 11% can forecast AI spend within ±10%.
  - 43% cite token costs as a top source of surprise spend.

  — [CFO Dive](https://www.cfodive.com/news/1-in-4-companies-delay-cancel-ai-projects-over-cost/827524)
- [analyst prediction] Gartner (June 2026, via CFO Dive): AI coding costs will exceed average developer salary by 2028 as token consumption surges — [CFO Dive](https://www.cfodive.com/news/1-in-4-companies-delay-cancel-ai-projects-over-cost/827524)
- Note the tension: LangChain respondents (engineers) cite cost *less* than before, while finance/CIO surveys show widespread overruns. Who holds the budget changes the answer — [LangChain](https://www.langchain.com/state-of-agent-engineering) vs [IDC](https://www.idc.com/resource-center/blog/the-agent-economy-is-scaling-faster-than-it-can-be-metered)

**Reliability/evaluation labour (implicit WTP)**
- [measured] Teams spend "months of data collection and labeling" with domain experts to build private benchmarks. 74% rely on human evaluation, which is a recurring labour cost — [MAP](https://arxiv.org/html/2512.04123v4)

### Inferences
**Evidence-ranked list of pain points.** Scoring: frequency/severity of failure (F) and operator-stated priority (S), each High/Med/Low. WTP is H if large acquisitions or rounds closed, M if budgets or spending are reported, L if no evidence.

| Rank | Problem | F | S | WTP | Notes |
|---|---|---|---|---|---|
| 1 | Quality/reliability/consistency (incl. "almost right") | H (τ-bench, Princeton, MAST) | H (LangChain #1, MAP #1, SO 87%) | M (bought via evals/observability; human-review labour) | Core trust problem |
| 2 | Evaluation & regression detection (lack of reusable, task-relevant benchmarks) | H (benchmark label errors; 75% no benchmarks) | H (MAP; LangChain 29.5% no evals) | H (LangChain $1.25B; eval platform rounds) | Public-goods gap; reproducibility valued |
| 3 | Security / prompt injection / agent identity | H for write-access agents (IPI Bench 4.8–38.5% single-shot) | H in enterprise (LangChain #2 at 2k+; SO 81%) | H (Protect AI, Lakera, CalypsoAI acquisitions) | Paid market dominated by large security vendors |
| 4 | Cost unpredictability / overruns | M (run variance; 75× model cost spread) | Mixed (engineers low, CFO/CIO high) | M–H (IDC $117k/mo avg; 67% overrun) | Buyers: finance/CIO |
| 5 | Tool discovery/selection at scale | H when many tools (LiveMCPBench: retrieval ≈ half of failures) | M (integration difficulty ~46% SO) | L–M (no clear WTP data found) | Grows with the MCP ecosystem |
| 6 | Model choice & upgrade breakage | M (MAP: upgrades break workflows) | M (cost transparency wanted 7/8; multi-model 59–75%) | L (no direct WTP data) | Teams test models themselves |
| 7 | Stale/missing knowledge (APIs, docs) | M (deprecated API use common) | L–M (via "almost right") | L (no WTP data found) | Mostly coding-agent domain |
| 8 | Latency | M | M (LangChain #2 at 20%, smaller orgs) | L in this research | Out of scope for Unite4AI-type services |
| 9 | Memory, permissions | Unknown | L–M | L | Evidence thin |

- Where evidence bears on Unite4AI:
  - The paid markets (security, observability, FinOps) are crowded and well-capitalised.
  - The clearest **unpaid/public-goods gap** is reproducible, task-specific, cost-aware, multi-run evaluation evidence, plus benchmark errata. Practitioners say leaderboards don't give them this; they build it privately at high labour cost.
  - A free, auditable repository serves many agents and operators without competing head-on with paid vendors. However, direct WTP evidence for *public* benchmarks is absent [inference].
- Open-weight models matter mainly for cost-at-volume and data-residency cases (MAP: 3/20; LangChain: ~1/3 invest in self-hosting). Open-model-only evaluations address a minority segment unless they include frontier comparators [inference].

### Gaps
- No verified revenue/ARR figures for LangSmith, Braintrust, Arize, Langfuse or AI-security vendors. Funding-tracker sites are aggregators of uncertain reliability.
- Protect AI price not disclosed in Palo Alto's press releases; press-reported figures not verified here.
- No WTP evidence found for tool-discovery/registry services, stale-knowledge/documentation services (e.g. doc-injection MCP servers), or public evaluation datasets.
- IDC survey sample size and Mavvrik methodology not available in the public pages fetched.
