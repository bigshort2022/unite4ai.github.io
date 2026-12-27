# Services AI agents and their operators already use or pay for — competitive landscape (as of November 2026)

Research window: sources retrieved 2026-11-22. No accounts created, no keys used, nothing paid. "Company-reported" = the vendor's own claim, not independently audited. "Third-party estimate" = analyst/tracker modelling, not a filing. Payments/identity were covered earlier in `reports/Global Exchange competitor landscape.md` (x402, AP2, Nevermined, Skyfire, Virtuals ACP, Olas, etc.); section 4 below only adds adoption numbers that report lacks.

## 1. Discovery and registries: MCP registries, skills marketplaces, llms.txt, agent directories

### Takeaway
Supply of agent-callable tools has exploded (tens of thousands of MCP servers, ~1.5M indexed skills), but almost no registry measures *use* or *quality*: the official MCP Registry records no usage at all, the big directories count stars or their own page views, and only client-embedded marketplaces (Cline, Docker, skills.sh CLI telemetry) count installs. The commercial "hosted MCP connection" layer is consolidating (Smithery shut its proxy and was absorbed by Arcade on 2026-10-31), while discovery itself is mostly free.

### Cited Findings

**Official MCP Registry (open source, run by the MCP project)**
- Measured count, 12–16 Nov 2026: 62,550 servers (latest version of each); 61,569 active / 981 deprecated; 42,197 remote (served from a URL); 16,482 npm, 5,398 PyPI, 1,769 OCI, 1,692 MCPB; 28,675 published a latest version in the previous 30 days. The registry "keeps no usage at all" and returns no total (counted by walking 626 pages). — [hedwigai, "MCP Registries Compared", read 12–16 Nov 2026](https://www.hedwigai.com/blog/mcp-registries)
- Growth trajectory from independent counts (all walk the public API; methods differ): 35,286 active servers on 24 Sep 2026 — [TAM Graph](https://tamgraph.com/research/mcp-statistics); 36,863 on 14 Oct 2026 — [The Agent Forge census](https://theagentforge.io/reports/mcp-registry-census-2026-10); 59,603 entries with 16,282 added in October alone — [DEV Community count](https://dev.to/fast_data_asap/i-counted-every-server-in-the-official-mcp-registry-59603-entries-and-october-alone-added-16282-1jlj); 61,855 (15 Nov) — [DEV/serverdex](https://dev.to/serverdex/the-state-of-mcp-servers-i-analyzed-all-61855-of-them-475j).
- **Conflict:** agenteconomy.to reports exactly 40,000 official-registry servers on 21 Nov 2026 ([agenteconomy.to](https://agenteconomy.to/stats/how-many-mcp-servers-are-there)) versus 62,550 a week earlier at hedwigai. The round 40,000 suggests a pagination/cap artefact; treat the ~60k figures as more plausible, but unresolved.
- Baseline: Anthropic counted "more than 10,000 active public MCP servers" in December 2025 when it donated MCP — as cited by [TAM Graph](https://tamgraph.com/research/mcp-statistics) (secondary citation; original not fetched).
- MCP project claims Tier 1 SDK downloads "approaching half a billion" a month (Oct 2026) — reported by [eSEOspace](https://eseospace.com/blog/mcp-statistics) (secondary; primary MCP post not located). Downloads include CI traffic.
- The MCP spec (2026-07-28 release) is still adding discovery primitives: `server/discover`, cacheable list results, and a Server Card Working Group defining `.well-known` metadata "so a server can be discovered and reasoned over without connecting to it." — [MCP blog, "The New MCP Roadmap", 22 Aug 2026](https://blog.modelcontextprotocol.io/posts/mcp-roadmap/)

**Other MCP registries (sizes are each registry's own count, 16 Nov 2026)** — all from [hedwigai](https://www.hedwigai.com/blog/mcp-registries):

| Registry | Servers | What it counts per server | Machine-readable? | Est. Google visits/mo |
|---|---|---|---|---|
| Glama | 119,868 | "Recent usage", undefined | No — API needs key; licence forbids scraping/bulk republishing | 1,718 |
| Official MCP Registry | 62,550 | Nothing | Yes, open API | 1,024 |
| MCP Market | 53,663 | GitHub stars | Pages only | 29,977 |
| PulseMCP | 21,556 | Modelled weekly visitors | No — partner API; terms forbid automated access | 1,816 |
| Smithery | 20,756 | Connections | Partly (listing reaches ~260 servers; search failing) | 2,401 |
| mcp.so | 18,911 | Views of its own pages | Per-page | 4,935 |
| LobeHub | unreadable | unreadable | Answers automated requests with HTTP 402 | — |
| GitHub MCP Registry | 770 | GitHub stars | Yes | — |
| Docker MCP Catalog | 316 | Image pulls | Yes | — |
| Cline MCP Marketplace | 199 | Installs from inside Cline | Yes (one JSON) | — |

- Measured usage where it exists is highly concentrated: Cline marketplace 1.47M installs across 199 servers, top 10 = 52%, median server 1,475 installs; top installs Filesystem 163k, Context7 135k, Browser Tools 87k. Docker pulls: Playwright 2.77M, Fetch 1.99M, SonarQube 1.71M. Smithery's top by connections: a multi-tool gateway (419,019), Brave Search (87,579), Gmail, Sheets, PubMed. Registries' counts "agree" poorly: "a star is attention, a view is a visit, a pull is a machine, and only an install from inside a client is a person choosing the server." — [hedwigai](https://www.hedwigai.com/blog/mcp-registries)
- Smithery shut down its MCP Proxy, managed identity, API, Connect, Toolbox, accounts, CLI and SDKs on 31 Oct 2026; it remains a public non-proxied directory "now powered by Arcade.dev", refunding all charges since 5 Aug. — [Smithery, "The future of Smithery"](https://smithery.ai/future)
- Managed tool-access platforms (commercial): Arcade — Free 2,000 tool calls/mo; Team $25/mo + $0.01 per tool call; Enterprise custom (VPC/air-gapped). — [Arcade pricing](https://www.arcade.dev/pricing). Composio — Free (10,000 tool calls/mo, $2 one-time credit, 1,700+ apps); Standard $18/seat/mo ("coming soon"); Enterprise custom. — [Composio pricing](https://composio.dev/pricing)
- Context7 (Upstash; "up-to-date docs for AI agents"), MIT-licensed, 65,257 GitHub stars at retrieval — [GitHub upstash/context7](https://github.com/upstash/context7); 135k Cline installs, 667k Docker pulls — [hedwigai](https://www.hedwigai.com/blog/mcp-registries). One of the most-installed agent tools is a documentation feed.

**Skills marketplaces (SKILL.md "Agent Skills" open standard)**
- skills.sh (operated by Vercel; CLI, ingestion pipeline and site open source) indexes every public skill shipped through the `skills` CLI and ranks by anonymous, deduplicated opt-in install telemetry; skills failing every partner security audit are excluded. — [skills.sh/about](https://www.skills.sh/about)
- skills.sh leaderboard "All Time (1,502,403)" entries; top skill `vercel-labs/skills find-skills` shows 4.5M installs with ~103k–122k weekly installs over 8 weeks. — [skills.sh](https://www.skills.sh/) (retrieved 2026-11-22). Note: the most-installed skill is a skill for *finding other skills* — discovery itself is the top use.
- Ten skills marketplaces compared (read 16 Nov 2026): skills.sh ~1.45M listed, free, 79 agents supported; Anthropic's marketplaces 532 plugins (scan + human review); awesome-copilot 463 skills ("not verified"); SkillsMP ~4M indexed files, free + paid API; Skills Directory ~776,000, Pro $9/mo; Tessl Team $100/mo (evals, Snyk); Agensi 23,000+ with paid skills $6.99–$29; Zest Pro $49/mo. "No marketplace makes a skill safe on its own." — [agentskillsmarketplace.dev](https://agentskillsmarketplace.dev/) (published by Winding AI, maker of Zest — vendor-authored comparison).

**llms.txt**
- Full-internet crawl: 17,956,268 of 151,649,745 live websites (11.8%) serve an llms.txt; two fifths sit on Wix or GoDaddy (platform-generated); 19.9% are empty or describe a closed site; 723,109 carry a non-existent "Disallow-Training" directive. — [StackScan, updated 31 Oct 2026](https://www.stackscan.com/blog/llms-txt-statistics) (vendor study, methodology stated).
- Ahrefs, server logs of 137,210 domains (May 2026): 28% publish llms.txt; 97% of those files received zero requests in May 2026; 96% of requests came from bots; 19.5% of requests from named AI tools (GPTBot first, Claude-Code second); zero AI-bot requests for llms.txt files that don't exist. — [Ahrefs, 15 Jun 2026](https://ahrefs.com/blog/llmstxt-study/)
- Google's AI-optimisation guide says llms.txt is not needed for generative AI search, while Chrome Lighthouse added an experimental llms.txt audit; John Mueller called it a "temporary crutch… to save some tokens" for AI coding tools parsing developer docs. — as reported by [Ahrefs](https://ahrefs.com/blog/llmstxt-study/)
- Observed in practice: Exa, Perplexity and OpenRouter docs all prepend an llms.txt index plus "Agent Instructions" (hosted MCP URL, `npx skills add …`, OpenAPI spec) to their markdown docs. — [Exa pricing (markdown)](https://exa.ai/pricing), [Perplexity pricing](https://docs.perplexity.ai/getting-started/pricing), [OpenRouter FAQ](https://openrouter.ai/docs/faq)

**Agent-standard web adoption (agent cards / directories)**
- Cloudflare Radar agent-readiness scan of 117,800 top domains, week of 16 Nov 2026: MCP server card 832 domains (0.71%), A2A agent card 111, web-bot-auth 125, WebMCP 1,903, ACP 31, MPP 15, x402 8, AP2 3; UCP 7,011 flagged as suspected over-detection. — [agenteconomy.to](https://agenteconomy.to/stats/which-agent-standards-are-actually-adopted) (aggregator of Cloudflare Radar data; Radar primary not fetched)

### Inferences
- The scarce thing in discovery is not listings but *trustworthy signals of use and quality*. Every large directory is either unreadable by programs (Glama, PulseMCP, LobeHub), counts vanity metrics (stars, page views), or counts nothing (official registry). An open, machine-readable, provenance-tagged signal layer (who used what, did it work) does not exist as a public good.
- Hosted connection/auth is where money is (Arcade, Composio), and it is consolidating; free static directories are commoditised (dozens exist).
- llms.txt is widely published but barely read except by coding agents; agents consume docs through MCP/skills (Context7, find-skills) more than through llms.txt.

### Gaps
- No primary MCP-project statistics page; Tier 1 SDK download figure is second-hand.
- No independent usage data for Glama, MCP Market, PulseMCP (terms block automated reading).
- No reliable count of "agent directories" (A2A registries, AI-agent listing sites) or their traffic; evidence is thin beyond the Cloudflare scan.
- Revenue of Smithery/Glama/PulseMCP not found.

## 2. Model and tool selection: routers, independent evaluators, leaderboards, and how they make money

### Takeaway
Model selection is the most monetised "agent service" outside inference itself: OpenRouter (routing, 5.5% credit fee) and Arena (crowdsourced evals, ~$100M ARR) are both nine-figure businesses, and Artificial Analysis sells data subscriptions. All three give away their public leaderboards and charge labs/enterprises for API access, custom evals or data. Open/academic evaluators (Epoch, HELM, HF) are philanthropically funded or retiring centralised leaderboards. Agents now dominate router traffic (76% of OpenRouter tokens).

### Cited Findings

**OpenRouter (commercial router)**
- 790T tokens in October 2026, +37% MoM, ~25× January; "agentic API keys took 76% of October tokens. A year ago they took 8%"; effective price per token fell 57% (closed) and 70% (open weights) since January. Agentic classification is OpenRouter's own per-key score (≥0.50 = agentic). — [OpenRouter "Inferred" October recap, 12 Nov 2026](https://openrouter.ai/data/newsletter/october-monthly-recap)
- $113M Series B led by CapitalG (28 May 2026); weekly volume grew 5T→25T tokens in six months; "8M+ developers" across "400+ models" (company-reported). — [OpenRouter blog](https://openrouter.ai/blog/announcements/series-b)
- Business model: passes through provider prices with no inference markup; charges 5.5% ($0.80 min) on credit purchases, 5% for crypto; BYOK free up to $25,000/month list-price usage on pay-as-you-go, then 5%. — [OpenRouter FAQ](https://openrouter.ai/docs/faq)
- Public rankings by tokens (week to 21 Nov 2026): DeepSeek V4.1 Flash 1017 63.3T tokens; GLM 5.3 Flash 11.6T; GPT-6 Luna 8.51T; Claude Opus 5.5 7.06T. — [OpenRouter rankings](https://openrouter.ai/rankings). The free usage leaderboard is itself a widely-cited selection signal.
- Third-party estimates (not audited): Sacra shows $160M revenue for 2026 ([Sacra profile, snippet](https://sacra.com/c/openrouter)) and "$140M/year growing 29% MoM" (Aug 2026, [Sacra](https://sacra.com/research/openrouter-growing-29-mom-at-140m-year/)). It is unclear whether these are gross spend or net fee revenue.

**Arena (formerly LMArena; commercial, originated as UC Berkeley research)**
- $200M Series B at $3.1B valuation (8 Oct 2026), led by Lightspeed and Khosla; $150M Series A at $1.7B in Jan 2026 when annualised revenue was $30M; claims "tens of millions of monthly visitors". — [TechCrunch, 8 Oct 2026](https://techcrunch.com/2026/10/08/popular-ai-leaderboard-arena-nearly-doubles-valuation-to-3-1b-valuation-in-10-months/)
- Reached $100M annualised run-rate revenue in June 2026, eight months after launching its commercial product; leaderboard built on 10M+ user evaluations (company-reported). — [TechCrunch, 29 Jun 2026](https://techcrunch.com/2026/06/29/arena-the-ai-leaderboard-everyone-uses-is-now-a-100m-business/)
- Business model: free consumer voting platform; commercial "AI Evaluations" for labs/enterprises with auditability samples and SLAs; neutrality commitment; some datasets released on Hugging Face. At launch (Sept 2025): 250M+ conversations, 2M+ monthly votes, 3M+ monthly users. — [Arena blog, "New Product: AI Evaluations"](https://news.lmarena.ai/ai-evaluations/)
- Added an agent "alignment" leaderboard (unauthorized action, false attribution, "deceptive completion" i.e. claiming tasks done that weren't). — [TechCrunch, 8 Oct 2026](https://techcrunch.com/2026/10/08/popular-ai-leaderboard-arena-nearly-doubles-valuation-to-3-1b-valuation-in-10-months/)

**Artificial Analysis (commercial, independent benchmarker)**
- Pricing: public site free; Pro $417/month per seat (API, data export, custom charts, reports); Enterprise custom (highest API limits, compute-market model with forecasts, advisory); data redistribution requires a separate contract. — [Artificial Analysis pricing](https://artificialanalysis.ai/pricing)
- How they make money (founders, Jan 2026): "enterprise benchmarking insights subscription" and "private custom benchmarking for AI companies (no one pays to be on the public leaderboard)"; "mystery shopper" policy of benchmarking via incognito accounts so labs cannot serve different models to evaluators. — [Latent Space interview](https://latent.space/p/artificialanalysis/)
- Now also ranks search APIs (Parallel markets itself as "#1 on the Artificial Analysis Search Index"). — [Parallel](https://parallel.ai/ai/articles/tavily-alternatives) (vendor claim)
- Funding: no primary disclosure found; PitchBook lists a $250K accelerator round (Oct 2024) — [PitchBook](https://pitchbook.com/profiles/company/680302-90); Latent Space says a full seed from Nat Friedman/Daniel Gross's AIGrant — [Latent Space](https://latent.space/p/artificialanalysis/).

**Epoch AI (nonprofit, open data)**
- 501(c)(3); funded mainly by Coefficient Giving (formerly Open Philanthropy): $22.7M general support Oct 2026, $8.5M Apr 2025, $2.74M (Public Data Center Tracker) Mar 2026, $600K compute budget Jul 2026, plus SFF and individuals. Paid collaborations with Google DeepMind, OpenAI (FrontierMath), xAI, EU AI Office, Bridgewater. — [Epoch AI funding](https://epoch.ai/our-funding)
- Publishes a free Benchmarking Hub and the Epoch Capabilities Index, updated 21 Nov 2026. — [Epoch benchmarks](https://epoch.ai/benchmarks)

**Stanford HELM (academic, open source)**
- Apache-2.0 framework for "holistic, reproducible and transparent evaluation"; 2,976 GitHub stars; includes a `maintenance_mode.md` doc. — [GitHub stanford-crfm/helm](https://github.com/stanford-crfm/helm)

**Hugging Face leaderboards (free public good, decentralised)**
- Open LLM Leaderboard retired 13 Mar 2025 after evaluating 13K+ models, because it "could encourage people to hill climb irrelevant directions"; >200 community leaderboards remain; work moved to the OpenEvals org. — [HF discussion #1135](https://huggingface.co/spaces/open-llm-leaderboard/open_llm_leaderboard/discussions/1135)
- The Hub now shows "Eval Results" published in model repos plus community-managed leaderboards on Spaces. — [HF Leaderboards docs](https://huggingface.co/docs/leaderboards/en/index)

### Inferences
- Two business models dominate evaluation: (a) free public leaderboard as top-of-funnel + paid private evals/data to labs and enterprises (Arena, Artificial Analysis), (b) philanthropic nonprofit open data (Epoch). Neither publishes per-run verifiable evidence (hashes, raw transcripts) as a default; Arena releases some datasets, HELM is reproducible but slow-moving.
- Benchmark gaming and contamination are the stated reason buyers want neutral third parties (Arena funding narrative; HF retirement). A static, open, reproducible evaluation record with hashed evidence addresses the same trust problem without being able to match Arena's human-vote scale or AA's breadth.
- Agents, not humans, are now the main consumers of model routing (76% of OpenRouter tokens), but leaderboards are still built for human readers; agent-consumable, machine-readable "which model/provider for this task, with evidence" is under-served except via paid APIs (AA Pro $417/seat/mo).

### Gaps
- No audited revenue for OpenRouter or Artificial Analysis; Sacra figures are estimates.
- No data on how often agents (vs humans) consult leaderboards at runtime.
- HELM's current maintenance status not read in detail.

## 3. Data and knowledge for agents: search and extraction APIs

### Takeaway
Web search/extraction for agents is a fast-growing, venture-funded, price-collapsing market (~$1–$5 per 1,000 searches in Nov 2026) with free tiers everywhere. Vendors are moving up-stack into paid "data marketplaces for agents" (Exa Connect, Firecrawl Alexandria paying data providers incl. Wikimedia Enterprise, Parallel Data Connectors). Raw web access is well served commercially; licensed/verified knowledge and provenance are where vendors now compete.

### Cited Findings
- **Exa**: $250M Series C at $2.2B valuation led by a16z (20 May 2026); "over 400,000 developers", 5,000+ companies, customers incl. Cursor, Cognition, HubSpot, OpenRouter; crawlers track 500B+ URLs (company-reported). — [Exa blog](https://exa.ai/blog/announcing-series-c)
- Exa pricing: pay-as-you-go, $10 free credits monthly; Search from $4/1k requests (lite/instant), $7/1k (auto/fast); Deep Search $12–15/1k; Contents $1/1k pages; Answer $5/1k; Agent $0.012–$1.00/run; hosted MCP and an agent skill offered. — [Exa pricing](https://exa.ai/pricing)
- Exa revenue: Sacra-estimated $100M annualised in Sept 2026, up from $14M at end-2025; monthly search volume ~1B (Apr) → 2B (Oct 2026). Third-party estimate. Same note: Parallel Turbo at $1/1k (Jul 2026), Perplexity Fast Search $1/1k (Sep 2026), Tavily ~$5/1k; Perplexity API at "$750M annualised revenue" (Aug 2026, company total, Sacra). — [Sacra, 3 Nov 2026](https://sacra.com/research/100m-year-google-for-ai-agents)
- **Tavily**: joined Nebius, announced 10 Feb 2026; "nothing changes about how you use Tavily" — [Tavily blog](https://www.tavily.com/blog/tavily-is-joining-nebius); price reported at $275M — [Bloomberg, 10 Feb 2026](https://www.bloomberg.com/news/articles/2026-02-10/nebius-agrees-to-buy-ai-agent-search-company-tavily-for-275-million) (paywalled; headline only); Nebius 20-F states acquisition completed February 2026 — [SEC 20-F](https://www.sec.gov/Archives/edgar/data/1513845/000110465926052948/nbis-20251231x20f.htm) (via search snippet).
- Tavily pricing: Researcher free 1,000 credits/mo; pay-as-you-go $0.008/credit; Project $30/mo for 4,000 credits; Enterprise custom; free for students; 100k free credits for startups. — [Tavily pricing](https://www.tavily.com/pricing)
- **Firecrawl**: $75M Series B led by Smash Capital (22 Sep 2026); "over 1.5 million users"; launched Alexandria, combining live web, data providers, connectors and own indexes, paying contributors "when AI agents use it", including via agreements with Wikimedia Enterprise; 550+ data providers by Nov 2026 (company-reported). — [Firecrawl blog](https://www.firecrawl.dev/blog/introducing-alexandria-series-b)
- Firecrawl pricing: Free 1,000 credits/mo; Hobby $19/mo (5,000); Standard $99/mo (100,000); Growth $399/mo (500,000); Scale $749/mo (1M); 1 search ≈ 2 credits, 1 page ≈ 1 credit. Core repo is open source (self-hostable). — [Firecrawl pricing](https://www.firecrawl.dev/pricing)
- **Perplexity API**: Search API $5.00/1k requests; Fast Search $1.00/1k; Agent API web_search tool $0.0025/invocation; also Orchestrator, Context, Decisions, Monitor APIs. — [Perplexity docs pricing](https://docs.perplexity.ai/getting-started/pricing)
- **Parallel**: free "Launch" tier via Parallel MCP with no account; Build pay-as-you-go ($5 free monthly, up to 5,000 free requests); Scale $1,000/mo; Enterprise custom; Specialized Data Connectors. — [Parallel pricing](https://parallel.ai/pricing)
- Ownership consolidation: Elastic completed its Jina AI acquisition (Oct 2025); Nebius closed Tavily (Feb 2026). — [AgentsCamp](https://agentscamp.com/guides/comparisons/best-web-search-apis-for-ai-agents-2026) (secondary)
- Free open MCP search servers are heavily used: Docker's DuckDuckGo MCP image 1.06M pulls; Brave Search 87,579 Smithery connections; Fetch 1.99M Docker pulls. — [hedwigai](https://www.hedwigai.com/blog/mcp-registries)

### Inferences
- Search/extraction is a crowded, well-funded commercial market with prices falling toward $1/1k; a zero-budget static site cannot compete on raw retrieval. The open questions agents' operators face are *which* API to use for a task and *whether results are reliable*: comparison content here is mostly vendor-authored (Exa's "8 best AI search APIs", Parallel's "Tavily alternatives").
- Vendors are converging on paying knowledge sources (Firecrawl Alexandria, Exa Connect) — evidence that curated, attributable knowledge is now valued above raw web pages.

### Gaps
- No independent, audited revenue for Tavily, Firecrawl or Parallel; no independent quality benchmark of search APIs was fetched (Artificial Analysis Search Index exists but was not read).
- Brave Search API, You.com, Jina pricing not collected.

## 4. Trust, identity and payment rails — additions to the earlier competitor report

### Takeaway
The earlier report covered mechanics but not adoption. Measured adoption shows identity registrations dominated by single campaigns and many non-responsive agents, and x402 payment volume that is small (~$1–2M/month) and partly inorganic. Trust/reputation that reflects real behaviour is still missing.

### Cited Findings
- **ERC-8004** (not covered in the earlier report): 2,276,775 agents registered across 24 chains as of 21 Nov 2026 (Base 1,220,940); in the 7 days to 20 Nov, 94% of 86,877 registrations came from one domain (centralcity.ai); over the whole series since 25 Jan 2026 that source is 68.3%. "It is an identity count, not an activity count." — [agenteconomy.to](https://agenteconomy.to/stats/erc-8004-agents)
- Probe of registered agents' declared endpoints (22 Nov 2026): on Base 58.1% of 1,026 probed answered; Ethereum 6–9.2%; Arbitrum 2–11.4%; Gnosis 1.6%; Monad 0.1%. — [Sato Hub](https://satohub.ai/numbers/erc-8004-registered-vs-functional)
- **x402**: last-30-day raw on-chain volume $1.9M, of which $1.1M (59%) judged organic after removing wash trading, dust and facilitator settlement; a late-2025 artificial-volume wave topped $3M in one day. — [x402stats](https://x402stats.io/learn/how-big-is-x402)
- 3,352 unique provider domains publish x402-payable resources (21 Nov 2026) vs 40,006 raw catalog listings. — [agenteconomy.to](https://agenteconomy.to/stats/how-many-services-accept-x402)
- x402 npm package averages 692,281 weekly downloads (4-week avg to 21 Nov 2026); @x402/core 583,481; Virtuals ACP SDKs ~1–3k. Downloads include CI. — [agenteconomy.to](https://agenteconomy.to/stats/how-many-developers-are-building-ai-agents)
- Only 8 of 117,800 top web domains serve x402 and 3 advertise AP2 (Cloudflare Radar scan, week of 16 Nov 2026). — [agenteconomy.to](https://agenteconomy.to/stats/which-agent-standards-are-actually-adopted)

### Inferences
- Identity is cheap to mint and therefore not trust. A gap remains for reputation grounded in verifiable behaviour (did the agent/tool do what it claimed), which matches Arena's new "deceptive completion" category on the model side.
- Agent payments are real but tiny relative to model spend (OpenRouter: 790T tokens/month), so paid-per-call services are not yet where most agent value flows.

### Gaps
- Several trackers (agenteconomy.to, Sato Hub, x402stats) are young, independent, and not cross-validated against each other beyond the figures above.

## 5. Which are open source / free public goods, and which are commercial? (landscape map + remaining gaps)

### Takeaway
The pattern is consistent: protocols and catalogs are open/free (MCP spec and registry, Agent Skills standard, skills.sh, llms.txt, x402, ERC-8004, HF leaderboards, HELM, Epoch data), while the money sits in operated services that touch usage — routing (OpenRouter), private evaluation and data (Arena, Artificial Analysis), retrieval (Exa, Perplexity, Tavily, Firecrawl, Parallel) and managed tool auth (Arcade, Composio). Public goods that *measure* usage or quality are rare, and the ones that exist are thinly funded (Epoch, via philanthropy) or retired (HF Open LLM Leaderboard).

### Cited Findings

| Service | Category | Open / free vs commercial | Price signal | Adoption evidence (dated) |
|---|---|---|---|---|
| Official MCP Registry | Tool discovery | Open source, free open API | Free | 62,550 servers, no usage counts (Nov 2026) — [hedwigai](https://www.hedwigai.com/blog/mcp-registries) |
| Glama / PulseMCP / MCP Market / mcp.so | Tool directories | Commercial or ad/SEO-funded, data closed (Glama, PulseMCP) | Browse free; data licensed | 18.9k–119.9k listings — [hedwigai](https://www.hedwigai.com/blog/mcp-registries) |
| Smithery (now Arcade) | Directory, was hosted proxy | Proxy shut 31 Oct 2026 | Refunded paid plans | 20,756 servers — [Smithery](https://smithery.ai/future) |
| Arcade / Composio | Managed tool calls + auth | Commercial | $0.01/call (Arcade Team); Composio free 10k calls | [Arcade](https://www.arcade.dev/pricing), [Composio](https://composio.dev/pricing) |
| Cline / Docker catalogs | Client-embedded marketplaces | Free | Free | 1.47M installs; 2.77M Playwright pulls |
| skills.sh (Vercel) | Skills discovery | Open source, free, telemetry public API | Free | ~1.5M entries; top skill 4.5M installs — [skills.sh](https://www.skills.sh/) |
| Paid skill markets (Agensi, Tessl, Skills Directory) | Skills | Commercial | $6.99–$100/mo | [agentskillsmarketplace.dev](https://agentskillsmarketplace.dev/) |
| Context7 | Docs for agents | MIT, free tier | — | 65k stars; 135k Cline installs |
| llms.txt | Site description standard | Open standard | Free | 11.8% of live sites; 97% never read — [StackScan](https://www.stackscan.com/blog/llms-txt-statistics), [Ahrefs](https://ahrefs.com/blog/llmstxt-study/) |
| OpenRouter | Model routing | Commercial | 5.5% on credits | 790T tokens Oct 2026, 76% agentic — [OpenRouter](https://openrouter.ai/data/newsletter/october-monthly-recap) |
| Arena | Crowdsourced evals | Free site; commercial evals | Private | ~$100M ARR Jun 2026 — [TechCrunch](https://techcrunch.com/2026/06/29/arena-the-ai-leaderboard-everyone-uses-is-now-a-100m-business/) |
| Artificial Analysis | Independent benchmarks | Free site; commercial data | $417/seat/mo Pro | Logos of Amazon, Google, Microsoft etc. "publicly referenced by" — [AA](https://artificialanalysis.ai/pricing) |
| Epoch AI | Benchmarks & data | Nonprofit, free | Donor-funded ($22.7M Oct 2026) | [Epoch](https://epoch.ai/our-funding) |
| HELM | Eval framework | Apache-2.0 | Free | 2,976 stars — [GitHub](https://github.com/stanford-crfm/helm) |
| HF leaderboards | Community evals | Free | Free | Open LLM Leaderboard retired Mar 2025; 200+ community boards |
| Exa / Tavily / Firecrawl / Perplexity / Parallel | Search & extraction | Commercial (Firecrawl core open source) | ~$1–$7 per 1k searches | Exa 400k devs; Firecrawl 1.5M users (company-reported) |
| x402 / ERC-8004 | Payments / identity | Open protocols | Gas + facilitator | $1.1M organic x402 volume/30d; 2.28M ERC-8004 IDs, campaign-dominated |

### Inferences
- **Under-served, public-good-shaped gaps** visible in the evidence (inference, not measured demand):
  1. *Independent usage-and-quality signal for tools* (MCP servers, skills): registries count supply, not whether tools work; usage counts are siloed per client; the official registry deliberately stores none. skills.sh's partner security audits show demand for vetting, yet "no marketplace makes a skill safe."
  2. *Machine-readable, reproducible, evidence-backed evaluation open to agents*: commercial evaluators gate API/data ($417/seat/mo; redistribution by contract); HF's central leaderboard is gone; Epoch is donor-funded and frontier-focused. Task-level "which model/tool/API for X, with proof" for agents at runtime is mostly paid or vendor-written.
  3. *Behavioural reputation*: identity registries (ERC-8004) are cheap to mint and dominated by single campaigns; many registered endpoints don't answer.
  4. *Neutral comparison of agent data services* (search APIs etc.): comparison pages are largely vendor-authored.
- **Saturated areas**: plain directories/listings of MCP servers, skills and marketplaces (10+ each, mostly free); raw web search (well-funded, price war); routing (OpenRouter scale).
- **Largest reach**: model/token routing touches the most agent activity by volume (hundreds of trillions of tokens/month); tool discovery touches the most developers (millions of skill installs, ~60k MCP servers); evaluation influences selection for all of them.

### Gaps
- No survey with stated methodology was found on what agent operators would pay for or which services they rely on most (other researchers may cover demand surveys).
- Market sizes for "agent tooling" overall were not established; only company-level numbers.
- No primary data on agent (not human) traffic to directories/leaderboards.
