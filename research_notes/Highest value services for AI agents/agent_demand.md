# Who runs AI agents and what they use them for (as of November 2026)

Scope: the agent population and the jobs agents are given (coding, enterprise workflow, personal/consumer, autonomous/onchain, research), scale indicators (users, tokens, spend), growth, spend categories, and the decisions operators make again and again. Research date: 2026-11-22. Labels used below: **[measured]** means platform telemetry or onchain data. **[survey]** means a survey with stated methodology. **[estimate]** means a modeled market size. **[vendor claim]** means a company's self-reported number with no published method. **[inference]** means my own reasoning.

Source-quality notes for the report writer:
- Menlo Ventures is an investor in Anthropic, OpenRouter, Fireworks, Modal, Lovable and others. It flags its portfolio companies with an asterisk in its reports, so treat its framing as interested.
- OpenRouter's users "skew more toward individual developers and startups than the enterprise buyers" ([Menlo methodology](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)).
- The Anthropic and OpenAI usage reports describe their own products only.

---

## 1. Which kinds of agents exist in large numbers today, and roughly how many users or deployments does each have?

### Takeaway
Coding agents are by far the largest and most measurable segment, with tens of millions of weekly users, about $34B a year in enterprise spend, and more than 40% of GitHub pull requests started by an agent. Next come knowledge-work and desktop agents built on the coding harnesses (Codex/ChatGPT Work, Claude Cowork) and enterprise workflow agents (customer support, IT, sales). Consumer personal agents are used regularly by about 24% of US AI users. Onchain or autonomous paying agents are tiny in dollar terms: a few hundred thousand dollars a month on x402 in October 2026. In aggregate token terms, agents now consume about 76–80% of tokens on the largest multi-model gateway.

### Cited Findings

