# Streaming ticket diffusion monitor

Public destination: `https://sanbital.github.io/muniverse-app/live/#streaming`

Only update `live/streaming-diffusion.json` for routine monitoring. The interface derives its dashboard and country groups from that file. Keep changes to other features separate.

## Research and evidence

- Monitor the **2026 MBC Gayo Daejejeon streaming ticket sold by Muniverse**. Only publish posts or conversations that explicitly mention Muniverse streaming, its ticket, or its purchase and viewing conditions. Event and lineup announcements without that connection are outside this monitor. Other music shows, voting products and 2025 campaigns are not this campaign. After the show, reviews must still identify this streaming product.
- The collection scope is worldwide. Search every discoverable public geography and language; the `regions` registry is an evidence display, not a country allowlist. Keep searching countries even when no qualifying post has yet been verified there. Do not interpret a zero verified count as proof of zero audience reaction.
- Search all publicly accessible communities, SNS, fan sites and local media that can be discovered, without treating a fixed platform list as complete. Every run should check Facebook, Instagram, Weibo/Sina (微博), Xiaohongshu/RED (小红书), Douyin (抖音), Bilibili (哔哩哔哩), Kuaishou (快手), Zhihu (知乎), Baidu Tieba (百度贴吧), Toutiao (今日头条), public WeChat accounts/Channels and public QQ areas, TikTok, X, Threads, YouTube comments, Reddit, public Telegram channels, MLBPARK, theqoo, public Women's Generation posts, Instiz, DC, PTT, Dcard and other accessible Korean or regional communities. Use Korean, English, Japanese, simplified/traditional Chinese and Southeast Asian languages; rotate Italian, French, Spanish and Portuguese as well. Record platform-specific access limits rather than claiming exhaustive coverage of private, login-gated or inaccessible groups.
- For mainland China, attempt each platform's public search when accessible and supplement it with domain-specific web search in simplified Chinese. Search combinations of the 2026 event name, Muniverse, live ticket/viewing pass, purchase and photocard terms. Search Taiwan, Hong Kong and Macau separately with traditional Chinese. A blocked or indexed-only result is an unverified candidate; record the platform's access limit in `collection.note` and never infer local spread from language alone.
- Retrieve the original post or its public primary rendering before adding it as verified. Search snippets alone belong outside the published evidence. Collect existing opinions; do not post, contact users, solicit reviews or send messages.
- Exclude lineup-only and event-only information from `posts`, region groups, history counts and new-post counts. A link to this page does not prove a purchase. Label purchase statements as self reports.
- Language and fanbase branding do not establish nationality. Preserve the registry's basis and country-count exclusions. Unknown-country and localized-guide records remain visible but are excluded from the region count. Do not promote a language-only guide into proof of local fan demand.
- A conversation is one record. Keep supporting reply URLs in `supportingUrls`; use the original conversation key for deduplication. Canonicalize X/Twitter aliases, Reddit conversations and DC board/post IDs. Do not count official posts, cross-language duplicates or repost mirrors as new independent spread.
- Record only publicly visible metrics. Use nonnegative numbers or `null`, never guessed values or string numbers. Keep an older metric and its original timestamp when it cannot be rechecked. Do not stamp a cached snippet's number as a newly observed current metric. A thread's root views do not prove the streaming reply was read.
- Include only public source information. No credentials, internal sales, private messages, customer data, private contract explanations, or internal sheet contents beyond the public evidence records. Follow published product information when describing viewing availability.

## Data contract

Top level: `schemaVersion: 1`, `eventYear: 2026`, `campaign`, `updatedAt`, `researchDate`, `collection`, `regions`, `posts`, `history`, `methodology`.

Collection: `intervalMinutes` is the scheduled cadence. `cadenceStartedAt` marks a cadence change so the page can distinguish a new schedule awaiting its first run from an overdue existing schedule. Keep `lastSuccessAt` tied only to completed research.

Regions: unique stable `id`, `label`, `language`, `basis`, `counted`, `domestic`, `note`. Allowed countable bases: `community`, `language`, `fanbase`, `public_location`, `self_reported`. `unknown`, `localized_guide` and `monitoring_target` must not be counted. Reuse existing region IDs; use `countKey` to avoid counting aliases of the same regional unit twice. A region with `monitored: true` and no qualifying post is shown as a collection target with 0 verified streaming posts, outside the confirmed spread total. Keep mainland China, Taiwan, Hong Kong and Macau visible this way until qualifying public originals are confirmed.

Posts: unique stable `id`, `eventYear`, `region`, `title`, `summary`, `author`, `platform`, `language`, HTTPS `url`, optional `conversationKey`, `publishedAt` or null, `publishedLabel`, `scope`, `kind`, `verification`, `sentiment`, `metrics`, `metricsCheckedAt`, `metricCheckLabel`, `note`, `supportingUrls`.

- `verification: original` means the primary post was read. Unverified candidates must not be promoted to this value.
- `scope`: `streaming` only.
- `kind`: `fan_post`, `community_post`, `question`, `guide`, `media_article`.
- `sentiment`: `info`, `criticism`, `purchase`, `question`, `anticipation`. Do not infer a population sentiment percentage from these selected records.
- `metrics`: `views`, `reposts`, `likes`; each is a nonnegative finite number or null. Support exact timestamps or a date-only value when the original observation time is known only to the day.
- `supportingUrls`: objects with `label` and HTTPS `url`.

## Publish a monitoring run

1. Read this file and the current JSON on the latest `main`. Retain the data file's current blob SHA.
2. Search for new sources and recheck available metrics on the main existing posts. Preserve previously verified evidence when a source is temporarily unavailable; add a short availability note instead of inventing zeros.
3. Compare canonical post/conversation keys with the previous JSON to calculate genuinely new records. Update `collection.lastAttemptAt`. Set `lastSuccessAt` only after actual research completes. `status` is `ok`, `partial`, or `failed`; describe coverage limits briefly in `collection.note`. On total research failure retain the prior last-success timestamp and data.
4. Append one history record, keeping at most 168. Fields: `at`, `kind: research`, `totalPosts`, `streamingPosts`, `regionCount`, `knownViews`, `viewCoverage`, `newPosts`. Counts must match `derive()` in `streaming-diffusion.js`. `totalPosts` and `streamingPosts` are equal. `newPosts` counts new deduplicated streaming records, not event-only posts or changes to existing metric values. Earlier history entries before the `scope_change` record retain their original historical totals.
5. Validate unique IDs, registry membership, HTTPS URLs, metrics, timestamps and counts. When a local checkout is available, run `node --test tests/streaming-diffusion.test.cjs`.
6. Update only the JSON through the GitHub connector using its fresh blob SHA and a descriptive commit message. If the SHA conflicts, reread and merge the evidence into the new version. Never force a branch or overwrite unrelated edits.
7. Read back the saved JSON, verify the commit and derived counts. Do not report a successful refresh if publishing failed. The browser reloads the JSON independently of the voting/sales server.

The initial history entry is an import of earlier research, not a new scheduled research run. Its `lastSuccessAt` is deliberately empty. The 5-minute monitor must replace that pending state only after performing research.
