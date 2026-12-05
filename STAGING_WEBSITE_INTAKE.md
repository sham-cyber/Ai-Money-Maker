Workflow: “It’s AshaRatna Tech. How can I help you?” offers Manual or Search in the protected staging Company assistant.
Input: A department and question, plus either manually entered details or one exact human-supplied public HTTPS page.
Output: A brief departmental draft with source, time, status and an explicitly published GSTIN when available; then stop.
Proof: Offline tests exercise URL/IP restrictions, checksum/source extraction, department routing, private persistence and actual 7/10-second cancellation.

# Human-guided company intake — staging only

## Use

Open `/aimm-staging/boss/`, sign in, and select **Company assistant**.

- **Manual:** enter the question, department and information; optionally supply
  a GSTIN and source URL. Save without a web or model request.
- **Search:** supply the exact page URL and press **Search this page, save and
  stop**. No page is fetched just by opening the form.
- Each completed result fills only the selected Finance, Sales, HR, Production
  or Marketing sheet and adds an **unreviewed** Evidence draft.
- Drafts are not trusted RAG evidence until the owner reviews them separately.
- The greeting identifies the assistant, not the company whose page was searched.

## Boundaries

- One HTTPS GET to the exact human-supplied URL, no query/fragment, credentials
  or nonstandard port. No redirects, links, search engines or other pages.
- Reject IP-literal URLs and DNS answers in private, loopback, metadata,
  reserved or multicast ranges. Pin the validated public IPv4 address while
  retaining HTTPS certificate validation for the original hostname.
- No cookies, owner keys, private records or provider credentials are forwarded.
- Parent deadline is seven seconds, including initial reservation time; an
  isolated, credential-free worker has an independent ten-second backup stop.
- Up to 256 KiB of HTML/plain text only. No script execution, images, PDFs or
  dynamic browser rendering. A site may therefore expose no usable GSTIN.
- The brief is bounded source-text extraction guided by the question and
  department, **not a SIE/model-generated response**. No SIE credits are used.
- A GST candidate must pass format/checksum checks and appear in the page.
  This does not verify its ownership, active status or registration with GSTN.
  Multiple numbers are retained as candidates, not silently selected.
- Do not invent missing data or infer turnover/profit from a website.
- One check per owner at a time, at most three per minute; no background queue.
- Stop/sign-out invalidates pending work and discards late results. Restart
  marks old pending rows stopped and never automatically resumes them.
- A failed request can be loaded for a new explicit manual submission; no retry
  or automatic second page/model request occurs.

## Verification

Run `pnpm --filter @workspace/aimm-staging run test:website` for the focused
offline suite; `test:boss` covers the existing owner/workflow safeguards.
Results: **9 website tests and 19 existing Boss tests passed**, including real
offline seven-second parent cancellation and ten-second worker termination.
Frontend and server safety typechecks passed. The running protected endpoint
returned **401** without sign-in, before any website worker could start.
No live page or SIE request was made while implementing/testing this feature.
The new signed-in screen requires an authenticated owner session; screenshot
verification of the public sign-in screen does not verify that private form.

Main, the public repository and the published app are not changed by this
workspace staging feature.
