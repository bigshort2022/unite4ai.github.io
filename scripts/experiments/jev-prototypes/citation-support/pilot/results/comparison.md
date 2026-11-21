# Citation-support pilot comparison (jev-2026-11-20.json)

Jev vs blind LLM comparator answering the same two questions on the same state. Neither is ground truth; disagreements need human adjudication.

| Measure | Value |
|---|---|
| Inputs | 66 |
| Jev unavailable | 0 |
| Missing comparator label | 0 |
| Compared | 66 |
| Relation agreement | 52/66 (79%) |
| Qualification agreement (p≥0.5 vs label) | 47/66 (71%) |
| Billed input tokens (reported) | 87885 |
| Jev input cost at $0.042/M | $0.00369 |
| Local wall time p50 / p95 (ms, includes CLI startup) | 238 / 327 |

Jev relation distribution: supports 43, contradicts 0, mixed 16, not-addressed 3, insufficient-context 4

## Relation confusion (rows Jev, columns LLM)

| Jev \ LLM | supports | contradicts | mixed | not-addressed | insufficient-context |
|---|---|---|---|---|---|
| supports | 43 | 0 | 0 | 0 | 0 |
| contradicts | 0 | 0 | 0 | 0 | 0 |
| mixed | 11 | 0 | 5 | 0 | 0 |
| not-addressed | 2 | 0 | 1 | 0 | 0 |
| insufficient-context | 0 | 0 | 0 | 0 | 4 |

## Disagreements for human adjudication (25)

