# Independent literal review, 2026-12-26 (research protocol step 4)

Three reviewer agents (claude-fable-5-2), one per profile, each given only the profile, the rubric
and the evidence URLs. They were not shown the refresh notes or the November reviews. The controller
(claude-opus-5-6) decided each failure below against the protocol and the owner's 2026-11-22 rulings.

| Profile | Pass | Fail | Unread |
|---|---|---|---|
| akash | 29 | 7 | 0 |
| olas | 34 | 5 | 0 |
| x402 | 38 | 4 | 1 (`formedOn`: OpenCorporates blocked) |

## Fixed

| Profile | Value | Finding | Change |
|---|---|---|---|
| akash | H100 min | The feed is the project's own, and states no hourly unit | Cites the stats page ("Min/hr", $2.56), level `stated`, per hr |
| akash | H100 median | No page states an hourly median | Removed |
| olas | `no-terms-of-service` | The quote was only the governing-law clause | Outcome kept under the owner's ruling that the linked disclaimer counts; now quotes "By accessing and using the Site, you represent and warrant" |

## Not changed

| Profile | Value | Reviewer said | Why it stands |
|---|---|---|---|
| akash, olas | Token price, market cap | Quotes no longer on the page | Live figures moved after they were read on 2026-12-26. Capture again when publishing |
| akash | `usage.volume` | The dashboard feed publishes spend | Raw integers without a labelled unit; the schema also needs a window the source does not state |
| olas | `usage.volume` | An all-time turnover is published | The schema needs a window start; the November review reached the same result |
| x402 | `usage.volume`, `usage.traders` | x402scan publishes 30-day totals | The page shows only rounded figures (1.66M USD, 39.8K buyers) and no dates; the exact volume is unlabelled in the page source |
| olas | `security-headers` | The site root redirects, and the quoted headers are on the page it leads to | `profile:passive` follows the redirect and reproduces the quotes from the official URL |

## For the owner to decide

The November and December reviewers read these differently, so nothing was changed.

1. **akash `headquarters`** (not published): SEC pages give 530 Brannan Street, San Francisco as the
   business address and principal place of business, in a filing from 2018. Does that count as headquarters?
2. **akash and x402 `bug-bounty`** (unknown): both publish a private vulnerability-reporting route, and
   x402 says "A bug bounty program is coming soon." Is a reporting route a "vulnerability disclosure
   programme", or only the security contact already scored separately?
3. **x402 `sanctionsScreening`** (not published): the docs say Coinbase's CDP Facilitator runs "KYT/OFAC
   checks on every transaction". Should one optional facilitator's screening appear on x402's profile?

Also reported, without a verdict: Akash's privacy page says the website is "operated by the
Decentralized Cloud Foundation", while its terms name Overclock Labs, Inc.
