# SIE response timing — one approved request

| Measurement | Recorded value |
| --- | --- |
| Requested model | `Qwen/Qwen3.5-4B` |
| Request started | 2026-12-05T18:03:32.298Z |
| HTTP outcome | 200; completed one answer |
| Total local reply wait | **4,346 ms / 4.346 seconds** |
| Time to response headers inside worker | 4,174 ms |
| Time to complete response body inside worker | 4,176 ms |
| Request deadline | 7,000 ms |
| Independent worker backup stop | 10,000 ms |
| Local observed headroom before deadline | 2,654 ms |
| Provider attempts / automatic retries | 1 / 0 |
| Answer length | 106 words; approved maximum 250 |
| Provider-reported input / output tokens | 838 / 302 |
| Provider-reported credits | 72 |
| Verified USD charge / remaining credit balance | Not supplied |

## Recommendation

**Keep the existing 7-second deadline and 10-second backup unchanged.**
This request completed inside the foreground deadline. It is only one sample,
not a reliable estimate of slow responses, cold starts or later availability.

Response duration is not a request-per-hour rate. This observation does not
justify raising or automatically changing existing daily/hourly caps. No rate
or timeout setting was changed by this measurement.

The non-streamed response arrived as a complete answer; time to headers is not
a measured time-to-first-generated-token, nor is the two-millisecond body
transfer interval the model's generation time. Total local wait also includes
worker startup and validation.

GSTIN remained null and financial status unknown because the supplied public
evidence contained neither a GST number nor reviewed financial statements.
Source IDs, schema and word limit passed validation; this is not an independent
audit of the company's website claims.

The app made no further inference, web search, business-record update, secret
change, Git push or deployment. Main and owner AI gates were not changed.