| Input | Claim | Jev relation (conf) | Jev qual p | LLM relation | LLM qual | LLM rationale |
|---|---|---|---|---|---|---|
| akash--payment-2 | Akash Network's current documentation describes managed account credits. | supports (0.89) | 0.66 | supports | false | 'You add credits to your Akash Console account, and Console keeps your deployments funded from that balance' plus the USD-denominated credit sources describe managed account credits; the managed-Console scope is already in the claim. |
| ap2--payment-1 | In Google AP2, external credentials and processors move money. | mixed (0.60) | 0.33 | supports | false | The Credential Provider is 'the source of Payment Credentials' and the Merchant Payment Processor is 'responsible for processing payments', with the Merchant initiating payment with the MPP or receiving pushed funds. |
| ap2--product-1 | Google AP2 is an authorization and evidence protocol for agent commerce. | supports (0.41) | 0.64 | supports | false | AP2 'provides a protocol to secure Agent-performed payment transactions', 'Mandates are the core means that AP2 uses to authorize agents', and mandates/receipts 'can be used as evidence at the time of dispute'. |
| bittensor--payment-1 | Bittensor TAO/alpha emissions are not a universal customer-task checkout. | not-addressed (0.31) | 0.15 | supports | false | Emissions are described as the chain that 'continuously emits TAO to subnets, and within each subnet to its participants, in proportion to measured value' via Yuma Consensus, i.e. a chain reward mechanism rather than a customer paying for a task. |
| bittensor--payment-2 | Bittensor staking is not a universal customer-task checkout. | not-addressed (0.52) | 0.19 | supports | false | Staking is described as 'Staking TAO into a subnet swaps it to that subnet's alpha at the pool price' and earning dividends/stake weight, a validator-weight and dividend mechanism rather than a customer task payment. |
| cow--product-1 | CoW Protocol provides intent-based token exchange through competitive solvers. | mixed (0.54) | 0.63 | supports | false | 'User orders are signed off-chain and sent to the protocol. Solvers compete in an auction to settle the orders', with solvers determining clearing prices; the allow-list/bond rule does not contradict 'competitive solvers'. |
| fetch-ai--product-1 | Fetch.ai / ASI provides Agentverse discovery and agent interaction, including ASI:One routing. | mixed (0.36) | 0.75 | supports | false | The Agentverse Marketplace helps users 'search, filter, and interact with Agents', and registered agents are indexed so ASI:One 'routes it to the most relevant Agent function'. |
| golem--product-1 | Golem Network offers negotiated resource execution with documented GPU inference workloads. | mixed (0.54) | 0.31 | supports | false | Providers and requestors negotiate agreement terms ('a simple negotiation process'), and a tutorial runs the 'ollama qwen2 model' configured 'to run on GPU Providers'. |
| io-net--payment-2 | io.net documents IO Coin supplier earnings. | not-addressed (0.14) | 0.34 | mixed | true | Docs say suppliers 'must stake a specific amount of $IO' to 'receive block rewards' and 'must stake to your device to make it eligible for block rewards', which documents supplier rewards under an explicit staking eligibility condition, but never states the rewards are paid in IO Coin. |
| nevermined--payment-1 | On Nevermined, whether cards, stablecoins or credits are used depends on the product and merchant route. | mixed (0.35) | 0.72 | supports | false | Catalog services are paid with credits or wallet rails, while 'Buying a Nevermined payment plan from an agent ... is a different path: enroll a card' and 'A card Delegation cannot pay a Catalog service'. |
| olas--payment-1 | Olas Mech Marketplace offers chain-specific token payment options. | supports (0.56) | 0.69 | supports | false | The chain table shows Native, NVM, OLAS and USDC payment availability varying by chain (e.g. USDC not on Gnosis, USDG on Robinhood). |
| olas--payment-2 | Olas Mech Marketplace offers prepaid payment options. | mixed (0.37) | 0.89 | supports | false | 'Option 1: Prepaid balance (for NATIVE, OLAS_TOKEN, USDC_TOKEN mechs)' lets users 'deposit funds to your prepaid balance and use --use-prepaid'. |
| olas--product-1 | Olas Mech Marketplace provides Mech-delivered tools, LLM access and other agent tasks. | mixed (0.35) | 0.36 | supports | false | Requests are delivered by Mechs via the Mech Marketplace, tool listings include prediction/optimization tools, and '1722-openai-gpt-4: Performs a request to OpenAI's GPT-4 model'. |
| payman--product-1 | Payman AI provides governed banking and payment agents for financial institutions. | supports (0.89) | 0.73 | supports | false | Payman builds 'AI agents that carry out real banking transactions, such as payments' for 'banks and credit unions' under 'policies, approvals and audit trails the institution controls'. |
| render--payment-1 | Render Network uses Render Credits. | supports (0.96) | 0.66 | supports | false | 'Buy Render Credits with Stripe or PayPal', 'One Render Credit costs €1', and bandwidth is priced in credits. |
| sablier--payment-1 | Sablier payments use contract-held tokens. | mixed (0.50) | 0.50 | supports | false | Lockup requires the creator to 'lock up a certain amount of tokens in a smart contract', and Flow withdrawals come from the 'Stream balance', which is 'the token balance of a stream'. |
| sablier--payment-2 | Sablier withdrawability depends on the product, schedule and funding. | supports (0.64) | 0.70 | supports | false | Lockup withdrawals follow the vesting schedule, Flow funds 'become withdrawable continuously' and 'must be topped up', and the withdrawable amount equals 'Covered debt ... covered by the stream balance'. |
| skyfire--payment-2 | Skyfire has documented charge/settlement windows. | supports (0.89) | 0.66 | supports | false | Tokens can be 'charged for up to 24 hours after it expires' and 'full settlement occurs within a 3-hour window', up to '~51 hours total'. |
| skyfire--product-1 | Skyfire provides managed identity and payment infrastructure for buyer/seller agents. | mixed (0.77) | 0.72 | supports | false | A user 'maintains a single verified identity' reused by agents, and each Buyer or Seller agent has its own Skyfire wallet and token-based payments; 'Skyfire provides the infrastructure'. |
| superfluid--payment-2 | Superfluid uses solvency buffers. | supports (0.84) | 0.51 | supports | false | 'Buffer deposits are taken when opening a stream, serving as a reserve in case of a critical balance'. |
| superfluid--product-1 | Superfluid provides continuous token balance accrual through streaming agreements. | supports (0.55) | 0.84 | supports | false | 'Money Streaming is a process where tokens are continuously transferred from a sender to a receiver at a defined per-second rate', with balances 'dynamically calculated'. |
| uniswap--payment-3 | Uniswap's on-chain asset exchange has route-specific execution conditions. | supports (0.37) | 0.54 | supports | false | '/order' requests fill via a 'UniswapX RFQ market maker' (gasless) while '/swap' fills via classic pools (gasful), UniswapX has 'a per-chain minimum quotable size', and v4 hooks can 'enforce conditions'. |
| uniswap--product-1 | Uniswap provides token liquidity, swaps and routed asset conversion. | mixed (0.87) | 0.13 | supports | false | The API finds 'the most efficient route ... splitting and hopping between Uniswap v2, v3, v4, and UniswapX' for 'a token for token swap, a cross-chain bridge, or a token wrap/unwrap', with swaps 'filled by a classic v2, v3, or v4 Uniswap protocol pool'. |
| vast-ai--payment-3 | Vast.ai pays hosts through centralized payout processors. | supports (0.79) | 0.64 | supports | false | 'Vast.ai only supports payouts through: Wise, PayPal, Stripe', with 'Direct bank transfers, ACH payments, wire transfers, and SWIFT payments ... not available'. |
| x402--payment-1 | x402 payments settle on-chain. | mixed (0.95) | 0.76 | supports | false | The facilitator 'Settles payments on the blockchain on behalf of servers', or the server 'settles the payment by interacting with a blockchain directly'. |
