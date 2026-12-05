# Staging SIE request limits

- Each model request has a **7-second** foreground deadline.
- Its isolated provider worker has an independent **10-second** process stop.
- No automatic retry, fallback, web search or external tool is added.

  Subsequent owner-approved exception: the separate Company assistant can
  extract text from one exact human-supplied HTTPS page after an explicit click.
  This is not autonomous model browsing, a general search engine or an SIE call.
  It has the same 7-second parent / 10-second worker limits.
- A successful answer or provider failure closes the owner's AI session.
- Saving/indexing context and editing instructions do not call SIE.
- Failed analyses retain their question and instructions. “Load saved prompt”
  restores these fields only; it does not turn on AI or submit a request.
- A later owner-initiated run is a **new billable request**, subject to the same
  PIN, key, operator approval and daily/hourly limits. It cannot resume hidden
  provider computation or guarantee reuse of tokens from a timed-out request.
- Cancelling a client request stops this app's wait and worker. It does not
  guarantee that a remote provider immediately cancels computation or charges.

The separate one-shot operator GST trial is locked against another send.
Its earlier HTTP 404 report accurately retains the **30-second limit configured
at that time**; it completed in under one second. That report must not be
rewritten to claim the new 7/10-second policy was tested live.

Main is unchanged. No new provider request or web search was made while
applying this timing change.