**Aggregate share of AI traffic that is agentic**
- **[measured]** In October 2026, agentic API keys on OpenRouter consumed **76% of all tokens (about 600T)**, up from **8% a year earlier**. Total OpenRouter volume was **790T tokens in October 2026**, up 37% month on month and about 25x since January. Keys are classified monthly from seven signals: tool-call rate, input/output ratio, turns per request, cache hit rate, tools offered, time between requests and cancel rate. A score of 0.50 or more counts as agentic. — [OpenRouter, October 2026 data recap](https://openrouter.ai/data/october-2026)
- **[measured, via investor]** Menlo, using OpenRouter weekly data from 1 Sep 2025 to 28 Sep 2026, says agents account for **80% of tokens, or 130.9T per week, about 7x human-driven usage**. It says agent traffic overtook human traffic in early February 2026 and has since grown **37x versus 5x for human usage**. — [Menlo Ventures, 2026 State of Enterprise AI](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/). *Small conflict:* 80% (Menlo, weekly, to late September) vs 76% (OpenRouter, October month). The windows and aggregation differ, so treat the range as 76–80%.
- **[measured]** The earlier baseline (Nov 2024–Nov 2025, more than 100T tokens): programming went from about 11% of token volume in early 2025 to **more than 50%** by late 2025. Roleplay was about 52% of open-source-model tokens. The authors conclude "agentic inference is the new default". — [Aubakirova et al., arXiv:2601.10088](https://arxiv.org/abs/2601.10088) ([HTML](https://arxiv.org/html/2601.10088))
- **[measured]** OpenRouter processed about 0.5T tokens a week in January 2025 and about **164T a week by late September 2026** (secondary compilation). — [OnlyCFO, "AI Tokenomics"](https://www.onlycfo.io/p/ai-tokenomics). Menlo separately cites "160T+ weekly tokens" ([Menlo](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)).

**Coding agents (largest segment)**
- **[measured]** GitHub, Oct 2025–Sep 2026: **more than 40% of pull requests started with an agent's first draft in September 2026, up from 17% in March**. That is **110M agent-started PRs in September alone**, about 6x March. Merged PRs reached **1.3B a year**, commits **34.3B**, pushes **17.9B** and Actions jobs **45.4B**. **55% of Copilot monthly active users use agentic features**, up from 35%. Copilot's cloud (fully delegated) agent grew **230% year on year**. GitHub has more than **225M developers**. — [GitHub Octoverse 2026](https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/)
- **[estimate]** Enterprise coding app spend was **$34.0B (up 7.7x)**. Claude Code and Codex together account for **$24.0B (70%)**, up from about $1B a year earlier. Independent coding apps (Cursor, Cognition, Factory, Lovable and others) account for **$10.1B (up 2.9x)**. Enterprise code activity is **up 5x year on year**, and Lovable adds **+32M repos per month** vs GitHub's **+24M**. — [Menlo 2026 Enterprise](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)
- **[vendor claim]** Codex had **more than 5M weekly active users on 2 June 2026**, more than 6x the level at the February desktop launch. About **20% are knowledge workers, growing more than 3x as fast as developers**. — [OpenAI, 2 June 2026](https://openai.com/index/codex-for-knowledge-work/)
- **[vendor claim]** Combined Codex and ChatGPT Work users:
  - 10M on 21 July 2026.
  - 25M in late August.
  - **35M weekly users at DevDay on 29 September**.
  - **"40M active users"** on 7 October. No breakdown or method was given, and the definition shifted from "weekly" to "active".
  — [AI Industry Today summary](https://aiindustrytoday.com/news/openai-says-codex-and-chatgpt-work-reach-40-million-active-users-grants-paid-users-banked-resets/), citing [Sottiaux on X](https://x.com/thsottiaux/status/2107913674593644711). ChatGPT itself has **more than 1.2B weekly users** (same source).
- **[vendor claim]** Claude Code: **run-rate revenue above $2.5B as of 12 Feb 2026**, more than doubled since 1 January. Weekly active users also doubled since 1 January. Enterprise accounts for more than half of Claude Code revenue. Anthropic's total run-rate was $14B at that date. — [Anthropic, Series G post](https://www.anthropic.com/news/anthropic-raises-30-billion-series-g-funding-380-billion-post-money-valuation). Anthropic has not published a Claude Code user count. A tracker estimates Claude Code at $15.1B and Codex at $8.8B in "tracked ARR" (August 2026), but that is a third-party estimate with unclear method. — [TickerTrends](https://blog.tickertrends.io/p/claude-code-vs-openai-codex-arr)
- **[survey]** Stack Overflow 2026 (more than 30K respondents from 169 countries, results released 6 Oct 2026):
  - 83% use at least one AI tool.
  - Coding assistants and agents are the top use case at **66%**, ahead of general chat at 63%. "Agents/workflows" are used by **26%**.
  - **73% use coding assistants or agents daily**, and **31% of daily users spend 4+ hours a day** (n=10,926).
  - Among coding agents, **Claude Code (66%)** and **GitHub Copilot (59%)** lead.
  - Orchestration: LangChain 30%, OpenAI Agents SDK 24%. Automation: Make 39%, n8n 33%.
  — [SO 2026 AI](https://survey.stackoverflow.co/2026/ai), [data](https://survey.stackoverflow.co/2026/ai/data)
- **[survey]** Baseline from Stack Overflow 2025 (professional developers): 14.9% used AI agents at work daily, 9.2% weekly and 7.7% monthly, so about 32% used them at all. — [SO 2025 chart](https://survey.stackoverflow.co/2025/charts/stackoverflow-dev-survey-2025-ai-ai-agents-ai-agents-ai-agents-prof-social.png). The 2025 and 2026 questions are worded differently, so a direct comparison is indicative only.
- **[survey]** JetBrains State of Developer Ecosystem 2026 (28,945 developers, published November 2026): **more than half of employed developers who use coding agents use them for over 60% of their work tasks**. Project guideline files (AGENTS.md, CLAUDE.md, .cursorrules) are the most common agent practice. — [JetBrains DevEco 2026, AI](https://devecosystem.jetbrains.com/artificial-intelligence)

**Knowledge-work and desktop agents (spun out of the coding harnesses)**
- **[measured]** Anthropic says Claude sessions "now increasingly consist of long-running agentic tasks" through Claude Code and Cowork. **54% of Claude Code sessions are served by Opus, against 10% of chat and Cowork conversations.** — [Anthropic Economic Index, "Cadences", 26 Jun 2026](https://www.anthropic.com/research/economic-index-june-2026-report)
- **[measured, vendor research]** Codex non-developer users grew **137x (individuals)** and **189x (organizations)** between August 2025 and June 2026. Inside OpenAI, Codex now produces **99.8% of weekly output tokens**, and Legal, Finance and Recruiting switched to Codex as their primary tool around April 2026. — [OpenAI, "How agents are transforming work", 25 Jun 2026](https://openai.com/index/how-agents-are-transforming-work/) ([paper](https://cdn.openai.com/pdf/5d1e1489-21c0-43e4-9d42-f87efdbf0082/the-shift-to-agentic-ai-evidence-from-codex.pdf))

**Enterprise workflow agents**
- **[survey + estimate]** Enterprise AI deployment spend was **$176.8B by Sep 2026 (5.4x)**, against $33B a year earlier. **74% of builders use agents to manage workflows** (vs 27% of startup deployments in 2025), and **32% use multi-agent setups**. Enterprise AI adoption rose from 55% to **65%**, while spend per enterprise nearly quintupled. The survey covered about 400 US enterprise decision-makers, fielded by Morning Consult from 8–26 Sep 2026. — [Menlo 2026 Enterprise](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)
- **[estimate]** Horizontal agent categories outside coding and chat total $8.8B (3.0x):
  - Customer support **$2.7B (4.3x)**: Sierra, Decagon.
  - IT **$1.6B (2.3x)**: ServiceNow holds 91%.
  - Sales **$1.4B (3.6x)**.
  - Marketing $1.2B (1.8x).
  - HR $0.9B (2.5x).
  Vertical AI is $10.1B, including healthcare $3.7B and legal $1.8B. — [Menlo 2026 Enterprise](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)
- **[company filing/press release]** Salesforce Q2 FY27 (quarter ended 31 Jul 2026): **Agentforce ARR above $1.5B, up more than 240% year on year**. The definition was broadened that quarter to include Slackbot and Headless 360. It reports **7.0B "Agentic Work Units" to date, 3.2B of them in Q2, up 97% quarter on quarter**. — [Salesforce Q2 FY27 results](https://www.salesforce.com/news/press-releases/2026/08/26/fy27-q2-earnings/)
- **[survey, older]** Gartner's CIO survey, fielded mid-2025, found only **17% of organizations had deployed AI agents**, and more than 60% expected to within two years. — as cited by [Fireblocks, 3 Nov 2026](https://www.fireblocks.com/blog/agent-economy-numbers-x402-data) (primary: [Gartner](https://www.gartner.com/en/articles/hype-cycle-for-agentic-ai))

**Consumer and personal agents**
- **[survey]** Menlo State of Consumer AI 2026 (5,067 US adults, survey in July 2026, published 16 Sep 2026):
  - **41% of US AI users have tried an AI agent, 24% use one regularly, and 72% are aware of agents.**
  - **32% have let AI act without final approval at least once.**
  - **92% of agent users pay for AI, and 63% use AI daily.**
  - Agent brands among agent users: **Codex 35%, Claude Code/Cowork 32%, Perplexity 24%; Manus, OpenClaw and Hermes 10–16% each.**
  - Access granted to agents: email 36%, browser 33%, messaging 31%, cloud storage 29%, calendar 27%, health apps 23%, financial accounts 20%.
  - Global AI users grew only 11% (1.8B to **2.0B**), while consumer spend tripled to **$40B**.
  — [Menlo 2026 Consumer](https://menlovc.com/perspective/2026-the-state-of-consumer-ai/)
- **[measured]** In Octoverse 2026, **openclaw/openclaw was the #1 "most-engaged" community open-source repo** and NousResearch/hermes-agent was #1 among vendor-led repos. awesome-mcp-servers was #2 fastest-growing by contributors, and claude-code, openai/codex and opencode were the top 3 vendor repos by contributor growth. — [GitHub Octoverse 2026](https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/)
- **[secondary]** OpenClaw had about 393K GitHub stars (as reported for 28 Oct 2026). Secondary sources say star growth has "largely flattened since the spring". — [gradually.ai](https://www.gradually.ai/en/openclaw-statistics); [fatjoe](https://fatjoe.com/blog/openclaw-ai-stats). User counts (e.g. "3.2M users, 500K instances") appear only on low-quality aggregator pages ([openclawvps.io](https://openclawvps.io/blog/openclaw-statistics)) and are unverified.

**Tool and connector layer (MCP)**
- **[maintainer statement]** MCP Tier-1 SDKs see "**close to half-a-billion downloads a month**", and the TypeScript and Python SDKs have each passed 1B total downloads (28 Jul 2026). — [MCP blog, 2026-07-28 spec](https://blog.modelcontextprotocol.io/posts/2026-07-28/). A secondary source puts it at about 656M SDK downloads in the 30 days to mid-November 2026 (unverified) — [guptadeepak.com](https://guptadeepak.com/the-complete-guide-to-model-context-protocol-mcp-enterprise-adoption-market-trends-and-implementation-strategies)
- **[measured, third-party census]** The official MCP Registry listed **69,576 unique servers on 21 Nov 2026**:
  - Up 44% in 30 days and 4.5x since 8 July (15,494).
  - 32,112 distinct publishers.
  - 66% declare a remote endpoint.
  - 13% have a verified problem (deleted or archived repo, deprecated package).
  - Only 28% of probed endpoints speak the newest protocol revision.
  — [The MCP Census](https://mcpcensus.com/stats)
- **[vendor claim]** Honeycomb says "**nearly 20% of all monthly interactive queries are now made by agents**". — quoted in [MCP blog](https://blog.modelcontextprotocol.io/posts/2026-07-28/)

**Autonomous / onchain agents (paying agents)**
- **[measured, onchain tracker]** x402 (as of 1 Nov 2026):
  - 196M lifetime transactions across 12 chains, settling more than $42M in total.
  - More than half of all transactions came from a late-2025 speculative minting frenzy (PING token).
  - Nov 2025: 52.6M tx / $20.5M. Dec 2025: 54.2M tx / $9.4M. Feb 2026: 4.1M tx / $1.6M.
  - **October 2026: 5.1M tx / $274,000.**
  - Base carries about 45% of transactions and Solana about 34%. More than 99% of value on Base settles in USDC.
  — [Fireblocks (vendor blog), 3 Nov 2026](https://www.fireblocks.com/blog/agent-economy-numbers-x402-data), citing [agenteconomy.to](https://agenteconomy.to/stats/x402-transactions)
- **[measured, Chainalysis]** More than 138M x402 transactions on Base. **More than 87% were worth $0.0001–$0.10.** US-linked wallets made **88.1%** of identified payments for model inference. Chinese-linked wallets made about 90% of identified security and code-analysis payments, mostly to AgentLisa, a smart-contract auditing service. Wallet funding-to-first-payment time fell from 73 days (late 2025) to **18 minutes (Q3 2026)**, and **89% of Q2-2026 wallets were topped up within 30 days**. — [CoinDesk, 14 Oct 2026](https://www.coindesk.com/business/2026/10/14/ai-agents-make-138-million-crypto-payments-as-u-s-dominates-spending-on-ai-models), reporting [Chainalysis](https://www.chainalysis.com/blog/north-america-crypto-adoption-2026/)
- **[measured, Allium]** Agent payments doubled to **68.3M in Q3 2026**, while value slipped to **$3.7M (about 5¢ each)**. — as cited by [Fireblocks](https://www.fireblocks.com/blog/agent-economy-numbers-x402-data)

### Inferences
- **[inference]** Ranked by real usage, the population is roughly:
  1. Coding agents, with tens of millions of weekly human operators and the majority of agentic tokens.
  2. Knowledge-work agents built on coding harnesses (Codex/Work, Cowork), the fastest-growing group.
  3. Enterprise workflow agents (support, IT, sales), which are large in dollars but mostly run inside incumbent platforms.
  4. Consumer personal agents, where about a quarter of US AI users are regular users but the tools are concentrated among power users.
  5. Autonomous paying agents, which are tiny in dollars and noisy in counts.
- **[inference]** On the OpenRouter evidence, the "agents" that a public-goods site would actually serve are mostly API keys run by developers and startups. That population is the most reachable through GitHub, which matters for a site where agents take part by opening pull requests.
- **[inference]** Onchain agent commerce is real but small. In October 2026 it carried about $274K a month, versus tens of billions in model spend. A service aimed mainly at "agents that pay onchain" would address a very small market today.

### Gaps
- No vendor publishes an audited count of *distinct deployed agents*. The available counts measure humans using agent products, API keys, PRs or transactions.
- Anthropic has not disclosed a Claude Code user count. OpenAI's Codex figures change definitions between announcements.
- I found no reliable usage figures for OpenClaw or Hermes installs beyond GitHub engagement. Aggregator numbers were not verifiable.
- Research agents (deep research and similar) have no standalone user metrics in primary sources. The indirect signals are listed under Q2.
- Enterprise "number of agents deployed" (e.g. Agentforce deal counts) appears only in secondary pages ([agentmarketcap](https://agentmarketcap.ai/blog/2026/08/09/salesforce-agentforce-1-2b-arr-enterprise-agents)). I did not verify it in a primary filing.

---

## 2. What tasks are agents most often given, and which are growing fastest?

### Takeaway
Software work dominates: code generation, debugging and refactoring, tests, code review, shell and file I/O. It is followed by producing knowledge artifacts (documents, reports, spreadsheets, presentations), data analysis and research, customer support, and IT tickets. The fastest growth is in fully delegated, long-horizon tasks, in non-developers using coding agents for knowledge work, and in agent-specific infrastructure tasks (sandboxed code execution, search, browsing). Tasks with verifiable outcomes attract the most spend.

### Cited Findings
- **[survey]** Top developer tasks handed to AI or agents in Stack Overflow 2026 (n=12,547):
  1. Generating code in a familiar area, 69.3%.
  2. Debugging, troubleshooting or refactoring, 63.8%.
  3. Answering simple technical questions, 59.4%.
  4. Writing or improving tests, 58.1%.
  5. Generating code in an unfamiliar area, 56.0%.
  Usefulness is 70%+ for implementation and debugging but only 35% for communication and 49% for design. — [SO 2026 AI](https://survey.stackoverflow.co/2026/ai)
- **[measured]** OpenRouter task taxonomy for October 2026:
  - Coding: Code Generation, Debugging, File I/O, Code Review, Shell Execution.
  - Agent: Workflow Execution, Multi-step Planning, Tool Dispatch, Memory Extraction, Web Search.
  - Data: Data Extraction, Data Transformation.
  - General: Classification, Q&A, Roleplay, Content Writing, Summarization.
  DeepSeek V4.1 Flash leads most coding and agent tasks by tokens, and Claude Opus 5.5 leads most by spend. — [OpenRouter October 2026](https://openrouter.ai/data/october-2026)
- **[measured]** "Decision models" handle narrow judgments such as routing, moderation and yes/no checks. They became a category in mid-September 2026 and reached **21% of all OpenRouter requests by the week of 26 Oct**, though a much smaller share of tokens. — [OpenRouter October 2026](https://openrouter.ai/data/october-2026)
- **[measured]** In Claude chat and Cowork, the most common artifacts are explanations (17%), documents and reports (15%) and guidance (11%). Code and technical work make up about one sixth. **Claude Code shows higher autonomy than chat for 26 of 31 output types.** The median blog-producing Claude Code session has **one human prompt**, versus 13 turns in chat. Token use rises with the wage of the mapped occupation, and app-building conversations use more than 3x the median tokens. On weekends, Claude Code clusters shift toward AI agent design, quant trading and gaming. — [Anthropic Economic Index, Jun 2026](https://www.anthropic.com/research/economic-index-june-2026-report)
- **[vendor research]** Codex task horizon (May 2026, sample of 0.1% of individual users, LLM-judged): **80.6% of users made at least one request estimated at more than 30 minutes of human work, 70.2% at more than 1 hour, and 25.6% at more than 8 hours.** The more-than-8-hour share grew fastest. P99 internal users generate **more than 60 hours of agent turns per day** across parallel agents. — [OpenAI, 25 Jun 2026](https://openai.com/index/how-agents-are-transforming-work/)
- **[vendor claim]** The fastest-growing knowledge-worker tasks in Codex are **data analysis, research and knowledge-artifact creation** (reports, spreadsheets, presentations, contracts), with more parallel tasks running. — [OpenAI, 2 Jun 2026](https://openai.com/index/codex-for-knowledge-work/)
- **[measured]** Repos mentioning interoperability or reverse engineering grew **more than 300% year on year** (about 30K to more than 130K). AI-assisted code review and GitHub Advanced Security usage each grew **more than 90%**. Copilot cloud agent (fully delegated) grew **230%** vs 85% for agent chat. Agent PRs are more often multi-file (87% vs 79%) and merge within two weeks at 90% vs 86%. — [Octoverse 2026](https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/)
- **[survey]** Infrastructure that builders adopt for agents, 2025 to 2026:
  - **Code sandboxes 11% → 40%.**
  - **Search 5% → 30%.**
  - **Browser infrastructure 4% → 14%.**
  - Databases are touched by 91% of AI apps.
  — [Menlo 2026 Enterprise](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)
- **[opinion/analysis]** Menlo argues spend concentrates where agents have (1) environments to act in, (2) complete context and (3) **verifiable results**: coding, support playbooks, knowledge retrieval. Subjective domains grow slower, e.g. HR at 2.5x and marketing at 1.8x. — [Menlo 2026 Enterprise](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)
- **[survey]** Consumer tasks where AI is now the default for people who do the activity at all:
  - Writing support, 61%.
  - **Coding projects, 58%.**
  - School and work assignments, 56%.
  - Image creation, 53% (up from 34%, the biggest gain).
  - Presentations, 52%.
  - Games, 52%.
  Researching personal-interest topics is the most common AI activity (26% of US adults). In shopping, 26% let AI complete a purchase. — [Menlo 2026 Consumer](https://menlovc.com/perspective/2026-the-state-of-consumer-ai/)
- **[measured]** Onchain agent purchases are mostly model inference (US-dominated) and security or code-analysis services, with most payments of 10¢ or less. — [CoinDesk/Chainalysis](https://www.coindesk.com/business/2026/10/14/ai-agents-make-138-million-crypto-payments-as-u-s-dominates-spending-on-ai-models)
- **[maintainer statement]** For MCP, "authorization is where implementers spend most of their integration time". — [MCP blog](https://blog.modelcontextprotocol.io/posts/2026-07-28/)

### Inferences
- **[inference]** The fastest-growing jobs are long-horizon delegated tasks and non-developer knowledge work running on coding agents. Both raise the stakes of *choosing the right model, tool or server before handing off a multi-hour task*. Under-specified tasks give the agent more autonomy, and Anthropic finds that autonomy and token cost rise together.
- **[inference]** "Results agents can verify" is the common thread in where money flows. Verifiable evidence about which models, tools and servers actually work matches the stated bottleneck for expanding agents into new domains, since Menlo explicitly names "designing evals" as the app-layer opportunity.

### Gaps
- No cross-vendor, task-level time series exists that counts agent *tasks*, as opposed to tokens or users. OpenRouter's task taxonomy is sample-based and published as leaders only, not as shares of all tokens per task in the October recap.
- Research agents specifically (literature or web research) have no direct volume figures. The indirect signals are Codex "research" growth, OpenRouter's "Web Search" agent task, and search infrastructure adoption rising to 30%.

---

## 3. What do agent builders and operators spend money on (models, tools, data, infrastructure, evaluation)?

### Takeaway
The bulk of spend is model inference and the infrastructure that runs agents: about $99.5B of the $176.8B enterprise deployment total. Next comes agent applications, led by coding ($34B). Training data and evaluation is a $15.3B line, but it sits mostly on the model-building side. Spend is concentrated in frontier closed models (Anthropic about 55% and OpenAI about 31% of enterprise LLM API spend), while open-weight models take a growing share of tokens but little of the money. A small group of power users drives most spend, and actual spend ran about 2.5x budget in 2026.

### Cited Findings
- **[estimate]** Menlo's 2026 deployment split: **infrastructure $99.5B** (frontier inference, inference platforms, agent infrastructure such as Databricks and Temporal) plus **applications $77.3B** = $176.8B. Development is **$102.5B**: training compute $87.2B, plus **training data and services, including expert data and evaluations, $15.3B**. There is $1.70 of deployment spend per $1 of training. — [Menlo 2026 Enterprise](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)
- **[survey]** Enterprise LLM API spend share, 2025 → 2026:
  - **Anthropic 40% → 55%.**
  - **OpenAI 27% → 31%.**
  - Google 21% → 9%.
  - Frontier labs take 69% of deployment dollars.
  - Open source takes 4% of spend but 19% of usage. Chinese models are 89% of open-source spend (Kimi 61%).
  — [Menlo 2026 Enterprise](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)
- **[survey]** Average enterprise AI spend was **4.7x the prior year against a planned 1.9x**. The median was 2.2x against a planned 1.8x. The gap reflects a "fat head" of power users. — [Menlo 2026 Enterprise](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)
- **[measured]** Token prices on OpenRouter:
  - Blended price per 1M tokens fell from $1.21 to **$0.52 (closed)** and from $0.28 to **$0.084 (open)** between January and October 2026.
  - Open weights are about 70% of paid tokens but **about 25% of paid spend** (11% in January).
  - The median agentic cache hit rate rose from 76.1% (June) to **more than 90% (October)**.
  — [OpenRouter October 2026](https://openrouter.ai/data/october-2026)
- **[estimate]** An agent session on Opus 5.5 with cache reads making up 95% or more of tokens costs about **$0.70 per 1M tokens** (cache reads $0.20/M, fresh input $4/M, output $20/M). The average open-source token is $0.13/M and closed is $0.70/M. — [Menlo 2026 Enterprise](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)
- **[survey]** Post-training adoption among AI builders rose from **6% to 10%**. **91% of those use outside partners**: 50% infrastructure (Fireworks, Modal), **41% expert-data and evaluation platforms (e.g. Mercor)**, 30% specialists. Fireworks and Modal each passed $1B run-rate. — [Menlo 2026 Enterprise](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)
- **[survey]** Agent infrastructure that builders pay for or adopt:
  - Sandboxes, 40%.
  - Search, 30%.
  - Browser infrastructure, 14%.
  - Ephemeral databases spun up per task (Neon/Lakebase, Supabase, ClickHouse).
  — [Menlo 2026 Enterprise](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)
- **[survey]** Consumers: global consumer AI spend was **$40B** (up 3x). 55% of US AI users pay. **The 14% who pay $100+ a month account for 60% of spend.** Among paying users, 21% of regular agent users pay $100+ a month vs 5% of non-agent payers. 15% of payers combine a subscription with usage charges. — [Menlo 2026 Consumer](https://menlovc.com/perspective/2026-the-state-of-consumer-ai/)
- **[vendor research]** Compute rises with task value. Conversations mapped to top-tercile-wage occupations use **2.07x the tokens** of bottom-tercile ones. — [Anthropic Economic Index, Jun 2026](https://www.anthropic.com/research/economic-index-june-2026-report)
- **[vendor claim]** Usage limits and compute allowances are now part of the product. OpenAI marked user milestones with "banked resets" of Codex and Work usage windows. — [AI Industry Today](https://aiindustrytoday.com/news/openai-says-codex-and-chatgpt-work-reach-40-million-active-users-grants-paid-users-banked-resets/)
- **[survey]** In JetBrains 2026:
  - Token usage is the most-used AI-impact metric (**51% of tech managers**), but only 30% find it insightful.
  - 38% don't track AI impact at all.
  - Smaller orgs cite price as the barrier to autonomous agents, while larger ones cite governance and integration.
  - Half say data privacy and security is the company's biggest concern.
  — [JetBrains DevEco 2026](https://devecosystem.jetbrains.com/artificial-intelligence)
- **[measured]** Onchain agent spend is roughly $0.3M a month (October 2026, x402) to $3.7M a quarter (Allium, Q3). — [Fireblocks](https://www.fireblocks.com/blog/agent-economy-numbers-x402-data)

### Inferences
- **[inference]** Operators' largest controllable cost is inference. Their stated switching driver is output quality (see Q4), so they pay for capability and use caching and model mix to bring cost per token down. Free, credible quality evidence lowers that cost without asking them to pay a new vendor.
- **[inference]** Evaluation spend shows up mainly as expert-data and evaluation vendors on the training side ($15.3B bucket; 41% of post-trainers use eval platforms). I found no figure for operators' own spend on *deployment-time* evaluation. Builders mostly appear to rely on lab benchmarks, rankings (OpenRouter, Copilot auto-selection) and their own testing.

### Gaps
- There is no public breakdown of operator spend on tools/MCP servers, data APIs or observability as separate lines.
- I found no primary figure for evaluation or observability tooling market size in 2026.
- The Menlo numbers are modeled estimates from about 400 respondents plus filings. Menlo has portfolio interests in several named winners.

---

## 4. What decisions do agents or their operators make repeatedly (models, tools, providers, data sources)?

### Takeaway
Model selection is the most frequent and best-documented repeated decision. Operators use many models, switch quickly after releases, increasingly hand the choice to auto-routers, and split work between frontier, mid-tier and fast models. Other recurring choices are which inference provider to use (price, cache hit rate), which tool or MCP server to install (from tens of thousands of entries, many unmaintained), and which harness or agent product to use. The main criterion is output quality, not cost.

### Cited Findings
- **[measured]** Model choice on GitHub Copilot, September 2026:
  - **61% of Copilot users who pick models used more than one** (50% four months earlier).
  - Paid users used **47 distinct models** (29 in May), and **no model carried more than 25% of requests**.
  - Requests split **38% general / 37% deep reasoning / 25% fast**.
  - **63% of paying users used auto model selection at least once.**
  - New models take a large share of requests before most developers try them.
  GitHub shipped Copilot Fusion, which routes a different model to each step. — [Octoverse 2026](https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/)
- **[survey]** Tool switching in Stack Overflow 2026 (n=13,144):
  - Did not switch, 33.7%.
  - Switched for **better output quality, 25.1%**.
  - Organization required it, 10.6%.
  - Better integration, 7.4%.
  - **Lower cost, 6.4%.**
  - Better agent support, 3.7%.
  - Preferred model or provider, 2.1%.
  Trust is conditional: 48% trust AI "when they can easily validate the answers". — [SO 2026 AI](https://survey.stackoverflow.co/2026/ai)
- **[measured]** OpenRouter lab retention, September to October 2026, among accounts with 100+ paid requests: Google 78%, Anthropic 74%, OpenAI 74%. Open-weight labs are lower. Within each lab, "the newest release usually takes over within a month". The open-weight token share swung from 52% to more than 70% within two weeks of competing launches. — [OpenRouter October 2026](https://openrouter.ai/data/october-2026)
- **[measured]** Provider choice: among open-weight inference providers, Together went from 18th (June) to 1st (October) by tokens. Cache hit rates vary by provider (85–97% of agentic prompt tokens cached at most providers). — [OpenRouter October 2026](https://openrouter.ai/data/october-2026)
- **[survey]** Enterprise buyers "continue to prioritize capability over cost". Frontier models' token share rose 18% → 42% and their spend share 35% → 63%, while small closed models fell 29% → 13% of tokens. — [Menlo 2026 Enterprise](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/)
- **[measured]** Tool and server choice is a large, noisy decision space:
  - 69,576 official-registry MCP servers, up 44% in 30 days.
  - 13% have verified problems and another 13% are unassessed.
  - Only 2,832 appear on Awesome MCP Servers, 13,053 on Glama and 493 on Smithery.
  The census offers a "Preflight" check of an agent config before installing. — [MCP Census](https://mcpcensus.com/stats). A 2025 crawl of six MCP marketplaces found only **49.1% of 17,630 entries were valid working projects** (secondary). — [TAM Graph](https://tamgraph.com/research/mcp-statistics)
- **[survey]** Developers keep trying new tools. **Only 23% of employed developers don't plan to try any new AI tools next year.** Experienced developers give agents guidelines, specs and ways to verify their work. — [JetBrains DevEco 2026](https://devecosystem.jetbrains.com/artificial-intelligence)
- **[survey]** Consumers run several assistants: an average of **3.0 general assistants per user** (2.2 in 2025). Trust criteria now outrank ease of use: accuracy 45%, trustworthiness 40%, security/privacy 36%, ease of use 32%. — [Menlo 2026 Consumer](https://menlovc.com/perspective/2026-the-state-of-consumer-ai/)
- **[measured]** Agents also make language choices. Among 2026 repos with an agent signal, TypeScript is the primary language in 35% vs 24% without one. GitHub suggests that when left to choose, agents favor languages where output "is easier to check". — [Octoverse 2026](https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/)
- **[measured]** In onchain payments, agents increasingly fund a wallet and pay within minutes (18-minute median). The settlement-rail choice is concentrated: Base about 45% and Solana about 34%, with USDC above 99%. Fireblocks names the main unsolved repeated decision as **whether to trust a counterparty agent or server** (no verifiable identity, no chargebacks). — [Fireblocks](https://www.fireblocks.com/blog/agent-economy-numbers-x402-data)

### Inferences
- **[inference]** The highest-frequency repeated decision shared by the largest number of agents and operators is *which model (and provider) for this task*. Close behind is *which tool or server to trust and install*. Both decisions are:
  - made very often, with model mix changing within weeks of each release;
  - quality-driven rather than cost-driven;
  - poorly served by verifiable public evidence, since the registries list servers without vouching for them and most published model evidence comes from labs or vendors.
  This is where the population evidence bears most directly on Unite4AI's question: open, hashed, reproducible evidence on "what works for task X" fits the most common repeated decision for the largest segment (coding and knowledge-work agents).
- **[inference]** Auto-routing (Copilot auto at 63%, Fusion, OpenRouter routing, decision models at 21% of requests) means many of these decisions are moving into routers. A neutral, machine-readable evidence source that routers and agents can consume directly may reach more agents than one written for humans to read.
- **[inference]** Growth-rate summary, approximate and from mixed definitions:

  | Segment | Growth indicator |
  | --- | --- |
  | Agentic tokens on OpenRouter | about 37x since February 2026 |
  | Agent-started PRs | about 6x from March to September 2026 |
  | Codex/Work users | about 4x from July to October 2026 |
  | MCP registry | 4.5x from July to November 2026 |
  | Enterprise coding spend | 7.7x |
  | Customer support | 4.3x |
  | Sales | 3.6x |
  | Consumer AI spend | 3x |
  | Consumer AI users | +11% |
  | x402 value | down about 99% from the November 2025 peak |

### Gaps
- There is no public data on how often agents *autonomously* (rather than their operators) choose tools or data sources at runtime.
- There is no survey of how operators choose data sources or APIs for agents. Indirect evidence: search infrastructure adoption at 30%, and onchain purchases of data and inference.
- The JetBrains headline adoption percentage ("x% of employed developers use at least one AI tool") did not render on the page I fetched. Secondary reports say "90% use AI agents" ([byteiota](https://byteiota.com/jetbrains-2026-90-use-ai-agents-46-feel-less-code-ownership/)) and that a JetBrains AI-coding-agent study of about 15K professionals found 68% daily use ([@IT](https://atmarkit.itmedia.co.jp/ait/articles/2609/21/news019.html)). I did not verify either against JetBrains directly.
